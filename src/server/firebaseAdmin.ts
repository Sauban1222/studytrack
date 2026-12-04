import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Request, Response, NextFunction } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import {
  SUPER_ADMIN_EMAIL,
  mapSafeUserRow,
  normalizePermissions,
  verifySessionToken,
  type AdminPermission,
  type SafeUserRecord,
  type UserRole,
} from './authService.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminAuth = getAuth(adminApp);

export interface AuthenticatedPrincipal {
  uid: string;
  email: string;
  username: string;
  studentId: string;
  role: UserRole;
  accountStatus: 'active' | 'inactive' | 'suspended';
  mustChangePassword: boolean;
  permissions: AdminPermission[];
  authMethod: 'session_token' | 'firebase';
  profile?: SafeUserRecord;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedPrincipal;
}

const rateWindowMs = 60_000;
const maxRequestsPerWindow = 120;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

const PASSWORD_CHANGE_ALLOWED_PATHS = new Set([
  '/api/auth/me',
  '/api/auth/change-password',
  '/api/auth/logout',
]);

async function loadUserFromDatabase(
  uid: string,
  fallbackEmail?: string
): Promise<SafeUserRecord | null> {
  if (!isSupabaseConfigured()) {
    if (fallbackEmail?.toLowerCase() === SUPER_ADMIN_EMAIL) {
      return {
        uid,
        email: fallbackEmail.toLowerCase(),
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
        role: 'super_admin',
        accountStatus: 'active',
        mustChangePassword: false,
        permissions: normalizePermissions([], 'super_admin'),
        createdBy: 'system',
        loginCount: 1,
      };
    }
    return null;
  }

  const sb = getSupabaseAdmin();
  const byUid = await sb.from('users').select('*').eq('uid', uid).maybeSingle();
  if (!byUid.error && byUid.data) {
    return mapSafeUserRow(byUid.data);
  }

  if (fallbackEmail) {
    const emailLower = fallbackEmail.trim().toLowerCase();
    const byEmail = await sb.from('users').select('*').ilike('email', emailLower).maybeSingle();
    if (!byEmail.error && byEmail.data) {
      return mapSafeUserRow(byEmail.data);
    }

    // Bootstrapped Super Admin record creation on first verified Google/Env authentication
    if (emailLower === SUPER_ADMIN_EMAIL) {
      const nowIso = new Date().toISOString();
      const { data: inserted, error: insErr } = await sb
        .from('users')
        .upsert(
          {
            uid,
            email: emailLower,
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

      if (!insErr && inserted) {
        return mapSafeUserRow(inserted);
      }
      return {
        uid,
        email: emailLower,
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
        role: 'super_admin',
        accountStatus: 'active',
        mustChangePassword: false,
        permissions: normalizePermissions([], 'super_admin'),
        createdBy: 'system',
        loginCount: 1,
      };
    }
  }

  return null;
}

export async function authenticateBearerRequest(
  req: Request
): Promise<{ principal?: AuthenticatedPrincipal; status?: number; error?: string; code?: string }> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { status: 401, error: 'Authentication required. Please sign in.' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { status: 401, error: 'Authentication token is missing.' };
  }

  // 1. Check unified server-signed session token first
  if (token.startsWith('sgt1.')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      return { status: 401, error: 'Invalid or expired authentication session.' };
    }

    const dbUser = await loadUserFromDatabase(
      payload.uid,
      payload.uid === 'super-admin-vault' ? SUPER_ADMIN_EMAIL : undefined
    );

    if (!dbUser) {
      return { status: 401, error: 'Account record could not be verified.' };
    }

    if (dbUser.accountStatus === 'suspended') {
      return { status: 403, error: 'Your account has been suspended by an administrator.' };
    }
    if (dbUser.accountStatus === 'inactive') {
      return { status: 403, error: 'Your account is currently inactive. Contact an administrator.' };
    }

    return {
      principal: {
        uid: dbUser.uid,
        email: dbUser.email,
        username: dbUser.username,
        studentId: dbUser.studentId,
        role: dbUser.role,
        accountStatus: dbUser.accountStatus,
        mustChangePassword: dbUser.mustChangePassword,
        permissions: dbUser.permissions,
        authMethod: 'session_token',
        profile: dbUser,
      },
    };
  }

  // 2. Fallback: Firebase ID token (strictly for provisioned accounts or bootstrapped Super Admin)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      return { status: 403, error: 'Please verify your email address before continuing.' };
    }

    const email = (decoded.email || '').trim().toLowerCase();
    const dbUser = await loadUserFromDatabase(decoded.uid, email);

    if (!dbUser) {
      return {
        status: 403,
        error:
          'Self-registration is disabled. Student and staff accounts are issued exclusively by an administrator.',
      };
    }

    if (dbUser.accountStatus !== 'active') {
      return { status: 403, error: 'Your account access has been paused by an administrator.' };
    }

    return {
      principal: {
        uid: dbUser.uid,
        email: dbUser.email,
        username: dbUser.username,
        studentId: dbUser.studentId,
        role: dbUser.role,
        accountStatus: dbUser.accountStatus,
        mustChangePassword: dbUser.mustChangePassword,
        permissions: dbUser.permissions,
        authMethod: 'firebase',
        profile: dbUser,
      },
    };
  } catch (err) {
    console.error('Token verification error:', err);
    return { status: 401, error: 'Invalid or expired authentication session.' };
  }
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const result = await authenticateBearerRequest(req);
  if (!result.principal) {
    res.status(result.status || 401).json({
      error: result.error || 'Authentication required.',
      ...(result.code ? { code: result.code } : {}),
    });
    return;
  }

  const principal = result.principal;

  // Enforce mandatory password change before accessing workspace data or AI endpoints
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`;
  if (principal.mustChangePassword && !PASSWORD_CHANGE_ALLOWED_PATHS.has(fullPath)) {
    res.status(403).json({
      error: 'You must change your temporary password before using the platform.',
      code: 'MUST_CHANGE_PASSWORD',
    });
    return;
  }

  const now = Date.now();
  const bucket = rateBuckets.get(principal.uid);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(principal.uid, { count: 1, resetAt: now + rateWindowMs });
  } else if (bucket.count >= maxRequestsPerWindow) {
    res.status(429).json({
      error: 'Rate limit exceeded. Please wait a minute before making more requests.',
    });
    return;
  } else {
    bucket.count += 1;
  }

  req.user = principal;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to access this area.' });
      return;
    }
    next();
  };
}

export function requirePermission(permission: AdminPermission) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role === 'super_admin') {
      next();
      return;
    }
    if (req.user.role !== 'admin' || !req.user.permissions.includes(permission)) {
      res.status(403).json({
        error: `This administrative action requires the '${permission}' permission.`,
      });
      return;
    }
    next();
  };
}
