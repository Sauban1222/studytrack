import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from './firebaseAdmin.ts';
import { verifyAdminSessionRequest } from './adminAuthRoutes.ts';
import {
  ALL_ADMIN_PERMISSIONS,
  SUPER_ADMIN_EMAIL,
  mapSafeUserRow,
  normalizePermissions,
  recordAdminAuditLog,
  type AdminPermission,
  type UserRole,
} from './authService.ts';
import { adminRbacRouter } from './adminRbacRoutes.ts';
import {
  getMemoryNotifications,
  mapFlashcardRow,
  mapNotificationRow,
  studentExtrasRouter,
} from './studentExtrasRoutes.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';
import { getPlatformSettings, savePlatformSettings } from './platformSettings.ts';

const ADMIN_ACCOUNT_EMAIL = SUPER_ADMIN_EMAIL;

function makeId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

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

function toTs(iso: unknown): { seconds: number } | undefined {
  if (!iso || typeof iso !== 'string') return undefined;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return undefined;
  return { seconds: Math.floor(ms / 1000) };
}

function requireSupabase(_req: Request, res: Response, next: NextFunction): void {
  if (!isSupabaseConfigured()) {
    res.status(503).json({ error: 'Supabase database is not configured yet.' });
    return;
  }
  next();
}

interface AdminAuthedRequest extends Request {
  adminActorId?: string;
  adminActorEmail?: string;
  adminActorRole?: UserRole;
  adminPermissions?: AdminPermission[];
}

async function requireAdminAccess(
  req: AdminAuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const result = await verifyAdminSessionRequest(req);
  if (!result.ok) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const role: UserRole = result.actorRole === 'admin' ? 'admin' : 'super_admin';
  req.adminActorId = result.actorId;
  req.adminActorEmail = result.actorEmail || ADMIN_ACCOUNT_EMAIL;
  req.adminActorRole = role;
  req.adminPermissions =
    role === 'super_admin'
      ? [...ALL_ADMIN_PERMISSIONS]
      : normalizePermissions(result.permissions, 'admin');
  next();
}

async function logActivityRow(
  userId: string,
  activityType: string,
  title: string,
  subject = '',
  minutesSpent = 0
): Promise<void> {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from('activity_logs').insert({
    id: makeId('act'),
    user_id: userId,
    activity_type: activityType,
    title: clampStr(title, 250) || 'Study activity',
    subject: clampStr(subject, 100),
    minutes_spent: Math.min(600, Math.max(0, Math.round(minutesSpent))),
  });
  if (error) {
    console.error('Supabase logActivityRow error:', error.message);
  }
}

