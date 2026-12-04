import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { adminAuth, authenticateBearerRequest, requireAuth, type AuthRequest } from './firebaseAdmin.ts';
import type { AdminPermission, UserRole } from './authService.ts';

const ADMIN_ACCOUNT_EMAIL = 'webdeveloper937@gmail.com';
const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

// Ephemeral in-memory fallback when ADMIN_SESSION_SECRET is not provided in environment
const SESSION_SIGNING_SECRET =
  (process.env.ADMIN_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

interface ClaimedCredential {
  emailLower: string;
  salt: string;
  hashHex: string;
}

interface ClaimedKey {
  salt: string;
  hashHex: string;
}

interface SessionPayload {
  sub: string;
  credSource: 'env' | 'claimed';
  keySource: 'env' | 'claimed';
  exp: number;
}

let claimedCredential: ClaimedCredential | null = null;
let claimedSecurityKey: ClaimedKey | null = null;
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();

const LoginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
  securityKey: z
    .string()
    .trim()
    .min(6, 'Security key must be at least 6 characters.')
    .max(64),
});

const ClaimAllSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  securityKey: z
    .string()
    .trim()
    .min(6, 'Security key must be at least 6 characters.')
    .max(64),
});

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getEnvCredentials(): { emailLower: string; password: string } | null {
  const envEmail = cleanEnvValue(process.env.ADMIN_DASHBOARD_EMAIL).toLowerCase();
  const envPassword = cleanEnvValue(process.env.ADMIN_DASHBOARD_PASSWORD);
  if (!envEmail || !envPassword) return null;
  return {
    emailLower: envEmail,
    password: envPassword,
  };
}

function getEnvSecurityKey(): string | null {
  const key = cleanEnvValue(process.env.ADMIN_DASHBOARD_SECURITY_KEY);
  return key || null;
}

function getCredentialSource(): 'env' | 'claimed' | 'unconfigured' {
  if (getEnvCredentials()) return 'env';
  if (claimedCredential) return 'claimed';
  return 'unconfigured';
}

function getSecurityKeySource(): 'env' | 'claimed' | 'unconfigured' {
  if (getEnvSecurityKey()) return 'env';
  if (claimedSecurityKey) return 'claimed';
  return 'unconfigured';
}

function constantTimeMatch(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyScryptSecret(plain: string, salt: string, hashHex: string): boolean {
  const derived = crypto.scryptSync(plain, salt, 64);
  const stored = Buffer.from(hashHex, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

function signSessionToken(payload: SessionPayload): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(
  token: string,
  credSource: 'env' | 'claimed' | 'unconfigured',
  keySource: 'env' | 'claimed' | 'unconfigured',
  expectedUid?: string
): SessionPayload | null {
  if (!token || credSource === 'unconfigured' || keySource === 'unconfigured') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }
  if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !decoded ||
      decoded.credSource !== credSource ||
      decoded.keySource !== keySource ||
      typeof decoded.exp !== 'number' ||
      Date.now() > decoded.exp
    ) {
      return null;
    }
    if (decoded.sub !== 'admin-vault' && expectedUid && decoded.sub !== expectedUid) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

async function resolveOptionalUserUid(req: Request): Promise<string | undefined> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  const token = authHeader.slice(7).trim();
  if (!token) return undefined;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return decoded.uid;
  } catch {
    return undefined;
  }
}

function requireAdminIdentity(req: AuthRequest, res: Response, next: NextFunction): void {
  const email = req.user?.email?.toLowerCase() || '';
  if (email !== ADMIN_ACCOUNT_EMAIL) {
    res.status(403).json({ error: 'Administrator Google account is required.' });
    return;
  }
  next();
}

export async function verifyAdminSessionRequest(
  req: Request
): Promise<{ ok: boolean; actorId: string; actorEmail?: string; actorRole?: UserRole; permissions?: AdminPermission[] }> {
  const bearer = await authenticateBearerRequest(req);
  if (bearer.principal && (bearer.principal.role === 'admin' || bearer.principal.role === 'super_admin')) {
    return {
      ok: true,
      actorId: bearer.principal.uid,
      actorEmail: bearer.principal.email,
      actorRole: bearer.principal.role,
      permissions: bearer.principal.permissions,
    };
  }

  const credSource = getCredentialSource();
  const keySource = getSecurityKeySource();
  const rawToken = req.headers['x-admin-session'];
  const adminToken = typeof rawToken === 'string' ? rawToken.trim() : '';
  const uid = await resolveOptionalUserUid(req);
  const verified = verifySessionToken(adminToken, credSource, keySource, uid);
  if (verified) {
    return {
      ok: true,
      actorId: verified.sub || 'admin-vault',
      actorEmail: ADMIN_ACCOUNT_EMAIL,
      actorRole: 'super_admin',
    };
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        if (decoded.email_verified && decoded.email?.toLowerCase() === ADMIN_ACCOUNT_EMAIL) {
          return {
            ok: true,
            actorId: decoded.uid,
            actorEmail: ADMIN_ACCOUNT_EMAIL,
            actorRole: 'super_admin',
          };
        }
      } catch {
        // Invalid Firebase token
      }
    }
  }
  return { ok: false, actorId: '' };
}

export const adminAuthRouter = Router();

