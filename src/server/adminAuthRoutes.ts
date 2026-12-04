import crypto from 'node:crypto';
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from './firebaseAdmin.ts';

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

interface SessionPayload {
  uid: string;
  mode: 'env' | 'claimed';
  exp: number;
}

let claimedCredential: ClaimedCredential | null = null;
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();

const CredentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

const ClaimSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

function getEnvCredentials(): { emailLower: string; password: string } | null {
  const envEmail = (process.env.ADMIN_SECRET_EMAIL || '').trim().toLowerCase();
  const envPassword = (process.env.ADMIN_SECRET_PASSWORD || '').trim();
  if (!envPassword) return null;
  return {
    emailLower: envEmail || ADMIN_ACCOUNT_EMAIL,
    password: envPassword,
  };
}

function getCurrentSource(): 'env' | 'claimed' | 'unconfigured' {
  if (getEnvCredentials()) return 'env';
  if (claimedCredential) return 'claimed';
  return 'unconfigured';
}

function constantTimeMatch(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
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
  expectedUid: string,
  expectedSource: 'env' | 'claimed' | 'unconfigured'
): SessionPayload | null {
  if (!token || expectedSource === 'unconfigured') return null;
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
      decoded.uid !== expectedUid ||
      decoded.mode !== expectedSource ||
      typeof decoded.exp !== 'number' ||
      Date.now() > decoded.exp
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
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

export const adminAuthRouter = Router();
adminAuthRouter.use(requireAuth);
adminAuthRouter.use(requireAdminIdentity);

adminAuthRouter.get('/status', (req: AuthRequest, res: Response) => {
  const source = getCurrentSource();
  const rawToken = req.headers['x-admin-session'];
  const adminToken = typeof rawToken === 'string' ? rawToken.trim() : '';
  const verified = req.user ? verifySessionToken(adminToken, req.user.uid, source) : null;

  res.json({
    configured: source !== 'unconfigured',
    source,
    authenticated: Boolean(verified),
    expiresAt: verified?.exp ?? null,
  });
});

adminAuthRouter.post('/claim', (req: AuthRequest, res: Response) => {
  const source = getCurrentSource();
  if (source !== 'unconfigured') {
    res.status(409).json({
      error: 'Admin secret credentials are already configured. Sign in with them to unlock.',
    });
    return;
  }

  const parsed = ClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Enter a valid email and an 8+ character password.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const emailLower = parsed.data.email.trim().toLowerCase();
  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(parsed.data.password, salt, 64).toString('hex');

  claimedCredential = {
    emailLower,
    salt,
    hashHex,
  };

  const expiresAt = Date.now() + SESSION_TTL_MS;
  const token = signSessionToken({
    uid: req.user!.uid,
    mode: 'claimed',
    exp: expiresAt,
  });

  res.status(201).json({
    token,
    expiresAt,
    source: 'claimed',
  });
});

adminAuthRouter.post('/login', (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const now = Date.now();
  const bucket = failedLoginBuckets.get(uid);
  if (bucket && now < bucket.resetAt && bucket.count >= MAX_FAILED_ATTEMPTS) {
    res.status(429).json({
      error: 'Too many failed attempts. Please wait a few minutes before trying again.',
    });
    return;
  }

  const source = getCurrentSource();
  if (source === 'unconfigured') {
    res.status(409).json({
      error: 'Admin secret credentials have not been claimed yet.',
    });
    return;
  }

  const parsed = CredentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and password.' });
    return;
  }

  const emailLower = parsed.data.email.trim().toLowerCase();
  const password = parsed.data.password;

  let isValid = false;
  const envCreds = getEnvCredentials();

  if (envCreds) {
    const emailMatch = constantTimeMatch(emailLower, envCreds.emailLower);
    const passMatch = constantTimeMatch(password, envCreds.password);
    isValid = emailMatch && passMatch;
  } else if (claimedCredential) {
    const emailMatch = constantTimeMatch(emailLower, claimedCredential.emailLower);
    const derived = crypto.scryptSync(password, claimedCredential.salt, 64);
    const stored = Buffer.from(claimedCredential.hashHex, 'hex');
    const passMatch = derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
    isValid = emailMatch && passMatch;
  }

  if (!isValid) {
    if (!bucket || now >= bucket.resetAt) {
      failedLoginBuckets.set(uid, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      bucket.count += 1;
    }
    res.status(401).json({ error: 'Invalid secret admin email or password.' });
    return;
  }

  failedLoginBuckets.delete(uid);
  const expiresAt = now + SESSION_TTL_MS;
  const mode = envCreds ? 'env' : 'claimed';
  const token = signSessionToken({
    uid,
    mode,
    exp: expiresAt,
  });

  res.json({
    token,
    expiresAt,
    source: mode,
  });
});