// --- Row Mappers (PostgreSQL snake_case -> Frontend camelCase) ---
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapUserRow(r: any) {
  return mapSafeUserRow(r);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapManagedAccountRow(r: any) {
  return {
    id: r.id,
    fullName: r.full_name,
    email: r.email,
    studentCode: r.student_code,
    accessKey: r.access_key,
    role: r.role,
    educationLevel: r.education_level,
    gradeOrClass: r.grade_or_class,
    subjects: Array.isArray(r.subjects) ? r.subjects : [],
    status: r.status,
    notes: r.notes,
    lastSeenAt: r.last_seen_at,
    createdBy: r.created_by,
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapBookRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    uploaderName: r.uploader_name,
    uploaderEmail: r.uploader_email,
    title: r.title,
    subject: r.subject,
    author: r.author,
    educationLevel: r.education_level,
    totalPages: Number(r.total_pages ?? 1),
    fileName: r.file_name,
    fileSizeBytes: Number(r.file_size_bytes ?? 1),
    processingStatus: r.processing_status,
    requiresReview: Boolean(r.requires_review),
    summary: r.summary,
    chapterCount: Number(r.chapter_count ?? 0),
    completedChaptersCount: Number(r.completed_chapters_count ?? 0),
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapChapterRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    bookId: r.book_id,
    chapterNumber: Number(r.chapter_number ?? 1),
    title: r.title,
    pageRange: r.page_range,
    difficulty: r.difficulty,
    estimatedMinutes: Number(r.estimated_minutes ?? 60),
    completed: Boolean(r.completed),
    confidenceLevel: Number(r.confidence_level ?? 3),
    topics: Array.isArray(r.topics) ? r.topics : [],
    definitions: Array.isArray(r.definitions) ? r.definitions : [],
    formulas: Array.isArray(r.formulas) ? r.formulas : [],
    keyConcepts: Array.isArray(r.key_concepts) ? r.key_concepts : [],
    examples: Array.isArray(r.examples) ? r.examples : [],
    diagramRefs: Array.isArray(r.diagram_refs) ? r.diagram_refs : [],
    potentialQuestions: Array.isArray(r.potential_questions) ? r.potential_questions : [],
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapChunkRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    bookId: r.book_id,
    chunkIndex: Number(r.chunk_index ?? 0),
    pageStart: Number(r.page_start ?? 1),
    pageEnd: Number(r.page_end ?? 1),
    chapterTitle: r.chapter_title,
    content: r.content,
    createdAt: toTs(r.created_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAvailabilityRow(r: any) {
  return {
    userId: r.user_id,
    weeklySlots: r.weekly_slots || {},
    schoolHoursStart: r.school_hours_start,
    schoolHoursEnd: r.school_hours_end,
    sleepStart: r.sleep_start,
    sleepEnd: r.sleep_end,
    preferredStudyDurationMin: Number(r.preferred_study_duration_min ?? 60),
    breakDurationMin: Number(r.break_duration_min ?? 15),
    maxDailyStudyHours: Number(r.max_daily_study_hours ?? 4),
    preferredStudyTime: r.preferred_study_time,
    weeklyHolidays: Array.isArray(r.weekly_holidays) ? r.weekly_holidays : [],
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapExaminationRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    title: r.title,
    subject: r.subject,
    examDate: r.exam_date,
    bookId: r.book_id,
    bookTitle: r.book_title,
    includedChapterIds: Array.isArray(r.included_chapter_ids) ? r.included_chapter_ids : [],
    includedChapterTitles: Array.isArray(r.included_chapter_titles) ? r.included_chapter_titles : [],
    priority: r.priority,
    notes: r.notes,
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapTimetableRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    title: r.title,
    weekStartDate: r.week_start_date,
    feasible: Boolean(r.feasible),
    conflictExplanation: r.conflict_explanation,
    recommendations: Array.isArray(r.recommendations) ? r.recommendations : [],
    totalPlannedMinutes: Number(r.total_planned_minutes ?? 0),
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapSessionRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    timetableId: r.timetable_id,
    dayOfWeek: r.day_of_week,
    date: r.date,
    startTime: r.start_time,
    endTime: r.end_time,
    durationMinutes: Number(r.duration_minutes ?? 30),
    sessionType: r.session_type,
    subject: r.subject,
    bookId: r.book_id,
    bookTitle: r.book_title,
    chapterId: r.chapter_id,
    chapterTitle: r.chapter_title,
    topic: r.topic,
    priority: r.priority,
    status: r.status,
    notes: r.notes,
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapQuizRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    subject: r.subject,
    bookId: r.book_id,
    bookTitle: r.book_title,
    chapterId: r.chapter_id,
    chapterTitle: r.chapter_title,
    topic: r.topic,
    difficulty: r.difficulty,
    questionCount: Number(r.question_count ?? 5),
    timedMinutes: Number(r.timed_minutes ?? 15),
    questions: Array.isArray(r.questions) ? r.questions : [],
    answers: Array.isArray(r.answers) ? r.answers : [],
    score: Number(r.score ?? 0),
    totalQuestions: Number(r.total_questions ?? 5),
    percentage: Number(r.percentage ?? 0),
    weakTopics: Array.isArray(r.weak_topics) ? r.weak_topics : [],
    recommendations: Array.isArray(r.recommendations) ? r.recommendations : [],
    status: r.status,
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapNoteRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    noteType: r.note_type,
    subject: r.subject,
    bookId: r.book_id,
    bookTitle: r.book_title,
    chapterId: r.chapter_id,
    chapterTitle: r.chapter_title,
    title: r.title,
    learningLevel: r.learning_level,
    language: r.language,
    examFocused: Boolean(r.exam_focused),
    contentMarkdown: r.content_markdown,
    definitions: Array.isArray(r.definitions) ? r.definitions : [],
    formulas: Array.isArray(r.formulas) ? r.formulas : [],
    importantQuestions: Array.isArray(r.important_questions) ? r.important_questions : [],
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapExamPaperRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    authorName: r.author_name,
    title: r.title,
    institution: r.institution,
    subject: r.subject,
    bookId: r.book_id,
    bookTitle: r.book_title,
    chapterTitles: Array.isArray(r.chapter_titles) ? r.chapter_titles : [],
    customPrompt: r.custom_prompt,
    difficulty: r.difficulty,
    durationMinutes: Number(r.duration_minutes ?? 90),
    totalMarks: Number(r.total_marks ?? 100),
    instructions: r.instructions,
    mcqs: Array.isArray(r.mcqs) ? r.mcqs : [],
    shortQuestions: Array.isArray(r.short_questions) ? r.short_questions : [],
    longQuestions: Array.isArray(r.long_questions) ? r.long_questions : [],
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRevisionRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    bookId: r.book_id,
    bookTitle: r.book_title,
    chapterId: r.chapter_id,
    chapterTitle: r.chapter_title,
    subject: r.subject,
    stage: Number(r.stage ?? 1),
    intervalDays: Number(r.interval_days ?? 1),
    dueDate: r.due_date,
    difficulty: r.difficulty,
    lastQuizScore: Number(r.last_quiz_score ?? 0),
    confidence: Number(r.confidence ?? 3),
    status: r.status,
    createdAt: toTs(r.created_at),
    updatedAt: toTs(r.updated_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAssistantMessageRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    bookId: r.book_id,
    bookTitle: r.book_title,
    role: r.role,
    content: r.content,
    citations: Array.isArray(r.citations) ? r.citations : [],
    generalKnowledgeNote: r.general_knowledge_note,
    createdAt: toTs(r.created_at),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapActivityLogRow(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    activityType: r.activity_type,
    title: r.title,
    subject: r.subject,
    minutesSpent: Number(r.minutes_spent ?? 0),
    createdAt: toTs(r.created_at),
  };
}

// --- Zod Validation Schemas ---
const SafeIdSchema = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);

const ProfileSchema = z.object({
  fullName: z.string().max(120).optional(),
  phone: z.string().max(32).optional(),
  educationLevel: z.string().max(60).optional(),
  gradeOrClass: z.string().max(60).optional(),
  subjects: z.array(z.string()).max(20).optional(),
  preferredLanguage: z.string().max(40).optional(),
  dailyStudyTargetHours: z.number().min(0.5).max(16).optional(),
  learningPreferences: z.string().max(500).optional(),
  additionalInfo: z.string().max(1000).optional(),
  onboardingCompleted: z.boolean().optional(),
  isNew: z.boolean().optional(),
});

const ManagedAccountSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  studentCode: z.string().max(40).optional(),
  accessKey: z.string().max(64).optional(),
  role: z.enum(['student', 'instructor', 'admin']).default('student'),
  educationLevel: z.string().max(60).optional(),
  gradeOrClass: z.string().max(60).optional(),
  subjects: z.array(z.string()).max(20).optional(),
  status: z.enum(['active', 'pending', 'suspended']).default('active'),
  notes: z.string().max(500).optional(),
  lastSeenAt: z.string().max(40).optional(),
});

const CreateBookSchema = z.object({
  bookId: SafeIdSchema,
  uploaderName: z.string().max(120).optional(),
  uploaderEmail: z.string().max(254).optional(),
  title: z.string().max(200),
  subject: z.string().max(100),
  author: z.string().max(120).optional(),
  educationLevel: z.string().max(60).optional(),
  totalPages: z.number().min(1).max(10000),
  fileName: z.string().max(200),
  fileSizeBytes: z.number().min(1).max(104857600),
  requiresReview: z.boolean(),
  summary: z.string().max(4000).optional(),
  chapters: z.array(z.object({
    chapterNumber: z.number().optional(),
    title: z.string().max(200),
    pageRange: z.string().max(40).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    estimatedMinutes: z.number().optional(),
    topics: z.array(z.string()).optional(),
    definitions: z.array(z.string()).optional(),
    formulas: z.array(z.string()).optional(),
    keyConcepts: z.array(z.string()).optional(),
    examples: z.array(z.string()).optional(),
    diagramRefs: z.array(z.string()).optional(),
    potentialQuestions: z.array(z.string()).optional(),
  })).max(80),
  chunks: z.array(z.object({
    chunkIndex: z.number(),
    pageStart: z.number(),
    pageEnd: z.number(),
    chapterTitle: z.string().max(200).optional(),
    content: z.string().max(32000),
  })).max(40),
});

export const dbRouter = Router();
dbRouter.use('/student', studentExtrasRouter);
dbRouter.use('/', adminRbacRouter);

dbRouter.get('/status', async (_req: Request, res: Response) => {
  if (!isSupabaseConfigured()) {
    res.json({
      provider: 'firestore',
      connected: false,
      tablesReady: false,
    });
    return;
  }

  try {
    const sb = getSupabaseAdmin();
    const { error } = await sb.from('users').select('uid', { head: true, count: 'exact' });
    if (!error) {
      res.json({
        provider: 'supabase',
        connected: true,
        tablesReady: true,
      });
      return;
    }

    const code = error.code || '';
    const msg = (error.message || '').toLowerCase();
    const missingTable =
      code === '42P01' ||
      code === 'PGRST205' ||
      msg.includes('could not find the table') ||
      msg.includes('does not exist');

    if (missingTable) {
      res.json({
        provider: 'supabase',
        connected: true,
        tablesReady: false,
      });
      return;
    }

    console.error('Supabase status check error:', error.code, error.message);
    res.json({
      provider: 'supabase',
      connected: false,
      tablesReady: false,
    });
  } catch (err) {
    console.error('Supabase status check exception:', err);
    res.json({
      provider: 'supabase',
      connected: false,
      tablesReady: false,
    });
  }
});

dbRouter.get('/public/settings', async (_req: Request, res: Response) => {
  const result = await getPlatformSettings();
  res.json(result);
});

// ========================
// STUDENT DATABASE ROUTES
// ========================
dbRouter.get('/student/bundle', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const sb = getSupabaseAdmin();
  try {
    const [
      userRes,
      booksRes,
      availRes,
      examsRes,
      ttRes,
      sessRes,
      quizRes,
      notesRes,
      papersRes,
      revRes,
      msgRes,
      logsRes,
    ] = await Promise.all([
      sb.from('users').select('*').eq('uid', uid).maybeSingle(),
      sb.from('books').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      sb.from('availability').select('*').eq('user_id', uid).maybeSingle(),
      sb.from('examinations').select('*').eq('user_id', uid).order('exam_date', { ascending: true }),
      sb.from('timetables').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      sb.from('study_sessions').select('*').eq('user_id', uid),
      sb.from('quizzes').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      sb.from('notes').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      sb.from('exam_papers').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      sb.from('revision_tasks').select('*').eq('user_id', uid).order('due_date', { ascending: true }),
      sb.from('assistant_messages').select('*').eq('user_id', uid).order('created_at', { ascending: true }),
      sb.from('activity_logs').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
    ]);

    const firstError =
      userRes.error || booksRes.error || availRes.error || examsRes.error ||
      ttRes.error || sessRes.error || quizRes.error || notesRes.error ||
      papersRes.error || revRes.error || msgRes.error || logsRes.error;
    if (firstError) {
      throw firstError;
    }

    const sessions = (sessRes.data || [])
      .map(mapSessionRow)
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

    // Load optional notifications & flashcards non-fatally if schema hasn't migrated yet
    let notifications = getMemoryNotifications();
    let flashcards: ReturnType<typeof mapFlashcardRow>[] = [];
    try {
      const [notifRes, fcRes] = await Promise.all([
        sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60),
        sb.from('flashcards').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      ]);
      if (!notifRes.error && notifRes.data) {
        const userRole = userRes.data?.role || req.user!.role;
        notifications = notifRes.data
          .map(mapNotificationRow)
          .filter(
            (n) =>
              n.targetRole === 'all' ||
              (n.targetUserId && n.targetUserId === uid) ||
              (!n.targetUserId && (n.targetRole === userRole || (userRole !== 'student' && n.targetRole === 'admin')))
          );
      }
      if (!fcRes.error && fcRes.data) {
        flashcards = fcRes.data.map(mapFlashcardRow);
      }
    } catch {
      // Optional upgraded tables
    }

    res.json({
      profile: userRes.data ? mapUserRow(userRes.data) : null,
      books: (booksRes.data || []).map(mapBookRow),
      availability: availRes.data ? mapAvailabilityRow(availRes.data) : null,
      examinations: (examsRes.data || []).map(mapExaminationRow),
      timetables: (ttRes.data || []).map(mapTimetableRow),
      studySessions: sessions,
      quizzes: (quizRes.data || []).map(mapQuizRow),
      notes: (notesRes.data || []).map(mapNoteRow),
      examPapers: (papersRes.data || []).map(mapExamPaperRow),
      revisionTasks: (revRes.data || []).map(mapRevisionRow),
      flashcards,
      notifications,
      assistantMessages: (msgRes.data || []).map(mapAssistantMessageRow),
      activityLogs: (logsRes.data || []).map(mapActivityLogRow),
    });
  } catch (err) {
    console.error('Supabase student bundle failed:', err);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

dbRouter.post('/student/profile', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const parsed = ProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile payload.' });
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user!.email || '').trim().toLowerCase();
  const isBootstrappedAdmin = email === ADMIN_ACCOUNT_EMAIL;
  const d = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const existingRes = await sb.from('users').select('*').eq('uid', uid).maybeSingle();
    if (existingRes.error) throw existingRes.error;
    const nowIso = new Date().toISOString();

    if (!existingRes.data) {
      if (!isBootstrappedAdmin) {
        res.status(403).json({
          error: 'Public student registration is disabled. Accounts must be created by an administrator.',
        });
        return;
      }
      const { data, error } = await sb
        .from('users')
        .insert({
          uid,
          email: clampStr(email, 254),
          username: 'superadmin',
          full_name: clampStr(d.fullName, 120) || 'Super Administrator',
          education_level: clampStr(d.educationLevel, 60),
          grade_or_class: clampStr(d.gradeOrClass, 60),
          subjects: clampStrList(d.subjects, 20, 80),
          preferred_language: clampStr(d.preferredLanguage, 40) || 'English',
          daily_study_target_hours: Math.min(16, Math.max(0.5, Number(d.dailyStudyTargetHours) || 2)),
          learning_preferences: clampStr(d.learningPreferences, 500),
          onboarding_completed: true,
          role: 'super_admin',
          account_status: 'active',
          must_change_password: false,
          login_count: 1,
          last_login_at: nowIso,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (error) throw error;
      res.json({ profile: mapUserRow(data) });
    } else {
      const updFields: Record<string, unknown> = {
        full_name: clampStr(d.fullName, 120) || existingRes.data.full_name,
        education_level: clampStr(d.educationLevel, 60),
        grade_or_class: clampStr(d.gradeOrClass, 60),
        subjects: clampStrList(d.subjects, 20, 80),
        preferred_language: clampStr(d.preferredLanguage, 40) || 'English',
        daily_study_target_hours: Math.min(16, Math.max(0.5, Number(d.dailyStudyTargetHours) || 2)),
        learning_preferences: clampStr(d.learningPreferences, 500),
        onboarding_completed: Boolean(d.onboardingCompleted ?? existingRes.data.onboarding_completed),
        updated_at: nowIso,
      };
      if (d.phone !== undefined) updFields.phone = clampStr(d.phone, 32);
      if (d.additionalInfo !== undefined) updFields.additional_info = clampStr(d.additionalInfo, 1000);

      const { data, error } = await sb
        .from('users')
        .update(updFields)
        .eq('uid', uid)
        .select('*')
        .single();
      if (error) throw error;
      res.json({ profile: mapUserRow(data) });
    }
  } catch (err) {
    console.error('Supabase saveUserProfile failed:', err);
    res.status(500).json({ error: 'Unable to save profile.' });
  }
});

dbRouter.post('/student/login', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = (req.user!.email || '').trim().toLowerCase();
  const isBootstrappedAdmin = email === ADMIN_ACCOUNT_EMAIL;
  const sb = getSupabaseAdmin();
  try {
    const existingRes = await sb.from('users').select('*').eq('uid', uid).maybeSingle();
    if (existingRes.error) throw existingRes.error;
    if (!existingRes.data) {
      res.json({ ok: true });
      return;
    }
    const nextCount = Math.min(100000, Math.max(1, Number(existingRes.data.login_count ?? 0) + 1));
    const nowIso = new Date().toISOString();
    const { error } = await sb
      .from('users')
      .update({
        role: existingRes.data.role || (isBootstrappedAdmin ? 'admin' : 'student'),
        account_status: existingRes.data.account_status || 'active',
        login_count: nextCount,
        last_login_at: nowIso,
        updated_at: nowIso,
      })
      .eq('uid', uid);
    if (error) throw error;
    await logActivityRow(uid, 'login', `Signed in (${clampStr(email, 120)})`, 'Account', 0);
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase recordUserLogin failed:', err);
    res.status(500).json({ error: 'Failed to update login record.' });
  }
});

dbRouter.post('/student/activity', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    activityType: z.enum([
      'book_uploaded', 'session_completed', 'quiz_completed',
      'note_generated', 'revision_completed', 'exam_added',
      'timetable_generated', 'paper_generated', 'login',
    ]),
    title: z.string().min(1).max(250),
    subject: z.string().max(100).optional(),
    minutesSpent: z.number().min(0).max(600).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid activity payload.' });
    return;
  }
  await logActivityRow(
    req.user!.uid,
    parsed.data.activityType,
    parsed.data.title,
    parsed.data.subject || '',
    parsed.data.minutesSpent ?? 0
  );
  res.json({ ok: true });
});

