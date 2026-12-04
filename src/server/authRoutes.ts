import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  SUPER_ADMIN_EMAIL,
  cleanEnvValue,
  constantTimeMatch,
  hashPassword,
  isMissingSchemaError,
  mapSafeUserRow,
  normalizePermissions,
  recordAdminAuditLog,
  runDummyPasswordCheck,
  signSessionToken,
  verifyPassword,
} from './authService.ts';
import { requireAuth, type AuthRequest } from './firebaseAdmin.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';

export const authRouter = Router();

const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const loginRateBuckets = new Map<string, { count: number; resetAt: number }>();

const LoginSchema = z.object({
  identifier: z.string().trim().min(2).max(254),
  password: z.string().min(1).max(128),
  securityKey: z.string().trim().max(64).optional(),
  portal: z.enum(['student', 'admin']).optional().default('student'),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional().default(''),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters long.')
    .max(128)
    .refine(
      (val) => /[A-Za-z]/.test(val) && /\d/.test(val),
      'New password must include at least one letter and one number.'
    ),
});

const PasswordResetRequestSchema = z.object({
  identifier: z.string().trim().min(2).max(254),
  reason: z.string().trim().max(400).optional().default(''),
});

// In-memory reset request store fallback if password_reset_requests table is missing
const memoryResetRequests: Array<{
  id: string;
  userUid: string;
  identifier: string;
  reason: string;
  status: 'pending' | 'resolved' | 'dismissed';
  resolvedBy: string;
  createdAt: string;
  resolvedAt?: string;
}> = [];

export function getMemoryResetRequests() {
  return [...memoryResetRequests];
}

function getRateKey(req: Request, identifier: string): string {
  const ip = req.ip || 'unknown';
  return `${ip}:${identifier.toLowerCase()}`;
}

function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const bucket = loginRateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    loginRateBuckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    bucket.count += 1;
  }
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const bucket = loginRateBuckets.get(key);
  return Boolean(bucket && now < bucket.resetAt && bucket.count >= MAX_LOGIN_ATTEMPTS);
}

