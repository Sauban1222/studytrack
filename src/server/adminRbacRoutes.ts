import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { verifyAdminSessionRequest } from './adminAuthRoutes.ts';
import { getMemoryResetRequests } from './authRoutes.ts';
import {
  ALL_ADMIN_PERMISSIONS,
  SUPER_ADMIN_EMAIL,
  generateStrongTemporaryPassword,
  getMemoryAdminAuditLogs,
  hashPassword,
  isMissingSchemaError,
  mapSafeUserRow,
  normalizePermissions,
  recordAdminAuditLog,
  type AdminPermission,
  type UserRole,
} from './authService.ts';
import { getMemoryAiUsageLogs } from './gemini.ts';
import {
  addMemoryNotification,
  deleteMemoryNotification,
  getMemoryNotifications,
  mapNotificationRow,
} from './studentExtrasRoutes.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';

interface StaffAuthedRequest extends Request {
  staffActor?: {
    uid: string;
    email: string;
    role: UserRole;
    permissions: AdminPermission[];
  };
}

const SafeIdSchema = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);

function clampStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function clampStrList(arr: unknown, maxItems: number, maxLen = 400): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => String(item ?? '').trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

async function requireStaff(
  req: StaffAuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const verified = await verifyAdminSessionRequest(req);
  if (!verified.ok) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  const role: UserRole = verified.actorRole === 'admin' ? 'admin' : 'super_admin';
  const permissions =
    role === 'super_admin'
      ? [...ALL_ADMIN_PERMISSIONS]
      : normalizePermissions(verified.permissions, 'admin');

  req.staffActor = {
    uid: verified.actorId || 'admin-vault',
    email: verified.actorEmail || SUPER_ADMIN_EMAIL,
    role,
    permissions,
  };
  next();
}

function requireStaffPermission(permission: AdminPermission) {
  return (req: StaffAuthedRequest, res: Response, next: NextFunction): void => {
    const actor = req.staffActor;
    if (!actor) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    if (actor.role === 'super_admin' || actor.permissions.includes(permission)) {
      next();
      return;
    }
    res.status(403).json({
      error: `Your administrator role lacks the '${permission}' permission.`,
    });
  };
}

function requireSuperAdmin(req: StaffAuthedRequest, res: Response, next: NextFunction): void {
  if (!req.staffActor) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  if (req.staffActor.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Admin privileges are required for this operation.' });
    return;
  }
  next();
}

function requireSupabase(_req: Request, res: Response, next: NextFunction): void {
  if (!isSupabaseConfigured()) {
    res.status(503).json({ error: 'Supabase database is not configured.' });
    return;
  }
  next();
}

function slugUsernamePart(fullName: string): string {
  const cleaned = fullName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return 'student';
  if (cleaned.length === 1) return cleaned[0].slice(0, 14);
  return `${cleaned[0].slice(0, 10)}.${cleaned[cleaned.length - 1].slice(0, 10)}`;
}

async function generateUniqueStudentId(): Promise<string> {
  const year = new Date().getFullYear();
  const sb = getSupabaseAdmin();
  const { count } = await sb
    .from('users')
    .select('uid', { count: 'exact', head: true })
    .eq('role', 'student');
  let seq = (count ?? 0) + 1;
  for (let i = 0; i < 15; i++) {
    const candidate = `SG-${year}-${String(seq + i).padStart(3, '0')}`;
    const existing = await sb
      .from('users')
      .select('uid')
      .eq('student_id', candidate)
      .maybeSingle();
    if (!existing.error && !existing.data) {
      return candidate;
    }
  }
  return `SG-${year}-${crypto.randomInt(1000, 9999)}`;
}

async function generateUniqueUsername(fullName: string): Promise<string> {
  const base = slugUsernamePart(fullName);
  const year = new Date().getFullYear();
  const sb = getSupabaseAdmin();
  const candidates = [
    `${base}${year}`,
    `${base}${year}.${crypto.randomInt(10, 99)}`,
    `${base}.${crypto.randomInt(100, 999)}`,
  ];
  for (const cand of candidates) {
    const { data, error } = await sb
      .from('users')
      .select('uid')
      .ilike('username', cand)
      .maybeSingle();
    if (!error && !data) return cand;
  }
  return `${base}.${crypto.randomBytes(2).toString('hex')}`;
}

export const adminRbacRouter = Router();

// ==========================================
// ADMIN: STUDENT ACCOUNT LIFECYCLE
// ==========================================

const CreateStudentSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Valid email address is required.').max(254),
  phone: z.string().trim().max(32).optional().default(''),
  studentId: z.string().trim().max(40).optional().default(''),
  username: z
    .string()
    .trim()
    .max(60)
    .optional()
    .default('')
    .refine(
      (v) => !v || /^[a-zA-Z0-9._-]{3,50}$/.test(v),
      'Username may only contain letters, numbers, dots, underscores, and hyphens (min 3 chars).'
    ),
  temporaryPassword: z.string().max(128).optional().default(''),
  accountStatus: z.enum(['active', 'inactive', 'suspended']).optional().default('active'),
  educationLevel: z.string().max(60).optional().default('Undergraduate'),
  gradeOrClass: z.string().max(60).optional().default(''),
  subjects: z.array(z.string()).max(20).optional().default([]),
  avatarUrl: z.string().max(500).optional().default(''),
  additionalInfo: z.string().max(1000).optional().default(''),
});

adminRbacRouter.post(
  '/admin/students',
  requireStaff,
  requireStaffPermission('students.create'),
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const parsed = CreateStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student data.' });
      return;
    }

    const d = parsed.data;
    const emailLower = d.email.trim().toLowerCase();
    const sb = getSupabaseAdmin();

    try {
      // Uniqueness checks
      const emailCheck = await sb
        .from('users')
        .select('uid')
        .ilike('email', emailLower)
        .maybeSingle();
      if (emailCheck.error && !isMissingSchemaError(emailCheck.error)) throw emailCheck.error;
      if (emailCheck.data) {
        res.status(409).json({ error: 'An account with this email address already exists.' });
        return;
      }

      const username = d.username
        ? d.username.trim().toLowerCase()
        : await generateUniqueUsername(d.fullName);

      const usernameCheck = await sb
        .from('users')
        .select('uid')
        .ilike('username', username)
        .maybeSingle();
      if (usernameCheck.error && !isMissingSchemaError(usernameCheck.error)) {
        if (
          usernameCheck.error.code === '42703' ||
          (usernameCheck.error.message || '').toLowerCase().includes('username')
        ) {
          res.status(503).json({
            error:
              'Database schema update required: run the updated supabase/schema.sql script in Supabase SQL Editor to enable student usernames and passwords.',
          });
          return;
        }
        throw usernameCheck.error;
      }
      if (usernameCheck.data) {
        res.status(409).json({ error: `Username "${username}" is already taken.` });
        return;
      }

      const studentId = d.studentId ? d.studentId.trim().toUpperCase() : await generateUniqueStudentId();
      const idCheck = await sb
        .from('users')
        .select('uid')
        .eq('student_id', studentId)
        .maybeSingle();
      if (!idCheck.error && idCheck.data) {
        res.status(409).json({ error: `Student ID "${studentId}" is already assigned.` });
        return;
      }

      const temporaryPassword =
        d.temporaryPassword && d.temporaryPassword.trim().length >= 8
          ? d.temporaryPassword.trim()
          : generateStrongTemporaryPassword(12);

      const { salt, hashHex } = hashPassword(temporaryPassword);
      const uid = `stu_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const nowIso = new Date().toISOString();

      const { data: inserted, error: insErr } = await sb
        .from('users')
        .insert({
          uid,
          email: emailLower,
          username,
          student_id: studentId,
          full_name: clampStr(d.fullName, 120),
          phone: clampStr(d.phone, 32),
          avatar_url: clampStr(d.avatarUrl, 500),
          education_level: clampStr(d.educationLevel, 60) || 'Undergraduate',
          grade_or_class: clampStr(d.gradeOrClass, 60),
          subjects: clampStrList(d.subjects, 20, 80),
          preferred_language: 'English',
          daily_study_target_hours: 3,
          learning_preferences: '',
          additional_info: clampStr(d.additionalInfo, 1000),
          onboarding_completed: true,
          role: 'student',
          account_status: d.accountStatus,
          password_hash: hashHex,
          password_salt: salt,
          must_change_password: true,
          permissions: [],
          created_by: req.staffActor!.uid,
          login_count: 0,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();

      if (insErr) throw insErr;

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: req.staffActor!.role,
        action: 'student_created',
        targetType: 'student',
        targetId: uid,
        details: { studentId, username, fullName: d.fullName, status: d.accountStatus },
      });

      res.status(201).json({
        student: mapSafeUserRow(inserted),
        temporaryPassword,
      });
    } catch (err) {
      console.error('create student error:', err);
      res.status(500).json({ error: 'Unable to create student account.' });
    }
  }
);

adminRbacRouter.patch(
  '/admin/students/:uid',
  requireStaff,
  requireStaffPermission('students.edit'),
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const uid = SafeIdSchema.safeParse(req.params.uid);
    const schema = z.object({
      fullName: z.string().trim().min(1).max(120).optional(),
      email: z.string().trim().email().max(254).optional(),
      phone: z.string().max(32).optional(),
      username: z
        .string()
        .trim()
        .max(60)
        .optional()
        .refine((v) => !v || /^[a-zA-Z0-9._-]{3,50}$/.test(v), 'Invalid username format.'),
      studentId: z.string().trim().max(40).optional(),
      educationLevel: z.string().max(60).optional(),
      gradeOrClass: z.string().max(60).optional(),
      subjects: z.array(z.string()).max(20).optional(),
      accountStatus: z.enum(['active', 'inactive', 'suspended']).optional(),
      additionalInfo: z.string().max(1000).optional(),
      dailyStudyTargetHours: z.number().min(0.5).max(16).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!uid.success || !parsed.success) {
      res.status(400).json({ error: parsed.success ? 'Invalid student ID.' : parsed.error.issues[0]?.message || 'Invalid payload.' });
      return;
    }

    const d = parsed.data;
    const sb = getSupabaseAdmin();
    try {
      const existing = await sb.from('users').select('*').eq('uid', uid.data).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data || existing.data.role !== 'student') {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (d.fullName !== undefined) upd.full_name = clampStr(d.fullName, 120);
      if (d.email !== undefined) upd.email = d.email.trim().toLowerCase();
      if (d.phone !== undefined) upd.phone = clampStr(d.phone, 32);
      if (d.username !== undefined && d.username.trim()) {
        const lowerU = d.username.trim().toLowerCase();
        const clash = await sb
          .from('users')
          .select('uid')
          .ilike('username', lowerU)
          .neq('uid', uid.data)
          .maybeSingle();
        if (!clash.error && clash.data) {
          res.status(409).json({ error: 'That username is already used by another account.' });
          return;
        }
        upd.username = lowerU;
      }
      if (d.studentId !== undefined && d.studentId.trim()) {
        upd.student_id = d.studentId.trim().toUpperCase();
      }
      if (d.educationLevel !== undefined) upd.education_level = clampStr(d.educationLevel, 60);
      if (d.gradeOrClass !== undefined) upd.grade_or_class = clampStr(d.gradeOrClass, 60);
      if (d.subjects !== undefined) upd.subjects = clampStrList(d.subjects, 20, 80);
      if (d.accountStatus !== undefined) upd.account_status = d.accountStatus;
      if (d.additionalInfo !== undefined) upd.additional_info = clampStr(d.additionalInfo, 1000);
      if (d.dailyStudyTargetHours !== undefined) {
        upd.daily_study_target_hours = Math.min(16, Math.max(0.5, d.dailyStudyTargetHours));
      }

      const { data: updated, error } = await sb
        .from('users')
        .update(upd)
        .eq('uid', uid.data)
        .select('*')
        .single();
      if (error) throw error;

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: req.staffActor!.role,
        action: 'student_updated',
        targetType: 'student',
        targetId: uid.data,
        details: { updatedFields: Object.keys(upd) },
      });

      res.json({ student: mapSafeUserRow(updated) });
    } catch (err) {
      console.error('update student error:', err);
      res.status(500).json({ error: 'Failed to update student profile.' });
    }
  }
);

adminRbacRouter.post(
  '/admin/students/:uid/status',
  requireStaff,
  requireStaffPermission('students.suspend'),
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const uid = SafeIdSchema.safeParse(req.params.uid);
    const schema = z.object({
      status: z.enum(['active', 'inactive', 'suspended']),
    });
    const parsed = schema.safeParse(req.body);
    if (!uid.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid student status payload.' });
      return;
    }

    const sb = getSupabaseAdmin();
    try {
      const { data: updated, error } = await sb
        .from('users')
        .update({
          account_status: parsed.data.status,
          updated_at: new Date().toISOString(),
        })
        .eq('uid', uid.data)
        .eq('role', 'student')
        .select('*')
        .maybeSingle();

      if (error) throw error;
      if (!updated) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: req.staffActor!.role,
        action: `student_status_${parsed.data.status}`,
        targetType: 'student',
        targetId: uid.data,
      });

      res.json({ student: mapSafeUserRow(updated) });
    } catch (err) {
      console.error('update student status error:', err);
      res.status(500).json({ error: 'Failed to update student status.' });
    }
  }
);

adminRbacRouter.post(
  '/admin/students/:uid/reset-password',
  requireStaff,
  requireStaffPermission('students.reset_password'),
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const uid = SafeIdSchema.safeParse(req.params.uid);
    if (!uid.success) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const sb = getSupabaseAdmin();
    try {
      const existing = await sb
        .from('users')
        .select('*')
        .eq('uid', uid.data)
        .eq('role', 'student')
        .maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      const temporaryPassword = generateStrongTemporaryPassword(12);
      const { salt, hashHex } = hashPassword(temporaryPassword);
      const nowIso = new Date().toISOString();

      const { data: updated, error: updErr } = await sb
        .from('users')
        .update({
          password_hash: hashHex,
          password_salt: salt,
          must_change_password: true,
          updated_at: nowIso,
        })
        .eq('uid', uid.data)
        .select('*')
        .single();
      if (updErr) throw updErr;

      // Mark any pending reset requests for this student as resolved
      try {
        await sb
          .from('password_reset_requests')
          .update({
            status: 'resolved',
            resolved_by: req.staffActor!.email,
            resolved_at: nowIso,
          })
          .eq('user_uid', uid.data)
          .eq('status', 'pending');
      } catch {
        // Ignore if table not migrated yet
      }

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: req.staffActor!.role,
        action: 'student_password_reset',
        targetType: 'student',
        targetId: uid.data,
        details: { username: existing.data.username, studentId: existing.data.student_id },
      });

      res.json({
        student: mapSafeUserRow(updated),
        temporaryPassword,
      });
    } catch (err) {
      console.error('reset student password error:', err);
      res.status(500).json({ error: 'Failed to reset student password.' });
    }
  }
);

adminRbacRouter.delete(
  '/admin/students/:uid',
  requireStaff,
  requireStaffPermission('students.delete'),
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const uid = SafeIdSchema.safeParse(req.params.uid);
    if (!uid.success) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const sb = getSupabaseAdmin();
    try {
      const existing = await sb.from('users').select('role, email, username').eq('uid', uid.data).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data || existing.data.role !== 'student') {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      await Promise.all([
        sb.from('books').delete().eq('user_id', uid.data),
        sb.from('availability').delete().eq('user_id', uid.data),
        sb.from('examinations').delete().eq('user_id', uid.data),
        sb.from('timetables').delete().eq('user_id', uid.data),
        sb.from('study_sessions').delete().eq('user_id', uid.data),
        sb.from('quizzes').delete().eq('user_id', uid.data),
        sb.from('notes').delete().eq('user_id', uid.data),
        sb.from('exam_papers').delete().eq('user_id', uid.data),
        sb.from('revision_tasks').delete().eq('user_id', uid.data),
        sb.from('assistant_messages').delete().eq('user_id', uid.data),
        sb.from('activity_logs').delete().eq('user_id', uid.data),
      ]);

      try {
        await sb.from('flashcards').delete().eq('user_id', uid.data);
      } catch {
        // Optional table
      }

      const { error } = await sb.from('users').delete().eq('uid', uid.data);
      if (error) throw error;

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: req.staffActor!.role,
        action: 'student_deleted',
        targetType: 'student',
        targetId: uid.data,
        details: { email: existing.data.email, username: existing.data.username },
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('delete student error:', err);
      res.status(500).json({ error: 'Failed to delete student account.' });
    }
  }
);

// Audited inspection of private student textbook content
adminRbacRouter.post(
  '/admin/books/:bookId/inspect-content',
  requireStaff,
  requireStaffPermission('books.inspect_content'),
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const bookId = SafeIdSchema.safeParse(req.params.bookId);
    const reason = clampStr(req.body?.reason, 300) || 'Administrative content quality review';
    if (!bookId.success) {
      res.status(400).json({ error: 'Invalid book ID.' });
      return;
    }

    const sb = getSupabaseAdmin();
    try {
      const [bookRes, chRes, chkRes] = await Promise.all([
        sb.from('books').select('id, title, user_id').eq('id', bookId.data).maybeSingle(),
        sb.from('book_chapters').select('*').eq('book_id', bookId.data).order('chapter_number', { ascending: true }),
        sb.from('document_chunks').select('*').eq('book_id', bookId.data).order('chunk_index', { ascending: true }),
      ]);
      if (bookRes.error) throw bookRes.error;
      if (!bookRes.data) {
        res.status(404).json({ error: 'Textbook not found.' });
        return;
      }

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: req.staffActor!.role,
        action: 'book_content_inspected',
        targetType: 'book',
        targetId: bookId.data,
        details: { title: bookRes.data.title, ownerUid: bookRes.data.user_id, reason },
      });

      res.json({
        chapters: (chRes.data || []).map((r) => ({
          id: r.id,
          chapterNumber: Number(r.chapter_number ?? 1),
          title: r.title,
          pageRange: r.page_range,
          difficulty: r.difficulty,
          estimatedMinutes: Number(r.estimated_minutes ?? 60),
          completed: Boolean(r.completed),
          topics: Array.isArray(r.topics) ? r.topics : [],
        })),
        chunks: (chkRes.data || []).map((r) => ({
          id: r.id,
          chunkIndex: Number(r.chunk_index ?? 0),
          pageStart: Number(r.page_start ?? 1),
          pageEnd: Number(r.page_end ?? 1),
          chapterTitle: r.chapter_title,
          content: r.content,
        })),
      });
    } catch (err) {
      console.error('inspect book content error:', err);
      res.status(500).json({ error: 'Unable to inspect textbook content.' });
    }
  }
);

// ==========================================
// ADMIN: NOTIFICATIONS, AI TELEMETRY & QUEUE
// ==========================================

adminRbacRouter.get('/admin/notifications', requireStaff, async (_req: StaffAuthedRequest, res: Response) => {
  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const { data, error } = await sb
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (!error) {
        res.json({ notifications: (data || []).map(mapNotificationRow) });
        return;
      }
    } catch {
      // Fallback
    }
  }
  res.json({ notifications: getMemoryNotifications() });
});

adminRbacRouter.post(
  '/admin/notifications',
  requireStaff,
  requireStaffPermission('notifications.send'),
  async (req: StaffAuthedRequest, res: Response) => {
    const schema = z.object({
      targetRole: z.enum(['all', 'student', 'admin']).default('student'),
      targetUserId: z.string().max(128).optional().default(''),
      title: z.string().trim().min(2).max(160),
      message: z.string().trim().min(2).max(1000),
      tone: z.enum(['info', 'warning', 'critical']).default('info'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid notification title and message.' });
      return;
    }

    const id = `ntf_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const nowIso = new Date().toISOString();
    const record = {
      id,
      targetRole: parsed.data.targetRole,
      targetUserId: parsed.data.targetUserId.trim(),
      title: parsed.data.title,
      message: parsed.data.message,
      tone: parsed.data.tone,
      createdBy: req.staffActor!.email,
      readBy: [] as string[],
      createdAt: nowIso,
    };
    addMemoryNotification(record);

    if (isSupabaseConfigured()) {
      try {
        const sb = getSupabaseAdmin();
        const { error } = await sb.from('notifications').insert({
          id,
          target_role: record.targetRole,
          target_user_id: record.targetUserId,
          title: record.title,
          message: record.message,
          tone: record.tone,
          created_by: record.createdBy,
          read_by: [],
          created_at: nowIso,
        });
        if (error && !isMissingSchemaError(error)) throw error;
      } catch (err) {
        console.error('create notification error:', err);
      }
    }

    await recordAdminAuditLog({
      actorUid: req.staffActor!.uid,
      actorEmail: req.staffActor!.email,
      actorRole: req.staffActor!.role,
      action: 'notification_sent',
      targetType: 'notification',
      targetId: id,
      details: { targetRole: record.targetRole, targetUserId: record.targetUserId, title: record.title },
    });

    res.status(201).json({ notification: record });
  }
);