dbRouter.get('/student/books/:bookId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const isAdminUser = (req.user?.email || '').toLowerCase() === ADMIN_ACCOUNT_EMAIL;
    let query = sb.from('books').select('*').eq('id', parsedId.data);
    if (!isAdminUser) {
      query = query.eq('user_id', req.user!.uid);
    }
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    res.json({ book: data ? mapBookRow(data) : null });
  } catch (err) {
    console.error('Supabase fetchBookById failed:', err);
    res.status(500).json({ error: 'Failed to load textbook.' });
  }
});

dbRouter.post('/student/books', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const parsed = CreateBookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid textbook payload.' });
    return;
  }
  const uid = req.user!.uid;
  const p = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error: bookErr } = await sb.from('books').insert({
      id: p.bookId,
      user_id: uid,
      uploader_name: clampStr(p.uploaderName, 120) || 'Student',
      uploader_email: clampStr(p.uploaderEmail || req.user!.email, 254),
      title: clampStr(p.title, 200) || 'Untitled Textbook',
      subject: clampStr(p.subject, 100) || 'General Studies',
      author: clampStr(p.author, 120),
      education_level: clampStr(p.educationLevel, 60),
      total_pages: Math.min(10000, Math.max(1, Math.round(p.totalPages))),
      file_name: clampStr(p.fileName, 200) || 'document.pdf',
      file_size_bytes: Math.min(104857600, Math.max(1, Math.round(p.fileSizeBytes))),
      processing_status: p.requiresReview ? 'needs_review' : 'ready',
      requires_review: p.requiresReview,
      summary: clampStr(p.summary, 4000),
      chapter_count: p.chapters.length,
      completed_chapters_count: 0,
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (bookErr) throw bookErr;

    if (p.chapters.length > 0) {
      const chapterRows = p.chapters.slice(0, 80).map((ch, idx) => ({
        id: makeId('ch'),
        user_id: uid,
        book_id: p.bookId,
        chapter_number: Math.max(1, Math.min(500, ch.chapterNumber || idx + 1)),
        title: clampStr(ch.title, 200) || `Chapter ${idx + 1}`,
        page_range: clampStr(ch.pageRange, 40),
        difficulty: ch.difficulty && ['easy', 'medium', 'hard'].includes(ch.difficulty) ? ch.difficulty : 'medium',
        estimated_minutes: Math.min(1200, Math.max(15, Math.round(ch.estimatedMinutes || 60))),
        completed: false,
        confidence_level: 3,
        topics: clampStrList(ch.topics, 40, 200),
        definitions: clampStrList(ch.definitions, 40, 400),
        formulas: clampStrList(ch.formulas, 40, 300),
        key_concepts: clampStrList(ch.keyConcepts, 40, 300),
        examples: clampStrList(ch.examples, 30, 400),
        diagram_refs: clampStrList(ch.diagramRefs, 30, 200),
        potential_questions: clampStrList(ch.potentialQuestions, 30, 350),
        created_at: nowIso,
        updated_at: nowIso,
      }));
      const { error: chErr } = await sb.from('book_chapters').insert(chapterRows);
      if (chErr) throw chErr;
    }

    if (p.chunks.length > 0) {
      const chunkRows = p.chunks.slice(0, 40).map((chunk) => ({
        id: makeId('chk'),
        user_id: uid,
        book_id: p.bookId,
        chunk_index: chunk.chunkIndex,
        page_start: Math.max(1, chunk.pageStart),
        page_end: Math.max(1, chunk.pageEnd),
        chapter_title: clampStr(chunk.chapterTitle, 200),
        content: clampStr(chunk.content, 32000) || 'No text extracted.',
        created_at: nowIso,
      }));
      const { error: chkErr } = await sb.from('document_chunks').insert(chunkRows);
      if (chkErr) throw chkErr;
    }

    await logActivityRow(uid, 'book_uploaded', `Uploaded ${clampStr(p.title, 180)}`, p.subject, 0);
    res.status(201).json({ ok: true, id: p.bookId });
  } catch (err) {
    console.error('Supabase createBookWithExtraction failed:', err);
    res.status(500).json({ error: 'Failed to save textbook.' });
  }
});

dbRouter.patch('/student/books/:bookId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  const schema = z.object({
    title: z.string().max(200),
    subject: z.string().max(100),
    author: z.string().max(120),
    educationLevel: z.string().max(60),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsedId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid book update payload.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('books')
      .update({
        title: clampStr(parsed.data.title, 200),
        subject: clampStr(parsed.data.subject, 100),
        author: clampStr(parsed.data.author, 120),
        education_level: clampStr(parsed.data.educationLevel, 60),
        updated_at: new Date().toISOString(),
      })
      .eq('id', parsedId.data)
      .eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase updateBookMetadata failed:', err);
    res.status(500).json({ error: 'Failed to update textbook.' });
  }
});

dbRouter.delete('/student/books/:bookId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('books')
      .delete()
      .eq('id', parsedId.data)
      .eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase deleteBook failed:', err);
    res.status(500).json({ error: 'Failed to delete textbook.' });
  }
});

dbRouter.get('/student/books/:bookId/chapters', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const isAdminUser = (req.user?.email || '').toLowerCase() === ADMIN_ACCOUNT_EMAIL;
    let query = sb
      .from('book_chapters')
      .select('*')
      .eq('book_id', parsedId.data)
      .order('chapter_number', { ascending: true });
    if (!isAdminUser) {
      query = query.eq('user_id', req.user!.uid);
    }
    const { data, error } = await query;
    if (error) throw error;
    res.json({ chapters: (data || []).map(mapChapterRow) });
  } catch (err) {
    console.error('Supabase fetchBookChapters failed:', err);
    res.status(500).json({ error: 'Failed to fetch chapters.' });
  }
});

dbRouter.get('/student/books/:bookId/chunks', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { data, error } = await sb
      .from('document_chunks')
      .select('*')
      .eq('book_id', parsedId.data)
      .eq('user_id', req.user!.uid)
      .order('chunk_index', { ascending: true });
    if (error) throw error;
    res.json({ chunks: (data || []).map(mapChunkRow) });
  } catch (err) {
    console.error('Supabase fetchBookChunks failed:', err);
    res.status(500).json({ error: 'Failed to fetch textbook excerpts.' });
  }
});

dbRouter.patch('/student/books/:bookId/chapters/:chapterId/completion', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const bookId = SafeIdSchema.safeParse(req.params.bookId);
  const chapterId = SafeIdSchema.safeParse(req.params.chapterId);
  const schema = z.object({
    completed: z.boolean(),
    confidenceLevel: z.number().min(1).max(5),
    allChaptersCount: z.number().min(0).max(500),
    newCompletedCount: z.number().min(0).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!bookId.success || !chapterId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid chapter completion payload.' });
    return;
  }
  const uid = req.user!.uid;
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error: chErr } = await sb
      .from('book_chapters')
      .update({
        completed: parsed.data.completed,
        confidence_level: Math.round(parsed.data.confidenceLevel),
        updated_at: nowIso,
      })
      .eq('id', chapterId.data)
      .eq('book_id', bookId.data)
      .eq('user_id', uid);
    if (chErr) throw chErr;

    const { error: bkErr } = await sb
      .from('books')
      .update({
        processing_status: 'ready',
        requires_review: false,
        chapter_count: parsed.data.allChaptersCount,
        completed_chapters_count: Math.max(0, parsed.data.newCompletedCount),
        updated_at: nowIso,
      })
      .eq('id', bookId.data)
      .eq('user_id', uid);
    if (bkErr) throw bkErr;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase toggleChapterCompletion failed:', err);
    res.status(500).json({ error: 'Failed to update chapter status.' });
  }
});