authRouter.post('/login', async (req: Request, res: Response) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid username or email and password.' });
    return;
  }

  const identifierRaw = parsed.data.identifier.trim();
  const identifierLower = identifierRaw.toLowerCase();
  const password = parsed.data.password;
  const securityKey = (parsed.data.securityKey || '').trim();
  const rateKey = getRateKey(req, identifierLower);

  if (isRateLimited(rateKey)) {
    res.status(429).json({
      error: 'Too many failed login attempts. Please wait 5 minutes before trying again.',
    });
    return;
  }

  // 1. Check Environment Super Admin credentials (for admin portal / super-admin recovery)
  const envEmail = cleanEnvValue(process.env.ADMIN_DASHBOARD_EMAIL).toLowerCase();
  const envPassword = cleanEnvValue(process.env.ADMIN_DASHBOARD_PASSWORD);
  const envSecKey = cleanEnvValue(process.env.ADMIN_DASHBOARD_SECURITY_KEY);

  if (envEmail && envPassword && constantTimeMatch(identifierLower, envEmail)) {
    const passOk = constantTimeMatch(password, envPassword);
    const keyOk = !envSecKey || constantTimeMatch(securityKey, envSecKey);

    if (!passOk || !keyOk) {
      recordFailedAttempt(rateKey);
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    loginRateBuckets.delete(rateKey);
    const nowIso = new Date().toISOString();

    let safeUser = null;
    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin();
      const existing = await sb
        .from('users')
        .select('*')
        .ilike('email', SUPER_ADMIN_EMAIL)
        .maybeSingle();

      if (!existing.error && existing.data) {
        const nextCount = Number(existing.data.login_count ?? 0) + 1;
        const { data: updated } = await sb
          .from('users')
          .update({
            role: 'super_admin',
            account_status: 'active',
            login_count: nextCount,
            last_login_at: nowIso,
            updated_at: nowIso,
          })
          .eq('uid', existing.data.uid)
          .select('*')
          .maybeSingle();
        safeUser = mapSafeUserRow(updated || existing.data);
      } else {
        const { data: inserted } = await sb
          .from('users')
          .upsert(
            {
              uid: 'super-admin-vault',
              email: SUPER_ADMIN_EMAIL,
              username: 'superadmin',
              full_name: 'Super Administrator',
              onboarding_completed: true,
              role: 'super_admin',
              account_status: 'active',
              must_change_password: false,
              permissions: normalizePermissions([], 'super_admin'),
              created_by: 'system',
              login_count: 1,
              last_login_at: nowIso,
              created_at: nowIso,
              updated_at: nowIso,
            },
            { onConflict: 'uid' }
          )
          .select('*')
          .maybeSingle();
        if (inserted) safeUser = mapSafeUserRow(inserted);
      }
    }

    if (!safeUser) {
      safeUser = {
        uid: 'super-admin-vault',
        email: SUPER_ADMIN_EMAIL,
        username: 'superadmin',
        studentId: '',
        fullName: 'Super Administrator',
        phone: '',
        avatarUrl: '',
        educationLevel: '',
        gradeOrClass: '',
        subjects: [],
        preferredLanguage: 'English',
        dailyStudyTargetHours: 3,
        learningPreferences: '',
        additionalInfo: '',
        onboardingCompleted: true,
        role: 'super_admin' as const,
        accountStatus: 'active' as const,
        mustChangePassword: false,
        permissions: normalizePermissions([], 'super_admin'),
        createdBy: 'system',
        loginCount: 1,
      };
    }

    const { token, expiresAt } = signSessionToken(safeUser.uid, 'super_admin');
    await recordAdminAuditLog({
      actorUid: safeUser.uid,
      actorEmail: safeUser.email,
      actorRole: 'super_admin',
      action: 'super_admin_login',
      targetType: 'session',
      targetId: safeUser.uid,
    });

    res.json({
      token,
      expiresAt,
      user: safeUser,
      mustChangePassword: false,
    });
    return;
  }

  // 2. Standard database resolution by username OR email (without exposing mapping or existence)
  if (!isSupabaseConfigured()) {
    runDummyPasswordCheck(password);
    recordFailedAttempt(rateKey);
    res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
    return;
  }

  try {
    const sb = getSupabaseAdmin();
    const isEmailInput = identifierLower.includes('@');
    let userRow = null;

    if (isEmailInput) {
      const { data, error } = await sb
        .from('users')
        .select('*')
        .ilike('email', identifierLower)
        .maybeSingle();
      if (error && !isMissingSchemaError(error)) throw error;
      userRow = data;
    } else {
      const { data, error } = await sb
        .from('users')
        .select('*')
        .ilike('username', identifierLower)
        .maybeSingle();
      if (error && !isMissingSchemaError(error)) throw error;
      userRow = data;
    }

    if (!userRow) {
      runDummyPasswordCheck(password);
      recordFailedAttempt(rateKey);
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    const passwordValid = verifyPassword(
      password,
      userRow.password_salt,
      userRow.password_hash
    );

    if (!passwordValid) {
      recordFailedAttempt(rateKey);
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    // Require optional portal security key if admin portal login & env key is enforced for staff
    const mapped = mapSafeUserRow(userRow);

    if (parsed.data.portal === 'admin' && mapped.role === 'student') {
      recordFailedAttempt(rateKey);
      res.status(403).json({
        error: 'This sign-in tab is restricted to authorized administrators.',
      });
      return;
    }

    if (mapped.accountStatus === 'suspended') {
      res.status(403).json({
        error: 'Your account has been suspended by an administrator.',
      });
      return;
    }
    if (mapped.accountStatus === 'inactive') {
      res.status(403).json({
        error: 'Your account is inactive. Please contact your institution administrator.',
      });
      return;
    }

    loginRateBuckets.delete(rateKey);
    const nowIso = new Date().toISOString();
    const nextCount = Math.min(100000, Math.max(1, Number(userRow.login_count ?? 0) + 1));

    const { data: updatedRow } = await sb
      .from('users')
      .update({
        login_count: nextCount,
        last_login_at: nowIso,
        updated_at: nowIso,
      })
      .eq('uid', mapped.uid)
      .select('*')
      .maybeSingle();

    const finalUser = updatedRow ? mapSafeUserRow(updatedRow) : { ...mapped, loginCount: nextCount };

    if (finalUser.role === 'student') {
      await sb.from('activity_logs').insert({
        id: `act_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        user_id: finalUser.uid,
        activity_type: 'login',
        title: `Signed in (${finalUser.username || finalUser.studentId || 'Student'})`,
        subject: 'Account',
        minutes_spent: 0,
      });
    } else {
      await recordAdminAuditLog({
        actorUid: finalUser.uid,
        actorEmail: finalUser.email,
        actorRole: finalUser.role,
        action: `${finalUser.role}_login`,
        targetType: 'session',
        targetId: finalUser.uid,
      });
    }

    const { token, expiresAt } = signSessionToken(finalUser.uid, finalUser.role);
    res.json({
      token,
      expiresAt,
      user: finalUser,
      mustChangePassword: finalUser.mustChangePassword,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to complete sign-in right now. Please try again.' });
  }
});

authRouter.get('/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({
    user: req.user?.profile || null,
    role: req.user?.role,
    permissions: req.user?.permissions || [],
    mustChangePassword: Boolean(req.user?.mustChangePassword),
  });
});

authRouter.post('/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = ChangePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Enter a valid new password.';
    res.status(400).json({ error: firstMsg });
    return;
  }

  if (!isSupabaseConfigured()) {
    res.status(503).json({ error: 'Database is not configured.' });
    return;
  }

  const uid = req.user!.uid;
  const sb = getSupabaseAdmin();
  try {
    const { data: userRow, error: fetchErr } = await sb
      .from('users')
      .select('*')
      .eq('uid', uid)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!userRow) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    // Require current password verification when user already changed from temporary password
    if (!userRow.must_change_password) {
      if (!parsed.data.currentPassword) {
        res.status(400).json({ error: 'Please enter your current password.' });
        return;
      }
      const matches = verifyPassword(
        parsed.data.currentPassword,
        userRow.password_salt,
        userRow.password_hash
      );
      if (!matches) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    // Prevent reusing the exact temporary password
    if (
      userRow.password_hash &&
      userRow.password_salt &&
      verifyPassword(parsed.data.newPassword, userRow.password_salt, userRow.password_hash)
    ) {
      res.status(400).json({ error: 'Please choose a new password different from your temporary password.' });
      return;
    }

    const { salt, hashHex } = hashPassword(parsed.data.newPassword);
    const nowIso = new Date().toISOString();
    const { data: updated, error: updErr } = await sb
      .from('users')
      .update({
        password_hash: hashHex,
        password_salt: salt,
        must_change_password: false,
        updated_at: nowIso,
      })
      .eq('uid', uid)
      .select('*')
      .single();

    if (updErr) throw updErr;

    await sb.from('activity_logs').insert({
      id: `act_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      user_id: uid,
      activity_type: 'password_changed',
      title: 'Updated account password',
      subject: 'Security',
      minutes_spent: 0,
    });

    const safeUser = mapSafeUserRow(updated);
    res.json({
      ok: true,
      user: safeUser,
      mustChangePassword: false,
    });
  } catch (err) {
    console.error('change-password error:', err);
    res.status(500).json({ error: 'Unable to update password right now.' });
  }
});

authRouter.post('/request-password-reset', async (req: Request, res: Response) => {
  const parsed = PasswordResetRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter your username or email.' });
    return;
  }

  const identifier = parsed.data.identifier.trim();
  const rateKey = `reset:${getRateKey(req, identifier)}`;
  if (isRateLimited(rateKey)) {
    res.status(429).json({
      error: 'Too many requests. Please wait a few minutes before trying again.',
    });
    return;
  }
  recordFailedAttempt(rateKey);

  // Enumeration-safe lookup: always return generic confirmation message
  let userUid = '';
  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const lower = identifier.toLowerCase();
      const resUser = lower.includes('@')
        ? await sb.from('users').select('uid').ilike('email', lower).maybeSingle()
        : await sb.from('users').select('uid').ilike('username', lower).maybeSingle();
      if (!resUser.error && resUser.data) {
        userUid = String(resUser.data.uid);
      }

      const id = `pwr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const nowIso = new Date().toISOString();
      const entry = {
        id,
        userUid,
        identifier: identifier.slice(0, 200),
        reason: parsed.data.reason.slice(0, 400),
        status: 'pending' as const,
        resolvedBy: '',
        createdAt: nowIso,
      };
      memoryResetRequests.unshift(entry);
      if (memoryResetRequests.length > 100) memoryResetRequests.length = 100;

      const { error: insErr } = await sb.from('password_reset_requests').insert({
        id,
        user_uid: userUid,
        identifier: entry.identifier,
        reason: entry.reason,
        status: 'pending',
        created_at: nowIso,
      });
      if (insErr && !isMissingSchemaError(insErr)) {
        console.error('password_reset_requests insert error:', insErr.message);
      }
    } catch (err) {
      console.error('request-password-reset non-fatal error:', err);
    }
  }

  res.json({
    ok: true,
    message:
      'If an active account matches those details, your password reset request has been forwarded to your administrator.',
  });
});

authRouter.post('/logout', requireAuth, async (req: AuthRequest, res: Response) => {
  if (req.user && (req.user.role === 'admin' || req.user.role === 'super_admin')) {
    await recordAdminAuditLog({
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: `${req.user.role}_logout`,
      targetType: 'session',
      targetId: req.user.uid,
    });
  }
  res.json({ ok: true });
});