adminAuthRouter.get('/status', async (req: Request, res: Response) => {
  const credSource = getCredentialSource();
  const keySource = getSecurityKeySource();
  const rawToken = req.headers['x-admin-session'];
  const adminToken = typeof rawToken === 'string' ? rawToken.trim() : '';
  const uid = await resolveOptionalUserUid(req);
  const verified = verifySessionToken(adminToken, credSource, keySource, uid);

  res.json({
    configured: credSource !== 'unconfigured' && keySource !== 'unconfigured',
    credentialsConfigured: credSource !== 'unconfigured',
    authenticated: Boolean(verified),
    expiresAt: verified?.exp ?? null,
  });
});

adminAuthRouter.post('/claim', requireAuth, requireAdminIdentity, (req: AuthRequest, res: Response) => {
  const credSource = getCredentialSource();
  const keySource = getSecurityKeySource();
  if (credSource !== 'unconfigured' && keySource !== 'unconfigured') {
    res.status(409).json({
      error: 'Admin credentials and security key are already configured.',
    });
    return;
  }

  const parsed = ClaimAllSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Enter a valid email, password, and 6+ character security key.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  let finalCredSource: 'env' | 'claimed' = credSource === 'env' ? 'env' : 'claimed';
  if (credSource === 'unconfigured') {
    const emailLower = parsed.data.email.trim().toLowerCase();
    const salt = crypto.randomBytes(16).toString('hex');
    const hashHex = crypto.scryptSync(parsed.data.password, salt, 64).toString('hex');
    claimedCredential = { emailLower, salt, hashHex };
    finalCredSource = 'claimed';
  }

  let finalKeySource: 'env' | 'claimed' = keySource === 'env' ? 'env' : 'claimed';
  if (keySource === 'unconfigured') {
    const keySalt = crypto.randomBytes(16).toString('hex');
    const keyHashHex = crypto.scryptSync(parsed.data.securityKey.trim(), keySalt, 64).toString('hex');
    claimedSecurityKey = { salt: keySalt, hashHex: keyHashHex };
    finalKeySource = 'claimed';
  }

  const expiresAt = Date.now() + SESSION_TTL_MS;
  const token = signSessionToken({
    sub: req.user?.uid || 'admin-vault',
    credSource: finalCredSource,
    keySource: finalKeySource,
    exp: expiresAt,
  });

  res.status(201).json({
    token,
    expiresAt,
    source: finalCredSource,
    securityKeySource: finalKeySource,
  });
});

adminAuthRouter.post('/login', async (req: Request, res: Response) => {
  const uid = await resolveOptionalUserUid(req);
  const rateKey = uid || req.ip || 'anonymous-admin-login';
  const now = Date.now();
  const bucket = failedLoginBuckets.get(rateKey);
  if (bucket && now < bucket.resetAt && bucket.count >= MAX_FAILED_ATTEMPTS) {
    res.status(429).json({
      error: 'Too many failed attempts. Please wait a few minutes before trying again.',
    });
    return;
  }

  const credSource = getCredentialSource();
  if (credSource === 'unconfigured') {
    res.status(409).json({
      error: 'Admin email and password are not configured yet.',
    });
    return;
  }

  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Enter a valid email, password, and security key.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const emailLower = parsed.data.email.trim().toLowerCase();
  const password = parsed.data.password;
  const securityKey = parsed.data.securityKey.trim();

  // 1. Verify email & password
  let credentialsOk = false;
  const envCreds = getEnvCredentials();
  if (envCreds) {
    credentialsOk =
      constantTimeMatch(emailLower, envCreds.emailLower) &&
      constantTimeMatch(password, envCreds.password);
  } else if (claimedCredential) {
    credentialsOk =
      constantTimeMatch(emailLower, claimedCredential.emailLower) &&
      verifyScryptSecret(password, claimedCredential.salt, claimedCredential.hashHex);
  }

  if (!credentialsOk) {
    if (!bucket || now >= bucket.resetAt) {
      failedLoginBuckets.set(rateKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      bucket.count += 1;
    }
    res.status(401).json({ error: 'Invalid admin email, password, or security key.' });
    return;
  }

  // 2. Verify (or atomically claim first-run) security key after email + password succeeded
  const envSecKey = getEnvSecurityKey();
  let keySource: 'env' | 'claimed' = 'env';
  let keyOk = false;

  if (envSecKey) {
    keySource = 'env';
    keyOk = constantTimeMatch(securityKey, envSecKey);
  } else if (claimedSecurityKey) {
    keySource = 'claimed';
    keyOk = verifyScryptSecret(securityKey, claimedSecurityKey.salt, claimedSecurityKey.hashHex);
  } else {
    // First-run security key setup: caller already proved valid ADMIN_SECRET_EMAIL + ADMIN_SECRET_PASSWORD
    const keySalt = crypto.randomBytes(16).toString('hex');
    const keyHashHex = crypto.scryptSync(securityKey, keySalt, 64).toString('hex');
    claimedSecurityKey = { salt: keySalt, hashHex: keyHashHex };
    keySource = 'claimed';
    keyOk = true;
  }

  if (!keyOk) {
    if (!bucket || now >= bucket.resetAt) {
      failedLoginBuckets.set(rateKey, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      bucket.count += 1;
    }
    res.status(401).json({ error: 'Invalid admin email, password, or security key.' });
    return;
  }

  failedLoginBuckets.delete(rateKey);
  const expiresAt = now + SESSION_TTL_MS;
  const resolvedCredSource: 'env' | 'claimed' = envCreds ? 'env' : 'claimed';
  const token = signSessionToken({
    sub: uid || 'admin-vault',
    credSource: resolvedCredSource,
    keySource,
    exp: expiresAt,
  });

  res.json({
    token,
    expiresAt,
    source: resolvedCredSource,
    securityKeySource: keySource,
  });
});