dbRouter.patch('/student/books/:bookId/chapters/:chapterId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const bookId = SafeIdSchema.safeParse(req.params.bookId);
  const chapterId = SafeIdSchema.safeParse(req.params.chapterId);
  const schema = z.object({
    chapterNumber: z.number().min(1).max(500),
    title: z.string().max(200),
    pageRange: z.string().max(40),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    estimatedMinutes: z.number().min(10).max(1200),
    topics: z.array(z.string()),
    definitions: z.array(z.string()),
    formulas: z.array(z.string()),
    keyConcepts: z.array(z.string()),
    examples: z.array(z.string()),
    diagramRefs: z.array(z.string()),
    potentialQuestions: z.array(z.string()),
  });
  const parsed = schema.safeParse(req.body);
  if (!bookId.success || !chapterId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid chapter update payload.' });
    return;
  }
  const c = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('book_chapters')
      .update({
        chapter_number: Math.max(1, c.chapterNumber),
        title: clampStr(c.title, 200),
        page_range: clampStr(c.pageRange, 40),
        difficulty: c.difficulty,
        estimated_minutes: Math.min(1200, Math.max(10, c.estimatedMinutes)),
        topics: clampStrList(c.topics, 40, 200),
        definitions: clampStrList(c.definitions, 40, 400),
        formulas: clampStrList(c.formulas, 40, 300),
        key_concepts: clampStrList(c.keyConcepts, 40, 300),
        examples: clampStrList(c.examples, 30, 400),
        diagram_refs: clampStrList(c.diagramRefs, 30, 200),
        potential_questions: clampStrList(c.potentialQuestions, 30, 350),
        updated_at: new Date().toISOString(),
      })
      .eq('id', chapterId.data)
      .eq('book_id', bookId.data)
      .eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase updateChapterDetails failed:', err);
    res.status(500).json({ error: 'Failed to update chapter.' });
  }
});

dbRouter.post('/student/availability', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    weeklySlots: z.record(z.string(), z.array(z.object({ start: z.string().max(10), end: z.string().max(10) }))),
    schoolHoursStart: z.string().max(10),
    schoolHoursEnd: z.string().max(10),
    sleepStart: z.string().max(10),
    sleepEnd: z.string().max(10),
    preferredStudyDurationMin: z.number().min(15).max(240),
    breakDurationMin: z.number().min(5).max(60),
    maxDailyStudyHours: z.number().min(1).max(16),
    preferredStudyTime: z.enum(['morning', 'afternoon', 'evening', 'night', 'flexible']),
    weeklyHolidays: z.array(z.string()).max(7),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid availability payload.' });
    return;
  }
  const d = parsed.data;
  const uid = req.user!.uid;
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('availability').upsert({
      user_id: uid,
      weekly_slots: d.weeklySlots,
      school_hours_start: clampStr(d.schoolHoursStart, 10),
      school_hours_end: clampStr(d.schoolHoursEnd, 10),
      sleep_start: clampStr(d.sleepStart, 10),
      sleep_end: clampStr(d.sleepEnd, 10),
      preferred_study_duration_min: Math.round(d.preferredStudyDurationMin),
      break_duration_min: Math.round(d.breakDurationMin),
      max_daily_study_hours: d.maxDailyStudyHours,
      preferred_study_time: d.preferredStudyTime,
      weekly_holidays: clampStrList(d.weeklyHolidays, 7, 20),
      updated_at: nowIso,
    }, { onConflict: 'user_id' });
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase saveAvailability failed:', err);
    res.status(500).json({ error: 'Failed to save availability.' });
  }
});

dbRouter.post('/student/examinations', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    title: z.string().min(1).max(200),
    subject: z.string().min(1).max(100),
    examDate: z.string().max(20),
    bookId: z.string().max(128).optional(),
    bookTitle: z.string().max(200).optional(),
    includedChapterIds: z.array(z.string()).max(50).optional(),
    includedChapterTitles: z.array(z.string()).max(50).optional(),
    priority: z.enum(['high', 'medium', 'low']),
    notes: z.string().max(1500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid examination payload.' });
    return;
  }
  const uid = req.user!.uid;
  const e = parsed.data;
  const id = makeId('exam');
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('examinations').insert({
      id,
      user_id: uid,
      title: clampStr(e.title, 200),
      subject: clampStr(e.subject, 100),
      exam_date: clampStr(e.examDate, 20),
      book_id: clampStr(e.bookId, 128),
      book_title: clampStr(e.bookTitle, 200),
      included_chapter_ids: clampStrList(e.includedChapterIds, 50, 128),
      included_chapter_titles: clampStrList(e.includedChapterTitles, 50, 200),
      priority: e.priority,
      notes: clampStr(e.notes, 1500),
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (error) throw error;
    await logActivityRow(uid, 'exam_added', `Added exam: ${clampStr(e.title, 180)}`, e.subject, 0);
    res.status(201).json({ id });
  } catch (err) {
    console.error('Supabase createExamination failed:', err);
    res.status(500).json({ error: 'Failed to create examination.' });
  }
});

dbRouter.delete('/student/examinations/:examId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const examId = SafeIdSchema.safeParse(req.params.examId);
  if (!examId.success) {
    res.status(400).json({ error: 'Invalid exam ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('examinations').delete().eq('id', examId.data).eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase deleteExamination failed:', err);
    res.status(500).json({ error: 'Failed to delete examination.' });
  }
});

dbRouter.post('/student/timetables', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    title: z.string().min(1).max(200),
    weekStartDate: z.string().max(20),
    feasible: z.boolean(),
    conflictExplanation: z.string().max(3000),
    recommendations: z.array(z.string()).max(20),
    sessions: z.array(z.object({
      dayOfWeek: z.string().max(20),
      date: z.string().max(20),
      startTime: z.string().max(10),
      endTime: z.string().max(10),
      durationMinutes: z.number().min(5).max(480),
      sessionType: z.enum(['study', 'break', 'revision', 'practice']),
      subject: z.string().max(100),
      bookId: z.string().max(128).optional(),
      bookTitle: z.string().max(200).optional(),
      chapterId: z.string().max(128).optional(),
      chapterTitle: z.string().max(200).optional(),
      topic: z.string().max(250).optional(),
      priority: z.enum(['high', 'medium', 'low']),
      notes: z.string().max(1000).optional(),
    })).max(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid timetable payload.' });
    return;
  }
  const uid = req.user!.uid;
  const p = parsed.data;
  const timetableId = makeId('tt');
  const totalPlannedMinutes = p.sessions
    .filter((s) => s.sessionType !== 'break')
    .reduce((sum, s) => sum + s.durationMinutes, 0);
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error: delErr } = await sb
      .from('study_sessions')
      .delete()
      .eq('user_id', uid)
      .eq('status', 'planned');
    if (delErr) throw delErr;

    const { error: ttErr } = await sb.from('timetables').insert({
      id: timetableId,
      user_id: uid,
      title: clampStr(p.title, 200),
      week_start_date: clampStr(p.weekStartDate, 20),
      feasible: p.feasible,
      conflict_explanation: clampStr(p.conflictExplanation, 3000),
      recommendations: clampStrList(p.recommendations, 20, 300),
      total_planned_minutes: Math.min(10000, Math.max(0, Math.round(totalPlannedMinutes))),
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (ttErr) throw ttErr;

    if (p.sessions.length > 0) {
      const rows = p.sessions.slice(0, 80).map((s) => ({
        id: makeId('sess'),
        user_id: uid,
        timetable_id: timetableId,
        day_of_week: clampStr(s.dayOfWeek, 20),
        date: clampStr(s.date, 20),
        start_time: clampStr(s.startTime, 10),
        end_time: clampStr(s.endTime, 10),
        duration_minutes: Math.min(480, Math.max(5, Math.round(s.durationMinutes))),
        session_type: s.sessionType,
        subject: clampStr(s.subject, 100) || 'Break',
        book_id: clampStr(s.bookId, 128),
        book_title: clampStr(s.bookTitle, 200),
        chapter_id: clampStr(s.chapterId, 128),
        chapter_title: clampStr(s.chapterTitle, 200),
        topic: clampStr(s.topic, 250),
        priority: s.priority,
        status: 'planned',
        notes: clampStr(s.notes, 1000),
        created_at: nowIso,
        updated_at: nowIso,
      }));
      const { error: sessErr } = await sb.from('study_sessions').insert(rows);
      if (sessErr) throw sessErr;
    }

    await logActivityRow(uid, 'timetable_generated', `Generated ${p.title}`, 'Study Plan', 0);
    res.status(201).json({ id: timetableId });
  } catch (err) {
    console.error('Supabase saveGeneratedTimetable failed:', err);
    res.status(500).json({ error: 'Failed to save timetable.' });
  }
});