adminRbacRouter.delete(
  '/admin/notifications/:id',
  requireStaff,
  requireStaffPermission('notifications.send'),
  async (req: StaffAuthedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    deleteMemoryNotification(id);
    if (isSupabaseConfigured()) {
      try {
        const sb = getSupabaseAdmin();
        await sb.from('notifications').delete().eq('id', id);
      } catch {
        // Non-fatal
      }
    }
    res.json({ ok: true });
  }
);

adminRbacRouter.get(
  '/admin/ai-usage',
  requireStaff,
  requireStaffPermission('ai.monitor'),
  async (_req: StaffAuthedRequest, res: Response) => {
    const memoryLogs = getMemoryAiUsageLogs();
    let dbLogs: typeof memoryLogs = [];

    if (isSupabaseConfigured()) {
      try {
        const sb = getSupabaseAdmin();
        const { data, error } = await sb
          .from('ai_usage_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300);
        if (!error && data) {
          dbLogs = data.map((r) => ({
            id: String(r.id),
            userId: String(r.user_id),
            userRole: String(r.user_role || 'student'),
            endpoint: String(r.endpoint),
            model: String(r.model || 'gemini-4-hydrogen'),
            promptTokens: Number(r.prompt_tokens ?? 0),
            completionTokens: Number(r.completion_tokens ?? 0),
            totalTokens: Number(r.total_tokens ?? 0),
            latencyMs: Number(r.latency_ms ?? 0),
            status: (r.status === 'error' || r.status === 'rate_limited' ? r.status : 'success') as
              | 'success'
              | 'error'
              | 'rate_limited',
            errorMessage: String(r.error_message ?? ''),
            createdAt: String(r.created_at ?? ''),
          }));
        }
      } catch {
        // Fallback to memory logs
      }
    }

    const seen = new Set<string>();
    const combined = [...dbLogs, ...memoryLogs]
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 300);

    res.json({ logs: combined });
  }
);

