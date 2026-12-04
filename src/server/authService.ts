import crypto from 'node:crypto';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';

export const SUPER_ADMIN_EMAIL = 'webdeveloper937@gmail.com';

export type UserRole = 'student' | 'admin' | 'super_admin';
export type AccountStatus = 'active' | 'inactive' | 'suspended';

export const ALL_ADMIN_PERMISSIONS = [
  'students.create',
  'students.edit',
  'students.suspend',
  'students.delete',
  'students.reset_password',
  'books.monitor',
  'books.inspect_content',
  'subjects.manage',
  'ai.monitor',
  'quizzes.manage',
  'notifications.send',
  'reports.export',
  'settings.manage',
] as const;

export type AdminPermission = (typeof ALL_ADMIN_PERMISSIONS)[number];

export interface AuthSessionPayload {
  v: 1;
  uid: string;
  role: UserRole;
  exp: number;
}

export interface SafeUserRecord {
  uid: string;
  email: string;
  username: string;
  studentId: string;
  fullName: string;
  phone: string;
  avatarUrl: string;
  educationLevel: string;
  gradeOrClass: string;
  subjects: string[];
  preferredLanguage: string;
  dailyStudyTargetHours: number;
  learningPreferences: string;
  additionalInfo: string;
  onboardingCompleted: boolean;
  role: UserRole;
  accountStatus: AccountStatus;
  mustChangePassword: boolean;
  permissions: AdminPermission[];
  createdBy: string;
  loginCount: number;
  lastLoginAt?: { seconds: number };
  createdAt?: { seconds: number };
  updatedAt?: { seconds: number };
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_HASH = crypto.scryptSync('studygenius-timing-guard', DUMMY_SALT, 64).toString('hex');

function getSessionSecret(): string {
  const configured =
    (process.env.AUTH_SESSION_SECRET || '').trim() ||
    (process.env.ADMIN_SESSION_SECRET || '').trim() ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (configured) {
    return crypto.createHash('sha256').update(`studygenius:${configured}`).digest('hex');
  }
  // Ephemeral process secret if no env var configured
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSecret;
}

let ephemeralSecret: string | null = null;

export function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function hashPassword(plain: string): { salt: string; hashHex: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(plain, salt, 64).toString('hex');
  return { salt, hashHex };
}

export function verifyPassword(plain: string, salt: string | null | undefined, hashHex: string | null | undefined): boolean {
  if (!salt || !hashHex) {
    // Timing-safe dummy run so invalid/uninitialized passwords take equivalent time
    const derived = crypto.scryptSync(plain, DUMMY_SALT, 64);
    const dummyBuf = Buffer.from(DUMMY_HASH, 'hex');
    crypto.timingSafeEqual(derived, dummyBuf);
    return false;
  }
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const stored = Buffer.from(hashHex, 'hex');
    return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function runDummyPasswordCheck(plain: string): void {
  const derived = crypto.scryptSync(plain, DUMMY_SALT, 64);
  const dummyBuf = Buffer.from(DUMMY_HASH, 'hex');
  crypto.timingSafeEqual(derived, dummyBuf);
}

export function constantTimeMatch(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function signSessionToken(uid: string, role: UserRole): { token: string; expiresAt: number } {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload: AuthSessionPayload = { v: 1, uid, role, exp };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return { token: `sgt1.${payloadB64}.${sig}`, expiresAt: exp };
}

export function verifySessionToken(token: string): AuthSessionPayload | null {
  if (!token || !token.startsWith('sgt1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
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
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AuthSessionPayload;
    if (
      !decoded ||
      decoded.v !== 1 ||
      typeof decoded.uid !== 'string' ||
      !decoded.uid ||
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

export function generateStrongTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function normalizePermissions(raw: unknown, role: UserRole): AdminPermission[] {
  if (role === 'super_admin') {
    return [...ALL_ADMIN_PERMISSIONS];
  }
  if (role !== 'admin') return [];
  if (!Array.isArray(raw) || raw.length === 0) {
    // Default full standard admin permissions when omitted
    return [
      'students.create',
      'students.edit',
      'students.suspend',
      'students.reset_password',
      'books.monitor',
      'subjects.manage',
      'ai.monitor',
      'quizzes.manage',
      'notifications.send',
      'reports.export',
      'settings.manage',
    ];
  }
  const allowedSet = new Set<string>(ALL_ADMIN_PERMISSIONS);
  return raw.filter((item): item is AdminPermission => typeof item === 'string' && allowedSet.has(item));
}

function toTs(iso: unknown): { seconds: number } | undefined {
  if (!iso || typeof iso !== 'string') return undefined;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return undefined;
  return { seconds: Math.floor(ms / 1000) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapSafeUserRow(r: any): SafeUserRecord {
  const emailLower = String(r.email ?? '').trim().toLowerCase();
  const rawRole = String(r.role ?? 'student');
  const role: UserRole =
    emailLower === SUPER_ADMIN_EMAIL
      ? 'super_admin'
      : rawRole === 'super_admin' || rawRole === 'admin'
        ? rawRole
        : 'student';
  const rawStatus = String(r.account_status ?? 'active');
  const accountStatus: AccountStatus =
    rawStatus === 'suspended' || rawStatus === 'inactive' ? rawStatus : 'active';

  return {
    uid: String(r.uid),
    email: String(r.email ?? ''),
    username: String(r.username ?? ''),
    studentId: String(r.student_id ?? ''),
    fullName: String(r.full_name ?? 'Student'),
    phone: String(r.phone ?? ''),
    avatarUrl: String(r.avatar_url ?? ''),
    educationLevel: String(r.education_level ?? ''),
    gradeOrClass: String(r.grade_or_class ?? ''),
    subjects: Array.isArray(r.subjects) ? r.subjects.map(String) : [],
    preferredLanguage: String(r.preferred_language ?? 'English'),
    dailyStudyTargetHours: Number(r.daily_study_target_hours ?? 3),
    learningPreferences: String(r.learning_preferences ?? ''),
    additionalInfo: String(r.additional_info ?? ''),
    onboardingCompleted: Boolean(r.onboarding_completed),
    role,
    accountStatus,
    mustChangePassword: Boolean(r.must_change_password),
    permissions: normalizePermissions(r.permissions, role),
    createdBy: String(r.created_by ?? ''),
    loginCount: Number(r.login_count ?? 0),
    lastLoginAt: toTs(r.last_login_at),
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

export function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('could not find') ||
    msg.includes('does not exist')
  );
}

// Ephemeral fallback log buffer if admin_activity_logs table hasn't been created yet
const memoryAdminAuditLogs: Array<{
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}> = [];

export async function recordAdminAuditLog(params: {
  actorUid: string;
  actorEmail?: string;
  actorRole?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const entry = {
    id: `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail || '',
    actorRole: params.actorRole || 'admin',
    action: params.action,
    targetType: params.targetType || '',
    targetId: params.targetId || '',
    details: params.details || {},
    createdAt: new Date().toISOString(),
  };

  memoryAdminAuditLogs.unshift(entry);
  if (memoryAdminAuditLogs.length > 200) {
    memoryAdminAuditLogs.length = 200;
  }

  if (!isSupabaseConfigured()) return;
  try {
    const sb = getSupabaseAdmin();
    const { error } = await sb.from('admin_activity_logs').insert({
      id: entry.id,
      actor_uid: entry.actorUid,
      actor_email: entry.actorEmail,
      actor_role: entry.actorRole,
      action: entry.action,
      target_type: entry.targetType,
      target_id: entry.targetId,
      details: entry.details,
      created_at: entry.createdAt,
    });
    if (error && !isMissingSchemaError(error)) {
      console.error('recordAdminAuditLog error:', error.message);
    }
  } catch (err) {
    console.error('recordAdminAuditLog failed:', err);
  }
}

export function getMemoryAdminAuditLogs() {
  return [...memoryAdminAuditLogs];
}