dbRouter.patch('/student/sessions/:sessionId/status', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const sessionId = SafeIdSchema.safeParse(req.params.sessionId);
  const schema = z.object({
    status: z.enum(['planned', 'completed', 'missed', 'skipped', 'rescheduled']),
    notes: z.string().max(1000).optional(),
    sessionType: z.enum(['study', 'break', 'revision', 'practice']).optional(),
    subject: z.string().max(100).optional(),
    chapterTitle: z.string().max(200).optional(),
    topic: z.string().max(250).optional(),
    durationMinutes: z.number().min(5).max(480).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!sessionId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid session status payload.' });
    return;
  }
  const uid = req.user!.uid;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('study_sessions')
      .update({
        status: parsed.data.status,
        notes: clampStr(parsed.data.notes, 1000),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId.data)
      .eq('user_id', uid);
    if (error) throw error;

    if (parsed.data.status === 'completed' && parsed.data.sessionType !== 'break') {
      await logActivityRow(
        uid,
        'session_completed',
        `Completed ${parsed.data.subject || 'Study'}: ${parsed.data.chapterTitle || parsed.data.topic || 'Session'}`,
        parsed.data.subject || 'Study',
        parsed.data.durationMinutes ?? 30
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase updateSessionStatus failed:', err);
    res.status(500).json({ error: 'Failed to update session.' });
  }
});

dbRouter.patch('/student/sessions/:sessionId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const sessionId = SafeIdSchema.safeParse(req.params.sessionId);
  const schema = z.object({
    dayOfWeek: z.string().max(20),
    date: z.string().max(20),
    startTime: z.string().max(10),
    endTime: z.string().max(10),
    durationMinutes: z.number().min(5).max(480),
    sessionType: z.enum(['study', 'break', 'revision', 'practice']),
    subject: z.string().max(100),
    bookId: z.string().max(128),
    bookTitle: z.string().max(200),
    chapterId: z.string().max(128),
    chapterTitle: z.string().max(200),
    topic: z.string().max(250),
    priority: z.enum(['high', 'medium', 'low']),
    status: z.enum(['planned', 'completed', 'missed', 'skipped', 'rescheduled']),
    notes: z.string().max(1000),
  });
  const parsed = schema.safeParse(req.body);
  if (!sessionId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid session payload.' });
    return;
  }
  const u = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('study_sessions')
      .update({
        day_of_week: clampStr(u.dayOfWeek, 20),
        date: clampStr(u.date, 20),
        start_time: clampStr(u.startTime, 10),
        end_time: clampStr(u.endTime, 10),
        duration_minutes: Math.round(u.durationMinutes),
        session_type: u.sessionType,
        subject: clampStr(u.subject, 100),
        book_id: clampStr(u.bookId, 128),
        book_title: clampStr(u.bookTitle, 200),
        chapter_id: clampStr(u.chapterId, 128),
        chapter_title: clampStr(u.chapterTitle, 200),
        topic: clampStr(u.topic, 250),
        priority: u.priority,
        status: u.status,
        notes: clampStr(u.notes, 1000),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId.data)
      .eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase updateSessionSchedule failed:', err);
    res.status(500).json({ error: 'Failed to update session.' });
  }
});

dbRouter.delete('/student/sessions/:sessionId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const sessionId = SafeIdSchema.safeParse(req.params.sessionId);
  if (!sessionId.success) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('study_sessions').delete().eq('id', sessionId.data).eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase deleteStudySession failed:', err);
    res.status(500).json({ error: 'Failed to delete session.' });
  }
});

dbRouter.post('/student/quizzes', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    subject: z.string().min(1).max(100),
    bookId: z.string().max(128).optional(),
    bookTitle: z.string().max(200).optional(),
    chapterId: z.string().max(128).optional(),
    chapterTitle: z.string().max(200).optional(),
    topic: z.string().max(200).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    timedMinutes: z.number().min(0).max(180),
    questions: z.array(z.any()).max(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid quiz payload.' });
    return;
  }
  const q = parsed.data;
  const id = makeId('quiz');
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('quizzes').insert({
      id,
      user_id: req.user!.uid,
      subject: clampStr(q.subject, 100),
      book_id: clampStr(q.bookId, 128),
      book_title: clampStr(q.bookTitle, 200),
      chapter_id: clampStr(q.chapterId, 128),
      chapter_title: clampStr(q.chapterTitle, 200),
      topic: clampStr(q.topic, 200),
      difficulty: q.difficulty,
      question_count: q.questions.length,
      timed_minutes: Math.round(q.timedMinutes),
      questions: q.questions.slice(0, 30),
      answers: [],
      score: 0,
      total_questions: q.questions.length,
      percentage: 0,
      weak_topics: [],
      recommendations: [],
      status: 'ready',
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (error) throw error;
    res.status(201).json({ id });
  } catch (err) {
    console.error('Supabase createQuizRecord failed:', err);
    res.status(500).json({ error: 'Failed to create quiz.' });
  }
});

dbRouter.patch('/student/quizzes/:quizId/attempt', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const quizId = SafeIdSchema.safeParse(req.params.quizId);
  const schema = z.object({
    answers: z.array(z.any()).max(30),
    score: z.number().min(0).max(30),
    percentage: z.number().min(0).max(100),
    weakTopics: z.array(z.string()),
    recommendations: z.array(z.string()),
    subject: z.string().max(100).optional(),
    totalQuestions: z.number().min(1).max(30).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!quizId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid quiz attempt payload.' });
    return;
  }
  const uid = req.user!.uid;
  const d = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('quizzes')
      .update({
        answers: d.answers.slice(0, 30),
        score: Math.round(d.score),
        percentage: d.percentage,
        weak_topics: clampStrList(d.weakTopics, 20, 200),
        recommendations: clampStrList(d.recommendations, 20, 300),
        status: 'completed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', quizId.data)
      .eq('user_id', uid);
    if (error) throw error;
    const totalQ = d.totalQuestions || Math.max(1, d.answers.length);
    await logActivityRow(
      uid,
      'quiz_completed',
      `Scored ${d.score}/${totalQ} (${Math.round(d.percentage)}%) in ${d.subject || 'Quiz'}`,
      d.subject || 'Quiz',
      Math.max(5, totalQ * 2)
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase submitQuizAttempt failed:', err);
    res.status(500).json({ error: 'Failed to save quiz attempt.' });
  }
});

dbRouter.post('/student/notes', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    noteType: z.enum(['short', 'detailed', 'summary', 'definitions', 'formulas', 'questions', 'last_minute', 'test_prep']),
    subject: z.string().min(1).max(100),
    bookId: z.string().max(128).optional(),
    bookTitle: z.string().max(200).optional(),
    chapterId: z.string().max(128).optional(),
    chapterTitle: z.string().max(200).optional(),
    title: z.string().min(1).max(200),
    learningLevel: z.string().max(60),
    language: z.string().max(40),
    examFocused: z.boolean(),
    contentMarkdown: z.string().min(1).max(48000),
    definitions: z.array(z.string()).optional(),
    formulas: z.array(z.string()).optional(),
    importantQuestions: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid note payload.' });
    return;
  }
  const uid = req.user!.uid;
  const n = parsed.data;
  const id = makeId('note');
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('notes').insert({
      id,
      user_id: uid,
      note_type: n.noteType,
      subject: clampStr(n.subject, 100),
      book_id: clampStr(n.bookId, 128),
      book_title: clampStr(n.bookTitle, 200),
      chapter_id: clampStr(n.chapterId, 128),
      chapter_title: clampStr(n.chapterTitle, 200),
      title: clampStr(n.title, 200),
      learning_level: clampStr(n.learningLevel, 60),
      language: clampStr(n.language, 40),
      exam_focused: Boolean(n.examFocused),
      content_markdown: clampStr(n.contentMarkdown, 48000) || 'Empty note.',
      definitions: clampStrList(n.definitions, 40, 400),
      formulas: clampStrList(n.formulas, 40, 300),
      important_questions: clampStrList(n.importantQuestions, 40, 350),
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (error) throw error;
    await logActivityRow(uid, 'note_generated', `Created note: ${clampStr(n.title, 180)}`, n.subject, 10);
    res.status(201).json({ id });
  } catch (err) {
    console.error('Supabase createNoteRecord failed:', err);
    res.status(500).json({ error: 'Failed to create note.' });
  }
});

dbRouter.patch('/student/notes/:noteId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const noteId = SafeIdSchema.safeParse(req.params.noteId);
  const schema = z.object({
    title: z.string().min(1).max(200),
    contentMarkdown: z.string().min(1).max(48000),
    definitions: z.array(z.string()),
    formulas: z.array(z.string()),
    importantQuestions: z.array(z.string()),
  });
  const parsed = schema.safeParse(req.body);
  if (!noteId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid note update payload.' });
    return;
  }
  const u = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('notes')
      .update({
        title: clampStr(u.title, 200),
        content_markdown: clampStr(u.contentMarkdown, 48000) || 'Empty note.',
        definitions: clampStrList(u.definitions, 40, 400),
        formulas: clampStrList(u.formulas, 40, 300),
        important_questions: clampStrList(u.importantQuestions, 40, 350),
        updated_at: new Date().toISOString(),
      })
      .eq('id', noteId.data)
      .eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase updateNoteContent failed:', err);
    res.status(500).json({ error: 'Failed to update note.' });
  }
});

dbRouter.delete('/student/notes/:noteId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const noteId = SafeIdSchema.safeParse(req.params.noteId);
  if (!noteId.success) {
    res.status(400).json({ error: 'Invalid note ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('notes').delete().eq('id', noteId.data).eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase deleteNoteRecord failed:', err);
    res.status(500).json({ error: 'Failed to delete note.' });
  }
});

dbRouter.post('/student/revision-tasks', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    bookId: z.string().max(128).optional(),
    bookTitle: z.string().max(200).optional(),
    chapterId: z.string().max(128).optional(),
    chapterTitle: z.string().max(200).optional(),
    subject: z.string().min(1).max(100),
    stage: z.number().min(1).max(6),
    intervalDays: z.number().min(1).max(60),
    dueDate: z.string().max(20),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    lastQuizScore: z.number().min(0).max(100),
    confidence: z.number().min(1).max(5),
    status: z.enum(['pending', 'completed']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid revision task payload.' });
    return;
  }
  const t = parsed.data;
  const id = makeId('rev');
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('revision_tasks').insert({
      id,
      user_id: req.user!.uid,
      book_id: clampStr(t.bookId, 128),
      book_title: clampStr(t.bookTitle, 200),
      chapter_id: clampStr(t.chapterId, 128),
      chapter_title: clampStr(t.chapterTitle, 200),
      subject: clampStr(t.subject, 100),
      stage: Math.round(t.stage),
      interval_days: Math.round(t.intervalDays),
      due_date: clampStr(t.dueDate, 20),
      difficulty: t.difficulty,
      last_quiz_score: t.lastQuizScore,
      confidence: Math.round(t.confidence),
      status: t.status,
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (error) throw error;
    res.status(201).json({ id });
  } catch (err) {
    console.error('Supabase createRevisionTask failed:', err);
    res.status(500).json({ error: 'Failed to create revision task.' });
  }
});