adminRbacRouter.get(
  '/admin/password-reset-requests',
  requireStaff,
  async (_req: StaffAuthedRequest, res: Response) => {
    const mem = getMemoryResetRequests();
    let dbRows: typeof mem = [];
    if (isSupabaseConfigured()) {
      try {
        const sb = getSupabaseAdmin();
        const { data, error } = await sb
          .from('password_reset_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100);
        if (!error && data) {
          dbRows = data.map((r) => ({
            id: String(r.id),
            userUid: String(r.user_uid ?? ''),
            identifier: String(r.identifier ?? ''),
            reason: String(r.reason ?? ''),
            status: (r.status === 'resolved' || r.status === 'dismissed' ? r.status : 'pending') as
              | 'pending'
              | 'resolved'
              | 'dismissed',
            resolvedBy: String(r.resolved_by ?? ''),
            createdAt: String(r.created_at ?? ''),
            resolvedAt: r.resolved_at ? String(r.resolved_at) : undefined,
          }));
        }
      } catch {
        // Fallback
      }
    }
    const seen = new Set<string>();
    const merged = [...dbRows, ...mem].filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    res.json({ requests: merged });
  }
);

adminRbacRouter.post(
  '/admin/password-reset-requests/:id/dismiss',
  requireStaff,
  requireStaffPermission('students.reset_password'),
  async (req: StaffAuthedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const nowIso = new Date().toISOString();
    if (isSupabaseConfigured()) {
      try {
        const sb = getSupabaseAdmin();
        await sb
          .from('password_reset_requests')
          .update({ status: 'dismissed', resolved_by: req.staffActor!.email, resolved_at: nowIso })
          .eq('id', id);
      } catch {
        // Non-fatal
      }
    }
    res.json({ ok: true });
  }
);

// ==========================================
// SUPER ADMIN EXCLUSIVE ROUTES
// ==========================================

adminRbacRouter.get(
  '/super-admin/admins',
  requireStaff,
  requireSuperAdmin,
  requireSupabase,
  async (_req: StaffAuthedRequest, res: Response) => {
    const sb = getSupabaseAdmin();
    try {
      const { data, error } = await sb
        .from('users')
        .select('*')
        .in('role', ['admin', 'super_admin'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      res.json({ admins: (data || []).map(mapSafeUserRow) });
    } catch (err) {
      console.error('list admins error:', err);
      res.status(500).json({ error: 'Unable to load administrators.' });
    }
  }
);

adminRbacRouter.post(
  '/super-admin/admins',
  requireStaff,
  requireSuperAdmin,
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(254),
      username: z
        .string()
        .trim()
        .min(3)
        .max(50)
        .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username characters.'),
      phone: z.string().max(32).optional().default(''),
      role: z.enum(['admin', 'super_admin']).optional().default('admin'),
      permissions: z.array(z.string()).optional().default([]),
      temporaryPassword: z.string().max(128).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid administrator payload.' });
      return;
    }

    const d = parsed.data;
    const emailLower = d.email.trim().toLowerCase();
    const usernameLower = d.username.trim().toLowerCase();
    const sb = getSupabaseAdmin();

    try {
      const [emailCheck, userCheck] = await Promise.all([
        sb.from('users').select('uid').ilike('email', emailLower).maybeSingle(),
        sb.from('users').select('uid').ilike('username', usernameLower).maybeSingle(),
      ]);
      if (emailCheck.data) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      if (userCheck.data) {
        res.status(409).json({ error: 'This username is already taken.' });
        return;
      }

      const temporaryPassword =
        d.temporaryPassword && d.temporaryPassword.trim().length >= 8
          ? d.temporaryPassword.trim()
          : generateStrongTemporaryPassword(14);
      const { salt, hashHex } = hashPassword(temporaryPassword);
      const uid = `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const nowIso = new Date().toISOString();
      const permissions = normalizePermissions(d.permissions, d.role);

      const { data: inserted, error } = await sb
        .from('users')
        .insert({
          uid,
          email: emailLower,
          username: usernameLower,
          full_name: clampStr(d.fullName, 120),
          phone: clampStr(d.phone, 32),
          onboarding_completed: true,
          role: d.role,
          account_status: 'active',
          password_hash: hashHex,
          password_salt: salt,
          must_change_password: true,
          permissions,
          created_by: req.staffActor!.uid,
          login_count: 0,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (error) throw error;

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: 'super_admin',
        action: 'admin_created',
        targetType: 'admin',
        targetId: uid,
        details: { email: emailLower, username: usernameLower, role: d.role, permissions },
      });

      res.status(201).json({
        admin: mapSafeUserRow(inserted),
        temporaryPassword,
      });
    } catch (err) {
      console.error('create admin error:', err);
      res.status(500).json({ error: 'Failed to create administrator account.' });
    }
  }
);

adminRbacRouter.patch(
  '/super-admin/admins/:uid',
  requireStaff,
  requireSuperAdmin,
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const uid = SafeIdSchema.safeParse(req.params.uid);
    const schema = z.object({
      fullName: z.string().trim().min(1).max(120).optional(),
      phone: z.string().max(32).optional(),
      role: z.enum(['admin', 'super_admin']).optional(),
      accountStatus: z.enum(['active', 'inactive', 'suspended']).optional(),
      permissions: z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!uid.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid admin update payload.' });
      return;
    }

    const sb = getSupabaseAdmin();
    try {
      const existing = await sb.from('users').select('*').eq('uid', uid.data).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data || !['admin', 'super_admin'].includes(existing.data.role)) {
        res.status(404).json({ error: 'Administrator not found.' });
        return;
      }

      if (String(existing.data.email || '').toLowerCase() === SUPER_ADMIN_EMAIL) {
        if (parsed.data.role === 'admin' || (parsed.data.accountStatus && parsed.data.accountStatus !== 'active')) {
          res.status(403).json({ error: 'Primary Super Admin account cannot be demoted or suspended.' });
          return;
        }
      }

      const d = parsed.data;
      const nextRole = d.role || (existing.data.role as UserRole);
      const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (d.fullName !== undefined) upd.full_name = clampStr(d.fullName, 120);
      if (d.phone !== undefined) upd.phone = clampStr(d.phone, 32);
      if (d.role !== undefined) upd.role = d.role;
      if (d.accountStatus !== undefined) upd.account_status = d.accountStatus;
      if (d.permissions !== undefined) upd.permissions = normalizePermissions(d.permissions, nextRole);

      const { data: updated, error } = await sb
        .from('users')
        .update(upd)
        .eq('uid', uid.data)
        .select('*')
        .single();
      if (error) throw error;

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: 'super_admin',
        action: 'admin_updated',
        targetType: 'admin',
        targetId: uid.data,
        details: upd,
      });

      res.json({ admin: mapSafeUserRow(updated) });
    } catch (err) {
      console.error('update admin error:', err);
      res.status(500).json({ error: 'Failed to update administrator.' });
    }
  }
);

adminRbacRouter.post(
  '/super-admin/admins/:uid/reset-password',
  requireStaff,
  requireSuperAdmin,
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const uid = SafeIdSchema.safeParse(req.params.uid);
    if (!uid.success) {
      res.status(400).json({ error: 'Invalid administrator ID.' });
      return;
    }

    const sb = getSupabaseAdmin();
    try {
      const existing = await sb.from('users').select('*').eq('uid', uid.data).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data || !['admin', 'super_admin'].includes(existing.data.role)) {
        res.status(404).json({ error: 'Administrator not found.' });
        return;
      }

      const temporaryPassword = generateStrongTemporaryPassword(14);
      const { salt, hashHex } = hashPassword(temporaryPassword);

      const { data: updated, error } = await sb
        .from('users')
        .update({
          password_hash: hashHex,
          password_salt: salt,
          must_change_password: true,
          updated_at: new Date().toISOString(),
        })
        .eq('uid', uid.data)
        .select('*')
        .single();
      if (error) throw error;

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: 'super_admin',
        action: 'admin_password_reset',
        targetType: 'admin',
        targetId: uid.data,
      });

      res.json({ admin: mapSafeUserRow(updated), temporaryPassword });
    } catch (err) {
      console.error('reset admin password error:', err);
      res.status(500).json({ error: 'Failed to reset administrator password.' });
    }
  }
);

adminRbacRouter.delete(
  '/super-admin/admins/:uid',
  requireStaff,
  requireSuperAdmin,
  requireSupabase,
  async (req: StaffAuthedRequest, res: Response) => {
    const uid = SafeIdSchema.safeParse(req.params.uid);
    if (!uid.success) {
      res.status(400).json({ error: 'Invalid administrator ID.' });
      return;
    }
    if (uid.data === req.staffActor!.uid) {
      res.status(400).json({ error: 'You cannot delete your own active session account.' });
      return;
    }

    const sb = getSupabaseAdmin();
    try {
      const existing = await sb.from('users').select('email, role').eq('uid', uid.data).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data || !['admin', 'super_admin'].includes(existing.data.role)) {
        res.status(404).json({ error: 'Administrator not found.' });
        return;
      }
      if (String(existing.data.email || '').toLowerCase() === SUPER_ADMIN_EMAIL) {
        res.status(403).json({ error: 'Primary Super Admin cannot be deleted.' });
        return;
      }

      const { error } = await sb.from('users').delete().eq('uid', uid.data);
      if (error) throw error;

      await recordAdminAuditLog({
        actorUid: req.staffActor!.uid,
        actorEmail: req.staffActor!.email,
        actorRole: 'super_admin',
        action: 'admin_deleted',
        targetType: 'admin',
        targetId: uid.data,
        details: { email: existing.data.email },
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('delete admin error:', err);
      res.status(500).json({ error: 'Failed to delete administrator.' });
    }
  }
);

adminRbacRouter.get(
  '/super-admin/audit-logs',
  requireStaff,
  requireSuperAdmin,
  async (_req: StaffAuthedRequest, res: Response) => {
    const mem = getMemoryAdminAuditLogs();
    let dbLogs: typeof mem = [];

    if (isSupabaseConfigured()) {
      try {
        const sb = getSupabaseAdmin();
        const { data, error } = await sb
          .from('admin_activity_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300);
        if (!error && data) {
          dbLogs = data.map((r) => ({
            id: String(r.id),
            actorUid: String(r.actor_uid ?? ''),
            actorEmail: String(r.actor_email ?? ''),
            actorRole: String(r.actor_role ?? 'admin'),
            action: String(r.action ?? ''),
            targetType: String(r.target_type ?? ''),
            targetId: String(r.target_id ?? ''),
            details: (r.details as Record<string, unknown>) || {},
            createdAt: String(r.created_at ?? ''),
          }));
        }
      } catch {
        // Fallback
      }
    }

    const seen = new Set<string>();
    const merged = [...dbLogs, ...mem]
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 300);

    res.json({ logs: merged });
  }
);

adminRbacRouter.get(
  '/super-admin/system-status',
  requireStaff,
  requireSuperAdmin,
  async (_req: StaffAuthedRequest, res: Response) => {
    const tablesToCheck = [
      'users',
      'books',
      'book_chapters',
      'document_chunks',
      'availability',
      'examinations',
      'timetables',
      'study_sessions',
      'quizzes',
      'notes',
      'exam_papers',
      'revision_tasks',
      'flashcards',
      'assistant_messages',
      'activity_logs',
      'notifications',
      'admin_activity_logs',
      'ai_usage_logs',
      'password_reset_requests',
      'platform_settings',
    ];

    if (!isSupabaseConfigured()) {
      res.json({ supabaseConfigured: false, tables: {} });
      return;
    }

    const sb = getSupabaseAdmin();
    const results: Record<string, boolean> = {};
    await Promise.all(
      tablesToCheck.map(async (table) => {
        const { error } = await sb.from(table).select('*', { head: true, count: 'exact' });
        results[table] = !error;
      })
    );

    // Check upgraded users.username column specifically
    const colRes = await sb.from('users').select('username, student_id, password_hash').limit(1);
    const upgradedUsersColumns = !colRes.error;

    res.json({
      supabaseConfigured: true,
      upgradedUsersColumns,
      tables: results,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  }
);