dbRouter.post('/student/revision-tasks/:taskId/complete', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const taskId = SafeIdSchema.safeParse(req.params.taskId);
  const schema = z.object({
    newConfidence: z.number().min(1).max(5),
    nextTask: z.object({
      stage: z.number().min(1).max(6),
      intervalDays: z.number().min(1).max(60),
      dueDate: z.string().max(20),
    }).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!taskId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid revision completion payload.' });
    return;
  }
  const uid = req.user!.uid;
  const sb = getSupabaseAdmin();
  try {
    const taskRes = await sb
      .from('revision_tasks')
      .select('*')
      .eq('id', taskId.data)
      .eq('user_id', uid)
      .maybeSingle();
    if (taskRes.error) throw taskRes.error;
    if (!taskRes.data) {
      res.status(404).json({ error: 'Revision task not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const { error: updErr } = await sb
      .from('revision_tasks')
      .update({
        confidence: Math.round(parsed.data.newConfidence),
        status: 'completed',
        updated_at: nowIso,
      })
      .eq('id', taskId.data)
      .eq('user_id', uid);
    if (updErr) throw updErr;

    await logActivityRow(
      uid,
      'revision_completed',
      `Completed Stage ${taskRes.data.stage} revision: ${taskRes.data.chapter_title}`,
      taskRes.data.subject,
      25
    );

    if (parsed.data.nextTask) {
      const { error: insErr } = await sb.from('revision_tasks').insert({
        id: makeId('rev'),
        user_id: uid,
        book_id: taskRes.data.book_id,
        book_title: taskRes.data.book_title,
        chapter_id: taskRes.data.chapter_id,
        chapter_title: taskRes.data.chapter_title,
        subject: taskRes.data.subject,
        stage: parsed.data.nextTask.stage,
        interval_days: parsed.data.nextTask.intervalDays,
        due_date: parsed.data.nextTask.dueDate,
        difficulty: taskRes.data.difficulty,
        last_quiz_score: taskRes.data.last_quiz_score,
        confidence: Math.round(parsed.data.newConfidence),
        status: 'pending',
        created_at: nowIso,
        updated_at: nowIso,
      });
      if (insErr) throw insErr;
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase completeRevisionAndScheduleNext failed:', err);
    res.status(500).json({ error: 'Failed to update revision schedule.' });
  }
});

dbRouter.post('/student/assistant-messages', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    bookId: z.string().max(128).optional(),
    bookTitle: z.string().max(200).optional(),
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(16000),
    citations: z.array(z.string()).max(15).optional(),
    generalKnowledgeNote: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assistant message payload.' });
    return;
  }
  const m = parsed.data;
  const id = makeId('msg');
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('assistant_messages').insert({
      id,
      user_id: req.user!.uid,
      book_id: clampStr(m.bookId, 128),
      book_title: clampStr(m.bookTitle, 200),
      role: m.role,
      content: clampStr(m.content, 16000) || ' ',
      citations: clampStrList(m.citations, 15, 250),
      general_knowledge_note: clampStr(m.generalKnowledgeNote, 500),
    });
    if (error) throw error;
    res.status(201).json({ id });
  } catch (err) {
    console.error('Supabase saveAssistantMessage failed:', err);
    res.status(500).json({ error: 'Failed to save message.' });
  }
});

dbRouter.post('/student/exam-papers', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    authorName: z.string().max(120).optional(),
    title: z.string().min(1).max(200),
    institution: z.string().max(160).optional(),
    subject: z.string().min(1).max(100),
    bookId: z.string().max(128).optional(),
    bookTitle: z.string().max(200).optional(),
    chapterTitles: z.array(z.string()).max(40).optional(),
    customPrompt: z.string().max(1500).optional(),
    difficulty: z.enum(['easy', 'balanced', 'hard']),
    durationMinutes: z.number().min(5).max(360),
    totalMarks: z.number().min(1).max(500),
    instructions: z.string().max(1500).optional(),
    mcqs: z.array(z.any()).max(40).optional(),
    shortQuestions: z.array(z.any()).max(30).optional(),
    longQuestions: z.array(z.any()).max(20).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid exam paper payload.' });
    return;
  }
  const uid = req.user!.uid;
  const p = parsed.data;
  const id = makeId('paper');
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('exam_papers').insert({
      id,
      user_id: uid,
      author_name: clampStr(p.authorName, 120) || 'Student',
      title: clampStr(p.title, 200) || `${p.subject} Exam Paper`,
      institution: clampStr(p.institution, 160),
      subject: clampStr(p.subject, 100) || 'General Studies',
      book_id: clampStr(p.bookId, 128),
      book_title: clampStr(p.bookTitle, 200),
      chapter_titles: clampStrList(p.chapterTitles, 40, 200),
      custom_prompt: clampStr(p.customPrompt, 1500),
      difficulty: p.difficulty,
      duration_minutes: Math.round(p.durationMinutes),
      total_marks: Math.round(p.totalMarks),
      instructions: clampStr(p.instructions, 1500),
      mcqs: (p.mcqs || []).slice(0, 40),
      short_questions: (p.shortQuestions || []).slice(0, 30),
      long_questions: (p.longQuestions || []).slice(0, 20),
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (error) throw error;
    await logActivityRow(uid, 'paper_generated', `Generated exam paper: ${clampStr(p.title, 180)}`, p.subject, 0);
    res.status(201).json({ id });
  } catch (err) {
    console.error('Supabase createExamPaper failed:', err);
    res.status(500).json({ error: 'Failed to create exam paper.' });
  }
});

dbRouter.patch('/student/exam-papers/:paperId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const paperId = SafeIdSchema.safeParse(req.params.paperId);
  const schema = z.object({
    title: z.string().min(1).max(200),
    institution: z.string().max(160),
    instructions: z.string().max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!paperId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid exam paper update payload.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('exam_papers')
      .update({
        title: clampStr(parsed.data.title, 200) || 'Exam Paper',
        institution: clampStr(parsed.data.institution, 160),
        instructions: clampStr(parsed.data.instructions, 1500),
        updated_at: new Date().toISOString(),
      })
      .eq('id', paperId.data)
      .eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase updateExamPaperMeta failed:', err);
    res.status(500).json({ error: 'Failed to update exam paper.' });
  }
});

dbRouter.delete('/student/exam-papers/:paperId', requireAuth, requireSupabase, async (req: AuthRequest, res: Response) => {
  const paperId = SafeIdSchema.safeParse(req.params.paperId);
  if (!paperId.success) {
    res.status(400).json({ error: 'Invalid exam paper ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('exam_papers').delete().eq('id', paperId.data).eq('user_id', req.user!.uid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase deleteExamPaper failed:', err);
    res.status(500).json({ error: 'Failed to delete exam paper.' });
  }
});

// ========================
// ADMIN DATABASE ROUTES
// ========================
dbRouter.get('/admin/bundle', requireAdminAccess, requireSupabase, async (_req: AdminAuthedRequest, res: Response) => {
  const sb = getSupabaseAdmin();
  try {
    const [
      accountsRes,
      usersRes,
      booksRes,
      papersRes,
      quizzesRes,
      notesRes,
      examsRes,
      timetablesRes,
      sessionsRes,
      revisionsRes,
      messagesRes,
      logsRes,
      settingsRes,
    ] = await Promise.all([
      sb.from('managed_accounts').select('*').order('created_at', { ascending: false }),
      sb.from('users').select('*').order('last_login_at', { ascending: false }),
      sb.from('books').select('*').order('created_at', { ascending: false }),
      sb.from('exam_papers').select('*').order('created_at', { ascending: false }),
      sb.from('quizzes').select('*').order('created_at', { ascending: false }),
      sb.from('notes').select('*').order('created_at', { ascending: false }),
      sb.from('examinations').select('*').order('exam_date', { ascending: true }),
      sb.from('timetables').select('*').order('created_at', { ascending: false }),
      sb.from('study_sessions').select('*').order('date', { ascending: false }),
      sb.from('revision_tasks').select('*').order('due_date', { ascending: true }),
      sb.from('assistant_messages').select('*').order('created_at', { ascending: false }).limit(250),
      sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(300),
      getPlatformSettings(),
    ]);

    const firstError =
      accountsRes.error || usersRes.error || booksRes.error ||
      papersRes.error || quizzesRes.error || notesRes.error ||
      examsRes.error || timetablesRes.error || sessionsRes.error ||
      revisionsRes.error || messagesRes.error || logsRes.error;
    if (firstError) throw firstError;

    res.json({
      managedAccounts: (accountsRes.data || []).map(mapManagedAccountRow),
      users: (usersRes.data || []).map(mapUserRow),
      books: (booksRes.data || []).map(mapBookRow),
      examPapers: (papersRes.data || []).map(mapExamPaperRow),
      quizzes: (quizzesRes.data || []).map(mapQuizRow),
      notes: (notesRes.data || []).map(mapNoteRow),
      examinations: (examsRes.data || []).map(mapExaminationRow),
      timetables: (timetablesRes.data || []).map(mapTimetableRow),
      studySessions: (sessionsRes.data || []).map(mapSessionRow),
      revisionTasks: (revisionsRes.data || []).map(mapRevisionRow),
      assistantMessages: (messagesRes.data || []).map(mapAssistantMessageRow),
      activityLogs: (logsRes.data || []).map(mapActivityLogRow),
      platformSettings: settingsRes.settings,
      settingsPersistedInDb: settingsRes.persistedInDb,
    });
  } catch (err) {
    console.error('Supabase admin bundle failed:', err);
    res.status(500).json({ error: 'Failed to load database records.' });
  }
});

dbRouter.get('/admin/books/:bookId/chapters', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { data, error } = await sb
      .from('book_chapters')
      .select('*')
      .eq('book_id', parsedId.data)
      .order('chapter_number', { ascending: true });
    if (error) throw error;
    res.json({ chapters: (data || []).map(mapChapterRow) });
  } catch (err) {
    console.error('Supabase admin fetchBookChapters failed:', err);
    res.status(500).json({ error: 'Failed to load textbook chapters.' });
  }
});

dbRouter.get('/admin/books/:bookId/chunks', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  if (
    req.adminActorRole !== 'super_admin' &&
    !req.adminPermissions?.includes('books.inspect_content')
  ) {
    res.status(403).json({
      error: 'Viewing private student textbook content requires explicit books.inspect_content permission.',
    });
    return;
  }
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { data, error } = await sb
      .from('document_chunks')
      .select('*')
      .eq('book_id', parsedId.data)
      .order('chunk_index', { ascending: true });
    if (error) throw error;
    res.json({ chunks: (data || []).map(mapChunkRow) });
  } catch (err) {
    console.error('Supabase admin fetchBookChunks failed:', err);
    res.status(500).json({ error: 'Failed to load textbook excerpts.' });
  }
});

dbRouter.patch('/admin/books/:bookId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  const schema = z.object({
    title: z.string().min(1).max(200),
    subject: z.string().min(1).max(100),
    author: z.string().max(120).optional().default(''),
    educationLevel: z.string().max(60).optional().default(''),
    processingStatus: z.enum(['processing', 'ready', 'needs_review', 'failed']),
    requiresReview: z.boolean().optional(),
    summary: z.string().max(4000).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsedId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid textbook update payload.' });
    return;
  }
  const d = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('books')
      .update({
        title: clampStr(d.title, 200),
        subject: clampStr(d.subject, 100),
        author: clampStr(d.author, 120),
        education_level: clampStr(d.educationLevel, 60),
        processing_status: d.processingStatus,
        requires_review:
          typeof d.requiresReview === 'boolean'
            ? d.requiresReview
            : d.processingStatus === 'needs_review',
        summary: clampStr(d.summary, 4000),
        updated_at: new Date().toISOString(),
      })
      .eq('id', parsedId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin updateBook failed:', err);
    res.status(500).json({ error: 'Failed to update textbook.' });
  }
});

dbRouter.patch('/admin/books/:bookId/chapters/:chapterId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const bookId = SafeIdSchema.safeParse(req.params.bookId);
  const chapterId = SafeIdSchema.safeParse(req.params.chapterId);
  const schema = z.object({
    title: z.string().min(1).max(200).optional(),
    pageRange: z.string().max(40).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    estimatedMinutes: z.number().min(5).max(1200).optional(),
    completed: z.boolean().optional(),
    topics: z.array(z.string()).max(40).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!bookId.success || !chapterId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid chapter update payload.' });
    return;
  }
  const d = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (d.title !== undefined) updateFields.title = clampStr(d.title, 200);
    if (d.pageRange !== undefined) updateFields.page_range = clampStr(d.pageRange, 40);
    if (d.difficulty !== undefined) updateFields.difficulty = d.difficulty;
    if (d.estimatedMinutes !== undefined) updateFields.estimated_minutes = Math.round(d.estimatedMinutes);
    if (d.completed !== undefined) updateFields.completed = d.completed;
    if (d.topics !== undefined) updateFields.topics = clampStrList(d.topics, 40, 200);

    const { error } = await sb
      .from('book_chapters')
      .update(updateFields)
      .eq('id', chapterId.data)
      .eq('book_id', bookId.data);
    if (error) throw error;

    if (d.completed !== undefined) {
      const { data: chRows, error: listErr } = await sb
        .from('book_chapters')
        .select('completed')
        .eq('book_id', bookId.data);
      if (!listErr && chRows) {
        const completedCount = chRows.filter((c) => Boolean(c.completed)).length;
        await sb
          .from('books')
          .update({
            chapter_count: chRows.length,
            completed_chapters_count: completedCount,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bookId.data);
      }
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin updateChapter failed:', err);
    res.status(500).json({ error: 'Failed to update chapter.' });
  }
});

dbRouter.delete('/admin/books/:bookId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const parsedId = SafeIdSchema.safeParse(req.params.bookId);
  if (!parsedId.success) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('books').delete().eq('id', parsedId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteBook failed:', err);
    res.status(500).json({ error: 'Failed to delete textbook.' });
  }
});

dbRouter.post('/admin/managed-accounts', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const parsed = ManagedAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid person record payload.' });
    return;
  }
  const d = parsed.data;
  const id = makeId('acc');
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const { error } = await sb.from('managed_accounts').insert({
      id,
      full_name: clampStr(d.fullName, 120),
      email: clampStr(d.email, 254).toLowerCase(),
      student_code: clampStr(d.studentCode, 40),
      access_key: clampStr(d.accessKey, 64),
      role: d.role,
      education_level: clampStr(d.educationLevel, 60),
      grade_or_class: clampStr(d.gradeOrClass, 60),
      subjects: clampStrList(d.subjects, 20, 80),
      status: d.status,
      notes: clampStr(d.notes, 500),
      last_seen_at: clampStr(d.lastSeenAt, 40),
      created_by: req.adminActorId || 'admin-vault',
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (error) throw error;
    res.status(201).json({ id });
  } catch (err) {
    console.error('Supabase createManagedAccount failed:', err);
    res.status(500).json({ error: 'Failed to create account entry.' });
  }
});

dbRouter.post('/admin/managed-accounts/bulk', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const schema = z.object({
    accounts: z.array(ManagedAccountSchema).min(1).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk import payload. Ensure each row has a valid name and email.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const nowIso = new Date().toISOString();
    const rows = parsed.data.accounts.map((d) => ({
      id: makeId('acc'),
      full_name: clampStr(d.fullName, 120),
      email: clampStr(d.email, 254).toLowerCase(),
      student_code: clampStr(d.studentCode, 40) || `STU-${Math.floor(1000 + Math.random() * 9000)}`,
      access_key: clampStr(d.accessKey, 64) || `SG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      role: d.role,
      education_level: clampStr(d.educationLevel, 60),
      grade_or_class: clampStr(d.gradeOrClass, 60),
      subjects: clampStrList(d.subjects, 20, 80),
      status: d.status,
      notes: clampStr(d.notes, 500),
      last_seen_at: clampStr(d.lastSeenAt, 40) || nowIso.slice(0, 10),
      created_by: req.adminActorId || 'admin-vault',
      created_at: nowIso,
      updated_at: nowIso,
    }));
    const { error } = await sb.from('managed_accounts').insert(rows);
    if (error) throw error;
    res.status(201).json({ inserted: rows.length });
  } catch (err) {
    console.error('Supabase bulkCreateManagedAccounts failed:', err);
    res.status(500).json({ error: 'Failed to bulk import accounts.' });
  }
});

dbRouter.patch('/admin/managed-accounts/bulk-status', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const schema = z.object({
    ids: z.array(SafeIdSchema).min(1).max(200),
    status: z.enum(['active', 'pending', 'suspended']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk status payload.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('managed_accounts')
      .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
      .in('id', parsed.data.ids);
    if (error) throw error;
    res.json({ ok: true, updated: parsed.data.ids.length });
  } catch (err) {
    console.error('Supabase bulkStatusManagedAccounts failed:', err);
    res.status(500).json({ error: 'Failed to update selected accounts.' });
  }
});

dbRouter.post('/admin/managed-accounts/bulk-delete', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const schema = z.object({
    ids: z.array(SafeIdSchema).min(1).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk delete payload.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('managed_accounts').delete().in('id', parsed.data.ids);
    if (error) throw error;
    res.json({ ok: true, deleted: parsed.data.ids.length });
  } catch (err) {
    console.error('Supabase bulkDeleteManagedAccounts failed:', err);
    res.status(500).json({ error: 'Failed to delete selected accounts.' });
  }
});

dbRouter.patch('/admin/managed-accounts/:accountId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const accountId = SafeIdSchema.safeParse(req.params.accountId);
  const parsed = ManagedAccountSchema.safeParse(req.body);
  if (!accountId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid person record payload.' });
    return;
  }
  const d = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('managed_accounts')
      .update({
        full_name: clampStr(d.fullName, 120),
        email: clampStr(d.email, 254).toLowerCase(),
        student_code: clampStr(d.studentCode, 40),
        access_key: clampStr(d.accessKey, 64),
        role: d.role,
        education_level: clampStr(d.educationLevel, 60),
        grade_or_class: clampStr(d.gradeOrClass, 60),
        subjects: clampStrList(d.subjects, 20, 80),
        status: d.status,
        notes: clampStr(d.notes, 500),
        last_seen_at: clampStr(d.lastSeenAt, 40),
        updated_at: new Date().toISOString(),
      })
      .eq('id', accountId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase updateManagedAccount failed:', err);
    res.status(500).json({ error: 'Failed to update account entry.' });
  }
});

dbRouter.delete('/admin/managed-accounts/:accountId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const accountId = SafeIdSchema.safeParse(req.params.accountId);
  if (!accountId.success) {
    res.status(400).json({ error: 'Invalid account ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('managed_accounts').delete().eq('id', accountId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase deleteManagedAccount failed:', err);
    res.status(500).json({ error: 'Failed to delete account entry.' });
  }
});

dbRouter.patch('/admin/users/:uid', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const uid = SafeIdSchema.safeParse(req.params.uid);
  const schema = z.object({
    role: z.enum(['student', 'admin']),
    accountStatus: z.enum(['active', 'suspended']),
    fullName: z.string().min(1).max(120).optional(),
    educationLevel: z.string().max(60).optional(),
    gradeOrClass: z.string().max(60).optional(),
    dailyStudyTargetHours: z.number().min(0.5).max(16).optional(),
    subjects: z.array(z.string()).max(20).optional(),
    onboardingCompleted: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!uid.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid user update payload.' });
    return;
  }
  const d = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const updatePayload: Record<string, unknown> = {
      role: d.role,
      account_status: d.accountStatus,
      updated_at: new Date().toISOString(),
    };
    if (d.fullName !== undefined) updatePayload.full_name = clampStr(d.fullName, 120);
    if (d.educationLevel !== undefined) updatePayload.education_level = clampStr(d.educationLevel, 60);
    if (d.gradeOrClass !== undefined) updatePayload.grade_or_class = clampStr(d.gradeOrClass, 60);
    if (d.dailyStudyTargetHours !== undefined) {
      updatePayload.daily_study_target_hours = Math.min(16, Math.max(0.5, d.dailyStudyTargetHours));
    }
    if (d.subjects !== undefined) updatePayload.subjects = clampStrList(d.subjects, 20, 80);
    if (d.onboardingCompleted !== undefined) updatePayload.onboarding_completed = d.onboardingCompleted;

    const { error } = await sb
      .from('users')
      .update(updatePayload)
      .eq('uid', uid.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin updateUserAccount failed:', err);
    res.status(500).json({ error: 'Failed to update user account.' });
  }
});

dbRouter.delete('/admin/users/:uid', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const uid = SafeIdSchema.safeParse(req.params.uid);
  if (!uid.success) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const targetUid = uid.data;
  const sb = getSupabaseAdmin();
  try {
    const existing = await sb.from('users').select('email').eq('uid', targetUid).maybeSingle();
    if (existing.data?.email?.toLowerCase() === ADMIN_ACCOUNT_EMAIL) {
      res.status(403).json({ error: 'Primary administrator profile cannot be deleted.' });
      return;
    }
    await Promise.all([
      sb.from('books').delete().eq('user_id', targetUid),
      sb.from('availability').delete().eq('user_id', targetUid),
      sb.from('examinations').delete().eq('user_id', targetUid),
      sb.from('timetables').delete().eq('user_id', targetUid),
      sb.from('study_sessions').delete().eq('user_id', targetUid),
      sb.from('quizzes').delete().eq('user_id', targetUid),
      sb.from('notes').delete().eq('user_id', targetUid),
      sb.from('exam_papers').delete().eq('user_id', targetUid),
      sb.from('revision_tasks').delete().eq('user_id', targetUid),
      sb.from('assistant_messages').delete().eq('user_id', targetUid),
      sb.from('activity_logs').delete().eq('user_id', targetUid),
    ]);
    const { error } = await sb.from('users').delete().eq('uid', targetUid);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteUser failed:', err);
    res.status(500).json({ error: 'Failed to delete user record.' });
  }
});

dbRouter.patch('/admin/exam-papers/:paperId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const paperId = SafeIdSchema.safeParse(req.params.paperId);
  const schema = z.object({
    title: z.string().min(1).max(200),
    institution: z.string().max(160),
    subject: z.string().min(1).max(100),
    difficulty: z.enum(['easy', 'balanced', 'hard']),
    instructions: z.string().max(1500),
  });
  const parsed = schema.safeParse(req.body);
  if (!paperId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid exam paper update payload.' });
    return;
  }
  const d = parsed.data;
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('exam_papers')
      .update({
        title: clampStr(d.title, 200),
        institution: clampStr(d.institution, 160),
        subject: clampStr(d.subject, 100),
        difficulty: d.difficulty,
        instructions: clampStr(d.instructions, 1500),
        updated_at: new Date().toISOString(),
      })
      .eq('id', paperId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin updateExamPaper failed:', err);
    res.status(500).json({ error: 'Failed to update exam paper.' });
  }
});

dbRouter.delete('/admin/exam-papers/:paperId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const paperId = SafeIdSchema.safeParse(req.params.paperId);
  if (!paperId.success) {
    res.status(400).json({ error: 'Invalid paper ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('exam_papers').delete().eq('id', paperId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteExamPaper failed:', err);
    res.status(500).json({ error: 'Failed to delete exam paper.' });
  }
});

dbRouter.delete('/admin/quizzes/:quizId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const quizId = SafeIdSchema.safeParse(req.params.quizId);
  if (!quizId.success) {
    res.status(400).json({ error: 'Invalid quiz ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('quizzes').delete().eq('id', quizId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteQuiz failed:', err);
    res.status(500).json({ error: 'Failed to delete quiz.' });
  }
});

dbRouter.delete('/admin/notes/:noteId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const noteId = SafeIdSchema.safeParse(req.params.noteId);
  if (!noteId.success) {
    res.status(400).json({ error: 'Invalid note ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('notes').delete().eq('id', noteId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteNote failed:', err);
    res.status(500).json({ error: 'Failed to delete note.' });
  }
});

dbRouter.delete('/admin/examinations/:examId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const examId = SafeIdSchema.safeParse(req.params.examId);
  if (!examId.success) {
    res.status(400).json({ error: 'Invalid exam ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('examinations').delete().eq('id', examId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteExamination failed:', err);
    res.status(500).json({ error: 'Failed to delete examination.' });
  }
});

dbRouter.patch('/admin/sessions/:sessionId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const sessionId = SafeIdSchema.safeParse(req.params.sessionId);
  const schema = z.object({
    status: z.enum(['planned', 'completed', 'missed', 'skipped', 'rescheduled']),
  });
  const parsed = schema.safeParse(req.body);
  if (!sessionId.success || !parsed.success) {
    res.status(400).json({ error: 'Invalid session update payload.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb
      .from('study_sessions')
      .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
      .eq('id', sessionId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin updateSession failed:', err);
    res.status(500).json({ error: 'Failed to update study session.' });
  }
});

dbRouter.delete('/admin/sessions/:sessionId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const sessionId = SafeIdSchema.safeParse(req.params.sessionId);
  if (!sessionId.success) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('study_sessions').delete().eq('id', sessionId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteSession failed:', err);
    res.status(500).json({ error: 'Failed to delete study session.' });
  }
});

dbRouter.delete('/admin/timetables/:timetableId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const timetableId = SafeIdSchema.safeParse(req.params.timetableId);
  if (!timetableId.success) {
    res.status(400).json({ error: 'Invalid timetable ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    await sb.from('study_sessions').delete().eq('timetable_id', timetableId.data);
    const { error } = await sb.from('timetables').delete().eq('id', timetableId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteTimetable failed:', err);
    res.status(500).json({ error: 'Failed to delete timetable.' });
  }
});

dbRouter.delete('/admin/revision-tasks/:taskId', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const taskId = SafeIdSchema.safeParse(req.params.taskId);
  if (!taskId.success) {
    res.status(400).json({ error: 'Invalid revision task ID.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    const { error } = await sb.from('revision_tasks').delete().eq('id', taskId.data);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin deleteRevisionTask failed:', err);
    res.status(500).json({ error: 'Failed to delete revision task.' });
  }
});

dbRouter.post('/admin/activity-logs/prune', requireAdminAccess, requireSupabase, async (req: AdminAuthedRequest, res: Response) => {
  const schema = z.object({
    mode: z.enum(['older_than_30d', 'all']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid log prune request.' });
    return;
  }
  const sb = getSupabaseAdmin();
  try {
    if (parsed.data.mode === 'all') {
      const { error } = await sb.from('activity_logs').delete().neq('id', '');
      if (error) throw error;
    } else {
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { error } = await sb.from('activity_logs').delete().lt('created_at', cutoff);
      if (error) throw error;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Supabase admin pruneLogs failed:', err);
    res.status(500).json({ error: 'Failed to prune activity logs.' });
  }
});

dbRouter.put('/admin/settings', requireAdminAccess, async (req: AdminAuthedRequest, res: Response) => {
  if (
    req.adminActorRole !== 'super_admin' &&
    !req.adminPermissions?.includes('settings.manage')
  ) {
    res.status(403).json({ error: 'Insufficient permissions to modify platform settings.' });
    return;
  }
  const schema = z.object({
    announcementEnabled: z.boolean(),
    announcementTitle: z.string().max(140),
    announcementMessage: z.string().max(600),
    announcementTone: z.enum(['info', 'warning', 'critical']),
    maintenanceMode: z.boolean(),
    maintenanceMessage: z.string().max(400),
    allowNewRegistrations: z.boolean().optional().default(false),
    enableExamPaperBuilder: z.boolean(),
    enableAssistant: z.boolean(),
    enableQuizGenerator: z.boolean(),
    enableNotesGenerator: z.boolean(),
    enableTimetableGenerator: z.boolean(),
    maxUploadSizeMb: z.number().min(5).max(100),
    maxDailyAiRequests: z.number().min(5).max(500).optional().default(60),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid platform settings payload.' });
    return;
  }
  const saved = await savePlatformSettings(parsed.data);
  await recordAdminAuditLog({
    actorUid: req.adminActorId || 'admin',
    actorEmail: req.adminActorEmail || ADMIN_ACCOUNT_EMAIL,
    actorRole: req.adminActorRole || 'admin',
    action: 'platform_settings_updated',
    targetType: 'platform_settings',
    targetId: 'global',
    details: {
      maintenanceMode: saved.settings.maintenanceMode,
      maxUploadSizeMb: saved.settings.maxUploadSizeMb,
      maxDailyAiRequests: saved.settings.maxDailyAiRequests,
    },
  });
  res.json(saved);
});
