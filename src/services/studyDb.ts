import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import {
  dbApiFetch,
  emitDbChanged,
  getDbProvider,
  type AdminBundle,
  type StudentBundle,
} from './dbClient';
import type {
  ActivityLog,
  ActivityType,
  AssistantMessage,
  AvailabilityProfile,
  Book,
  BookChapter,
  DayOfWeek,
  DocumentChunk,
  ExamPaper,
  Examination,
  ManagedAccount,
  Note,
  PlatformSettings,
  Quiz,
  RevisionTask,
  StudySession,
  Timetable,
  UserProfile,
} from '../types/study';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  announcementEnabled: false,
  announcementTitle: '',
  announcementMessage: '',
  announcementTone: 'info',
  maintenanceMode: false,
  maintenanceMessage: 'Scheduled platform maintenance is underway. Student workspaces will resume shortly.',
  allowNewRegistrations: false,
  enableExamPaperBuilder: true,
  enableAssistant: true,
  enableQuizGenerator: true,
  enableNotesGenerator: true,
  enableTimetableGenerator: true,
  maxUploadSizeMb: 50,
  maxDailyAiRequests: 60,
};

export async function fetchPlatformSettings(): Promise<{
  settings: PlatformSettings;
  persistedInDb: boolean;
}> {
  try {
    const res = await fetch('/api/db/public/settings');
    if (!res.ok) return { settings: DEFAULT_PLATFORM_SETTINGS, persistedInDb: false };
    const data = (await res.json()) as {
      settings?: PlatformSettings;
      persistedInDb?: boolean;
    };
    return {
      settings: data.settings || DEFAULT_PLATFORM_SETTINGS,
      persistedInDb: Boolean(data.persistedInDb),
    };
  } catch {
    return { settings: DEFAULT_PLATFORM_SETTINGS, persistedInDb: false };
  }
}

export const ADMIN_EMAIL = 'webdeveloper937@gmail.com';

export function makeId(prefix = 'id'): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function clampStrList(arr: string[] | undefined, maxItems: number, maxLen = 400): string[] {
  return (arr ?? [])
    .map((item) => String(item).trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

// --- Supabase Bundle Loaders ---
export async function fetchStudentBundle(): Promise<StudentBundle> {
  return dbApiFetch<StudentBundle>('/api/db/student/bundle');
}

export async function fetchAdminBundle(adminSessionToken?: string | null): Promise<AdminBundle> {
  return dbApiFetch<AdminBundle>('/api/db/admin/bundle', { adminSessionToken });
}

// --- User Profile & Login Tracking ---
export async function saveUserProfile(
  uid: string,
  email: string,
  data: Omit<UserProfile, 'uid' | 'email' | 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/student/profile', {
      method: 'POST',
      body: JSON.stringify({
        fullName: clampStr(data.fullName, 120) || 'Student',
        phone: clampStr(data.phone, 32),
        educationLevel: clampStr(data.educationLevel, 60),
        gradeOrClass: clampStr(data.gradeOrClass, 60),
        subjects: clampStrList(data.subjects, 20, 80),
        preferredLanguage: clampStr(data.preferredLanguage, 40) || 'English',
        dailyStudyTargetHours: Math.min(16, Math.max(0.5, Number(data.dailyStudyTargetHours) || 2)),
        learningPreferences: clampStr(data.learningPreferences, 500),
        additionalInfo: clampStr(data.additionalInfo, 1000),
        onboardingCompleted: Boolean(data.onboardingCompleted),
        isNew,
      }),
    });
    emitDbChanged('student');
    return;
  }

  const path = `users/${uid}`;
  const isBootstrappedAdmin = email.toLowerCase() === ADMIN_EMAIL;
  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid), {
        uid,
        email: clampStr(email, 254),
        fullName: clampStr(data.fullName, 120) || 'Student',
        educationLevel: clampStr(data.educationLevel, 60),
        gradeOrClass: clampStr(data.gradeOrClass, 60),
        subjects: clampStrList(data.subjects, 20, 80),
        preferredLanguage: clampStr(data.preferredLanguage, 40) || 'English',
        dailyStudyTargetHours: Math.min(16, Math.max(0.5, Number(data.dailyStudyTargetHours) || 2)),
        learningPreferences: clampStr(data.learningPreferences, 500),
        onboardingCompleted: Boolean(data.onboardingCompleted),
        role: isBootstrappedAdmin ? 'admin' : 'student',
        accountStatus: 'active',
        loginCount: 1,
        lastLoginAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid), {
        fullName: clampStr(data.fullName, 120) || 'Student',
        educationLevel: clampStr(data.educationLevel, 60),
        gradeOrClass: clampStr(data.gradeOrClass, 60),
        subjects: clampStrList(data.subjects, 20, 80),
        preferredLanguage: clampStr(data.preferredLanguage, 40) || 'English',
        dailyStudyTargetHours: Math.min(16, Math.max(0.5, Number(data.dailyStudyTargetHours) || 2)),
        learningPreferences: clampStr(data.learningPreferences, 500),
        onboardingCompleted: Boolean(data.onboardingCompleted),
        role: data.role ?? (isBootstrappedAdmin ? 'admin' : 'student'),
        accountStatus: data.accountStatus ?? 'active',
        loginCount: typeof data.loginCount === 'number' ? data.loginCount : 1,
        lastLoginAt: data.lastLoginAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function recordUserLogin(
  uid: string,
  email: string,
  profile: UserProfile
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/student/login', { method: 'POST' });
    emitDbChanged('student');
    return;
  }

  const path = `users/${uid}`;
  const isBootstrappedAdmin = email.toLowerCase() === ADMIN_EMAIL;
  try {
    await updateDoc(doc(db, 'users', uid), {
      role: profile.role ?? (isBootstrappedAdmin ? 'admin' : 'student'),
      accountStatus: profile.accountStatus ?? 'active',
      loginCount: Math.min(100000, Math.max(1, (profile.loginCount ?? 0) + 1)),
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, 'login', `Signed in (${clampStr(email, 120)})`, 'Account', 0);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Activity Logs ---
export async function logActivity(
  userId: string,
  activityType: ActivityType,
  title: string,
  subject = '',
  minutesSpent = 0
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/student/activity', {
      method: 'POST',
      body: JSON.stringify({ activityType, title, subject, minutesSpent }),
    });
    emitDbChanged('student');
    return;
  }

  const id = makeId('act');
  const path = `activityLogs/${id}`;
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      id,
      userId,
      activityType,
      title: clampStr(title, 250) || 'Study activity',
      subject: clampStr(subject, 100),
      minutesSpent: Math.min(600, Math.max(0, Math.round(minutesSpent))),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Books, Chapters, Chunks ---
export function subscribeUserBooks(
  userId: string,
  onData: (books: Book[]) => void
): Unsubscribe {
  const q = query(collection(db, 'books'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => d.data() as Book);
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'books')
  );
}

export async function createBookWithExtraction(params: {
  userId: string;
  uploaderName?: string;
  uploaderEmail?: string;
  bookId: string;
  title: string;
  subject: string;
  author: string;
  educationLevel: string;
  totalPages: number;
  fileName: string;
  fileSizeBytes: number;
  requiresReview: boolean;
  summary: string;
  chapters: Array<{
    chapterNumber: number;
    title: string;
    pageRange: string;
    difficulty: 'easy' | 'medium' | 'hard';
    estimatedMinutes: number;
    topics: string[];
    definitions: string[];
    formulas: string[];
    keyConcepts: string[];
    examples: string[];
    diagramRefs: string[];
    potentialQuestions: string[];
  }>;
  chunks: Array<{
    chunkIndex: number;
    pageStart: number;
    pageEnd: number;
    chapterTitle: string;
    content: string;
  }>;
}): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/student/books', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    emitDbChanged('all');
    return;
  }

  const { userId, bookId } = params;
  try {
    await setDoc(doc(db, 'books', bookId), {
      id: bookId,
      userId,
      uploaderName: clampStr(params.uploaderName, 120) || 'Student',
      uploaderEmail: clampStr(params.uploaderEmail, 254),
      title: clampStr(params.title, 200) || 'Untitled Textbook',
      subject: clampStr(params.subject, 100) || 'General Studies',
      author: clampStr(params.author, 120),
      educationLevel: clampStr(params.educationLevel, 60),
      totalPages: Math.min(10000, Math.max(1, Math.round(params.totalPages))),
      fileName: clampStr(params.fileName, 200) || 'document.pdf',
      fileSizeBytes: Math.min(104857600, Math.max(1, Math.round(params.fileSizeBytes))),
      processingStatus: params.requiresReview ? 'needs_review' : 'ready',
      requiresReview: params.requiresReview,
      summary: clampStr(params.summary, 4000),
      chapterCount: params.chapters.length,
      completedChaptersCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    params.chapters.slice(0, 80).forEach((ch, idx) => {
      const chapterId = makeId('ch');
      batch.set(doc(db, 'books', bookId, 'chapters', chapterId), {
        id: chapterId,
        userId,
        bookId,
        chapterNumber: Math.max(1, Math.min(500, ch.chapterNumber || idx + 1)),
        title: clampStr(ch.title, 200) || `Chapter ${idx + 1}`,
        pageRange: clampStr(ch.pageRange, 40),
        difficulty: ['easy', 'medium', 'hard'].includes(ch.difficulty) ? ch.difficulty : 'medium',
        estimatedMinutes: Math.min(1200, Math.max(15, Math.round(ch.estimatedMinutes || 60))),
        completed: false,
        confidenceLevel: 3,
        topics: clampStrList(ch.topics, 40, 200),
        definitions: clampStrList(ch.definitions, 40, 400),
        formulas: clampStrList(ch.formulas, 40, 300),
        keyConcepts: clampStrList(ch.keyConcepts, 40, 300),
        examples: clampStrList(ch.examples, 30, 400),
        diagramRefs: clampStrList(ch.diagramRefs, 30, 200),
        potentialQuestions: clampStrList(ch.potentialQuestions, 30, 350),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    params.chunks.slice(0, 40).forEach((chunk) => {
      const chunkId = makeId('chk');
      batch.set(doc(db, 'books', bookId, 'chunks', chunkId), {
        id: chunkId,
        userId,
        bookId,
        chunkIndex: chunk.chunkIndex,
        pageStart: Math.max(1, chunk.pageStart),
        pageEnd: Math.max(1, chunk.pageEnd),
        chapterTitle: clampStr(chunk.chapterTitle, 200),
        content: clampStr(chunk.content, 32000) || 'No text extracted.',
        createdAt: serverTimestamp(),
      });
    });

    await batch.commit();
    await logActivity(userId, 'book_uploaded', `Uploaded ${clampStr(params.title, 180)}`, params.subject, 0);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `books/${bookId}`);
  }
}

export async function updateBookMetadata(
  bookId: string,
  updates: { title: string; subject: string; author: string; educationLevel: string }
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/books/${encodeURIComponent(bookId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    emitDbChanged('all');
    return;
  }

  try {
    await updateDoc(doc(db, 'books', bookId), {
      title: clampStr(updates.title, 200),
      subject: clampStr(updates.subject, 100),
      author: clampStr(updates.author, 120),
      educationLevel: clampStr(updates.educationLevel, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}`);
  }
}

export async function deleteBookAndSubcollections(
  userId: string,
  bookId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    const endpoint = adminSessionToken
      ? `/api/db/admin/books/${encodeURIComponent(bookId)}`
      : `/api/db/student/books/${encodeURIComponent(bookId)}`;
    await dbApiFetch(endpoint, { method: 'DELETE', adminSessionToken });
    emitDbChanged('all');
    return;
  }

  try {
    const chSnap = await getDocs(
      query(collection(db, 'books', bookId, 'chapters'), where('userId', '==', userId))
    );
    const chkSnap = await getDocs(
      query(collection(db, 'books', bookId, 'chunks'), where('userId', '==', userId))
    );
    const batch = writeBatch(db);
    chSnap.docs.forEach((d) => batch.delete(d.ref));
    chkSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'books', bookId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `books/${bookId}`);
  }
}

export async function fetchBookChapters(
  userId: string,
  bookId: string,
  adminSessionToken?: string | null
): Promise<BookChapter[]> {
  if ((await getDbProvider()) === 'supabase') {
    const endpoint = adminSessionToken
      ? `/api/db/admin/books/${encodeURIComponent(bookId)}/chapters`
      : `/api/db/student/books/${encodeURIComponent(bookId)}/chapters`;
    const res = await dbApiFetch<{ chapters: BookChapter[] }>(endpoint, { adminSessionToken });
    return res.chapters || [];
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'books', bookId, 'chapters'), where('userId', '==', userId))
    );
    return snap.docs
      .map((d) => d.data() as BookChapter)
      .sort((a, b) => a.chapterNumber - b.chapterNumber);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `books/${bookId}/chapters`);
  }
}

export async function fetchBookChunks(userId: string, bookId: string): Promise<DocumentChunk[]> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ chunks: DocumentChunk[] }>(
      `/api/db/student/books/${encodeURIComponent(bookId)}/chunks`
    );
    return res.chunks || [];
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'books', bookId, 'chunks'), where('userId', '==', userId))
    );
    return snap.docs
      .map((d) => d.data() as DocumentChunk)
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `books/${bookId}/chunks`);
  }
}

export async function toggleChapterCompletion(
  bookId: string,
  chapterId: string,
  completed: boolean,
  confidenceLevel: number,
  allChaptersCount: number,
  newCompletedCount: number
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(
      `/api/db/student/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}/completion`,
      {
        method: 'PATCH',
        body: JSON.stringify({ completed, confidenceLevel, allChaptersCount, newCompletedCount }),
      }
    );
    emitDbChanged('student');
    return;
  }

  try {
    await updateDoc(doc(db, 'books', bookId, 'chapters', chapterId), {
      completed,
      confidenceLevel: Math.min(5, Math.max(1, Math.round(confidenceLevel))),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'books', bookId), {
      processingStatus: 'ready',
      requiresReview: false,
      summary: '',
      chapterCount: allChaptersCount,
      completedChaptersCount: Math.max(0, newCompletedCount),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}/chapters/${chapterId}`);
  }
}

export async function updateChapterDetails(
  bookId: string,
  chapterId: string,
  chapter: Pick<
    BookChapter,
    | 'chapterNumber'
    | 'title'
    | 'pageRange'
    | 'difficulty'
    | 'estimatedMinutes'
    | 'topics'
    | 'definitions'
    | 'formulas'
    | 'keyConcepts'
    | 'examples'
    | 'diagramRefs'
    | 'potentialQuestions'
  >
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(
      `/api/db/student/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(chapter),
      }
    );
    emitDbChanged('student');
    return;
  }

  try {
    await updateDoc(doc(db, 'books', bookId, 'chapters', chapterId), {
      chapterNumber: Math.max(1, chapter.chapterNumber),
      title: clampStr(chapter.title, 200),
      pageRange: clampStr(chapter.pageRange, 40),
      difficulty: chapter.difficulty,
      estimatedMinutes: Math.min(1200, Math.max(10, chapter.estimatedMinutes)),
      topics: clampStrList(chapter.topics, 40, 200),
      definitions: clampStrList(chapter.definitions, 40, 400),
      formulas: clampStrList(chapter.formulas, 40, 300),
      keyConcepts: clampStrList(chapter.keyConcepts, 40, 300),
      examples: clampStrList(chapter.examples, 30, 400),
      diagramRefs: clampStrList(chapter.diagramRefs, 30, 200),
      potentialQuestions: clampStrList(chapter.potentialQuestions, 30, 350),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `books/${bookId}/chapters/${chapterId}`);
  }
}

// --- Availability ---
export const DEFAULT_WEEKLY_SLOTS: Record<DayOfWeek, Array<{ start: string; end: string }>> = {
  Monday: [{ start: '16:00', end: '19:00' }],
  Tuesday: [{ start: '17:00', end: '20:00' }],
  Wednesday: [{ start: '16:00', end: '18:00' }],
  Thursday: [{ start: '17:00', end: '20:00' }],
  Friday: [],
  Saturday: [{ start: '10:00', end: '13:00' }],
  Sunday: [{ start: '14:00', end: '18:00' }],
};

export function subscribeAvailability(
  userId: string,
  onData: (avail: AvailabilityProfile | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'availability', userId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as AvailabilityProfile) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `availability/${userId}`)
  );
}

export async function saveAvailability(
  userId: string,
  data: Omit<AvailabilityProfile, 'userId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/student/availability', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    emitDbChanged('student');
    return;
  }

  const path = `availability/${userId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'availability', userId), {
        userId,
        weeklySlots: data.weeklySlots,
        schoolHoursStart: clampStr(data.schoolHoursStart, 10),
        schoolHoursEnd: clampStr(data.schoolHoursEnd, 10),
        sleepStart: clampStr(data.sleepStart, 10),
        sleepEnd: clampStr(data.sleepEnd, 10),
        preferredStudyDurationMin: Math.min(240, Math.max(15, data.preferredStudyDurationMin)),
        breakDurationMin: Math.min(60, Math.max(5, data.breakDurationMin)),
        maxDailyStudyHours: Math.min(16, Math.max(1, data.maxDailyStudyHours)),
        preferredStudyTime: data.preferredStudyTime,
        weeklyHolidays: clampStrList(data.weeklyHolidays, 7, 20),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'availability', userId), {
        weeklySlots: data.weeklySlots,
        schoolHoursStart: clampStr(data.schoolHoursStart, 10),
        schoolHoursEnd: clampStr(data.schoolHoursEnd, 10),
        sleepStart: clampStr(data.sleepStart, 10),
        sleepEnd: clampStr(data.sleepEnd, 10),
        preferredStudyDurationMin: Math.min(240, Math.max(15, data.preferredStudyDurationMin)),
        breakDurationMin: Math.min(60, Math.max(5, data.breakDurationMin)),
        maxDailyStudyHours: Math.min(16, Math.max(1, data.maxDailyStudyHours)),
        preferredStudyTime: data.preferredStudyTime,
        weeklyHolidays: clampStrList(data.weeklyHolidays, 7, 20),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

// --- Examinations ---
export function subscribeExaminations(
  userId: string,
  onData: (exams: Examination[]) => void
): Unsubscribe {
  const q = query(collection(db, 'examinations'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Examination)
        .sort((a, b) => a.examDate.localeCompare(b.examDate));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'examinations')
  );
}

export async function createExamination(
  userId: string,
  exam: Omit<Examination, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/student/examinations', {
      method: 'POST',
      body: JSON.stringify(exam),
    });
    emitDbChanged('student');
    return res.id;
  }

  const id = makeId('exam');
  try {
    await setDoc(doc(db, 'examinations', id), {
      id,
      userId,
      title: clampStr(exam.title, 200),
      subject: clampStr(exam.subject, 100),
      examDate: clampStr(exam.examDate, 20),
      bookId: clampStr(exam.bookId, 128),
      bookTitle: clampStr(exam.bookTitle, 200),
      includedChapterIds: clampStrList(exam.includedChapterIds, 50, 128),
      includedChapterTitles: clampStrList(exam.includedChapterTitles, 50, 200),
      priority: exam.priority,
      notes: clampStr(exam.notes, 1500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(userId, 'exam_added', `Added exam: ${clampStr(exam.title, 180)}`, exam.subject, 0);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `examinations/${id}`);
  }
}

export async function deleteExamination(examId: string): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/examinations/${encodeURIComponent(examId)}`, {
      method: 'DELETE',
    });
    emitDbChanged('student');
    return;
  }

  try {
    await deleteDoc(doc(db, 'examinations', examId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `examinations/${examId}`);
  }
}

// --- Timetables & Study Sessions ---
export function subscribeTimetables(
  userId: string,
  onData: (list: Timetable[]) => void
): Unsubscribe {
  const q = query(collection(db, 'timetables'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Timetable));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'timetables')
  );
}

export function subscribeStudySessions(
  userId: string,
  onData: (list: StudySession[]) => void
): Unsubscribe {
  const q = query(collection(db, 'studySessions'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as StudySession)
        .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'studySessions')
  );
}

export async function saveGeneratedTimetable(params: {
  userId: string;
  title: string;
  weekStartDate: string;
  feasible: boolean;
  conflictExplanation: string;
  recommendations: string[];
  sessions: Array<{
    dayOfWeek: string;
    date: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    sessionType: 'study' | 'break' | 'revision' | 'practice';
    subject: string;
    bookId: string;
    bookTitle: string;
    chapterId: string;
    chapterTitle: string;
    topic: string;
    priority: 'high' | 'medium' | 'low';
    notes: string;
  }>;
}): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/student/timetables', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    emitDbChanged('student');
    return res.id;
  }

  const { userId } = params;
  const timetableId = makeId('tt');
  const totalPlannedMinutes = params.sessions
    .filter((s) => s.sessionType !== 'break')
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  try {
    const existingSessSnap = await getDocs(
      query(collection(db, 'studySessions'), where('userId', '==', userId))
    );
    const cleanupBatch = writeBatch(db);
    existingSessSnap.docs.forEach((d) => {
      const data = d.data() as StudySession;
      if (data.status === 'planned') {
        cleanupBatch.delete(d.ref);
      }
    });
    await cleanupBatch.commit();

    await setDoc(doc(db, 'timetables', timetableId), {
      id: timetableId,
      userId,
      title: clampStr(params.title, 200),
      weekStartDate: clampStr(params.weekStartDate, 20),
      feasible: params.feasible,
      conflictExplanation: clampStr(params.conflictExplanation, 3000),
      recommendations: clampStrList(params.recommendations, 20, 300),
      totalPlannedMinutes: Math.min(10000, Math.max(0, totalPlannedMinutes)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    params.sessions.slice(0, 80).forEach((s) => {
      const sessionId = makeId('sess');
      batch.set(doc(db, 'studySessions', sessionId), {
        id: sessionId,
        userId,
        timetableId,
        dayOfWeek: clampStr(s.dayOfWeek, 20),
        date: clampStr(s.date, 20),
        startTime: clampStr(s.startTime, 10),
        endTime: clampStr(s.endTime, 10),
        durationMinutes: Math.min(480, Math.max(5, Math.round(s.durationMinutes))),
        sessionType: s.sessionType,
        subject: clampStr(s.subject, 100) || 'Break',
        bookId: clampStr(s.bookId, 128),
        bookTitle: clampStr(s.bookTitle, 200),
        chapterId: clampStr(s.chapterId, 128),
        chapterTitle: clampStr(s.chapterTitle, 200),
        topic: clampStr(s.topic, 250),
        priority: s.priority,
        status: 'planned',
        notes: clampStr(s.notes, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();

    await logActivity(userId, 'timetable_generated', `Generated ${params.title}`, 'Study Plan', 0);
    return timetableId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `timetables/${timetableId}`);
  }
}

export async function updateSessionStatus(
  userId: string,
  session: StudySession,
  status: StudySession['status'],
  notes?: string
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/sessions/${encodeURIComponent(session.id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        notes: notes ?? session.notes,
        sessionType: session.sessionType,
        subject: session.subject,
        chapterTitle: session.chapterTitle,
        topic: session.topic,
        durationMinutes: session.durationMinutes,
      }),
    });
    emitDbChanged('student');
    return;
  }

  try {
    await updateDoc(doc(db, 'studySessions', session.id), {
      status,
      notes: clampStr(notes ?? session.notes, 1000),
      updatedAt: serverTimestamp(),
    });
    if (status === 'completed' && session.sessionType !== 'break') {
      await logActivity(
        userId,
        'session_completed',
        `Completed ${session.subject}: ${session.chapterTitle || session.topic}`,
        session.subject,
        session.durationMinutes
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `studySessions/${session.id}`);
  }
}

export async function updateSessionSchedule(
  sessionId: string,
  updates: Pick<
    StudySession,
    | 'dayOfWeek'
    | 'date'
    | 'startTime'
    | 'endTime'
    | 'durationMinutes'
    | 'sessionType'
    | 'subject'
    | 'bookId'
    | 'bookTitle'
    | 'chapterId'
    | 'chapterTitle'
    | 'topic'
    | 'priority'
    | 'status'
    | 'notes'
  >
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    emitDbChanged('student');
    return;
  }

  try {
    await updateDoc(doc(db, 'studySessions', sessionId), {
      dayOfWeek: clampStr(updates.dayOfWeek, 20),
      date: clampStr(updates.date, 20),
      startTime: clampStr(updates.startTime, 10),
      endTime: clampStr(updates.endTime, 10),
      durationMinutes: Math.min(480, Math.max(5, Math.round(updates.durationMinutes))),
      sessionType: updates.sessionType,
      subject: clampStr(updates.subject, 100),
      bookId: clampStr(updates.bookId, 128),
      bookTitle: clampStr(updates.bookTitle, 200),
      chapterId: clampStr(updates.chapterId, 128),
      chapterTitle: clampStr(updates.chapterTitle, 200),
      topic: clampStr(updates.topic, 250),
      priority: updates.priority,
      status: updates.status,
      notes: clampStr(updates.notes, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `studySessions/${sessionId}`);
  }
}

export async function deleteStudySession(sessionId: string): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
    emitDbChanged('student');
    return;
  }

  try {
    await deleteDoc(doc(db, 'studySessions', sessionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `studySessions/${sessionId}`);
  }
}

// --- Quizzes ---
export function subscribeQuizzes(userId: string, onData: (list: Quiz[]) => void): Unsubscribe {
  const q = query(collection(db, 'quizzes'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Quiz));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'quizzes')
  );
}

export async function createQuizRecord(
  userId: string,
  quiz: Omit<Quiz, 'id' | 'userId' | 'answers' | 'score' | 'percentage' | 'weakTopics' | 'recommendations' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/student/quizzes', {
      method: 'POST',
      body: JSON.stringify(quiz),
    });
    emitDbChanged('all');
    return res.id;
  }

  const id = makeId('quiz');
  try {
    await setDoc(doc(db, 'quizzes', id), {
      id,
      userId,
      subject: clampStr(quiz.subject, 100),
      bookId: clampStr(quiz.bookId, 128),
      bookTitle: clampStr(quiz.bookTitle, 200),
      chapterId: clampStr(quiz.chapterId, 128),
      chapterTitle: clampStr(quiz.chapterTitle, 200),
      topic: clampStr(quiz.topic, 200),
      difficulty: quiz.difficulty,
      questionCount: quiz.questions.length,
      timedMinutes: Math.min(180, Math.max(0, quiz.timedMinutes)),
      questions: quiz.questions.slice(0, 30),
      answers: [],
      score: 0,
      totalQuestions: quiz.questions.length,
      percentage: 0,
      weakTopics: [],
      recommendations: [],
      status: 'ready',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quizzes/${id}`);
  }
}

export async function submitQuizAttempt(
  userId: string,
  quiz: Quiz,
  answers: Quiz['answers'],
  score: number,
  percentage: number,
  weakTopics: string[],
  recommendations: string[]
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/quizzes/${encodeURIComponent(quiz.id)}/attempt`, {
      method: 'PATCH',
      body: JSON.stringify({
        answers,
        score,
        percentage,
        weakTopics,
        recommendations,
        subject: quiz.subject,
        totalQuestions: quiz.totalQuestions,
      }),
    });
    emitDbChanged('all');
    return;
  }

  try {
    await updateDoc(doc(db, 'quizzes', quiz.id), {
      answers: answers.slice(0, 30),
      score,
      percentage,
      weakTopics: clampStrList(weakTopics, 20, 200),
      recommendations: clampStrList(recommendations, 20, 300),
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
    await logActivity(
      userId,
      'quiz_completed',
      `Scored ${score}/${quiz.totalQuestions} (${Math.round(percentage)}%) in ${quiz.subject}`,
      quiz.subject,
      Math.max(5, quiz.totalQuestions * 2)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quizzes/${quiz.id}`);
  }
}

// --- Notes & Test Prep ---
export function subscribeNotes(userId: string, onData: (list: Note[]) => void): Unsubscribe {
  const q = query(collection(db, 'notes'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Note));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'notes')
  );
}

export async function createNoteRecord(
  userId: string,
  note: Omit<Note, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/student/notes', {
      method: 'POST',
      body: JSON.stringify(note),
    });
    emitDbChanged('student');
    return res.id;
  }

  const id = makeId('note');
  try {
    await setDoc(doc(db, 'notes', id), {
      id,
      userId,
      noteType: note.noteType,
      subject: clampStr(note.subject, 100),
      bookId: clampStr(note.bookId, 128),
      bookTitle: clampStr(note.bookTitle, 200),
      chapterId: clampStr(note.chapterId, 128),
      chapterTitle: clampStr(note.chapterTitle, 200),
      title: clampStr(note.title, 200),
      learningLevel: clampStr(note.learningLevel, 60),
      language: clampStr(note.language, 40),
      examFocused: Boolean(note.examFocused),
      contentMarkdown: clampStr(note.contentMarkdown, 48000) || 'Empty note.',
      definitions: clampStrList(note.definitions, 40, 400),
      formulas: clampStrList(note.formulas, 40, 300),
      importantQuestions: clampStrList(note.importantQuestions, 40, 350),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(userId, 'note_generated', `Created note: ${clampStr(note.title, 180)}`, note.subject, 10);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notes/${id}`);
  }
}

export async function updateNoteContent(
  noteId: string,
  updates: Pick<Note, 'title' | 'contentMarkdown' | 'definitions' | 'formulas' | 'importantQuestions'>
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/notes/${encodeURIComponent(noteId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    emitDbChanged('student');
    return;
  }

  try {
    await updateDoc(doc(db, 'notes', noteId), {
      title: clampStr(updates.title, 200),
      contentMarkdown: clampStr(updates.contentMarkdown, 48000) || 'Empty note.',
      definitions: clampStrList(updates.definitions, 40, 400),
      formulas: clampStrList(updates.formulas, 40, 300),
      importantQuestions: clampStrList(updates.importantQuestions, 40, 350),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notes/${noteId}`);
  }
}

export async function deleteNoteRecord(noteId: string): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
    });
    emitDbChanged('student');
    return;
  }

  try {
    await deleteDoc(doc(db, 'notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notes/${noteId}`);
  }
}

// --- Spaced Repetition Revision Tasks ---
export function subscribeRevisionTasks(
  userId: string,
  onData: (list: RevisionTask[]) => void
): Unsubscribe {
  const q = query(collection(db, 'revisionTasks'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as RevisionTask)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'revisionTasks')
  );
}

export function computeNextRevisionInterval(
  stage: number,
  difficulty: 'easy' | 'medium' | 'hard',
  lastQuizScore: number,
  confidence: number
): number {
  const baseIntervals = [1, 3, 7, 14, 28, 45];
  let days = baseIntervals[Math.min(stage - 1, baseIntervals.length - 1)] ?? 1;
  if (lastQuizScore > 0 && lastQuizScore < 65) {
    days = Math.max(1, Math.floor(days * 0.6));
  } else if (difficulty === 'hard' || confidence <= 2) {
    days = Math.max(1, Math.floor(days * 0.75));
  } else if (difficulty === 'easy' && lastQuizScore >= 85 && confidence >= 4) {
    days = Math.min(60, Math.ceil(days * 1.25));
  }
  return Math.max(1, Math.min(60, days));
}

export async function createRevisionTask(
  userId: string,
  task: Omit<RevisionTask, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/student/revision-tasks', {
      method: 'POST',
      body: JSON.stringify(task),
    });
    emitDbChanged('student');
    return res.id;
  }

  const id = makeId('rev');
  try {
    await setDoc(doc(db, 'revisionTasks', id), {
      id,
      userId,
      bookId: clampStr(task.bookId, 128),
      bookTitle: clampStr(task.bookTitle, 200),
      chapterId: clampStr(task.chapterId, 128),
      chapterTitle: clampStr(task.chapterTitle, 200),
      subject: clampStr(task.subject, 100),
      stage: Math.min(6, Math.max(1, task.stage)),
      intervalDays: Math.min(60, Math.max(1, task.intervalDays)),
      dueDate: clampStr(task.dueDate, 20),
      difficulty: task.difficulty,
      lastQuizScore: Math.min(100, Math.max(0, task.lastQuizScore)),
      confidence: Math.min(5, Math.max(1, task.confidence)),
      status: task.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `revisionTasks/${id}`);
  }
}

export async function completeRevisionAndScheduleNext(
  userId: string,
  task: RevisionTask,
  newConfidence: number
): Promise<void> {
  let nextTask: { stage: number; intervalDays: number; dueDate: string } | null = null;
  if (task.stage < 6) {
    const nextStage = task.stage + 1;
    const intervalDays = computeNextRevisionInterval(
      nextStage,
      task.difficulty,
      task.lastQuizScore,
      newConfidence
    );
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + intervalDays);
    nextTask = {
      stage: nextStage,
      intervalDays,
      dueDate: nextDate.toISOString().slice(0, 10),
    };
  }

  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/revision-tasks/${encodeURIComponent(task.id)}/complete`, {
      method: 'POST',
      body: JSON.stringify({ newConfidence, nextTask }),
    });
    emitDbChanged('student');
    return;
  }

  try {
    await updateDoc(doc(db, 'revisionTasks', task.id), {
      confidence: Math.min(5, Math.max(1, newConfidence)),
      status: 'completed',
      updatedAt: serverTimestamp(),
    });

    await logActivity(
      userId,
      'revision_completed',
      `Completed Stage ${task.stage} revision: ${task.chapterTitle}`,
      task.subject,
      25
    );

    if (nextTask) {
      await createRevisionTask(userId, {
        bookId: task.bookId,
        bookTitle: task.bookTitle,
        chapterId: task.chapterId,
        chapterTitle: task.chapterTitle,
        subject: task.subject,
        stage: nextTask.stage,
        intervalDays: nextTask.intervalDays,
        dueDate: nextTask.dueDate,
        difficulty: task.difficulty,
        lastQuizScore: task.lastQuizScore,
        confidence: newConfidence,
        status: 'pending',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `revisionTasks/${task.id}`);
  }
}

// --- Assistant Messages ---
export function subscribeAssistantMessages(
  userId: string,
  onData: (list: AssistantMessage[]) => void
): Unsubscribe {
  const q = query(collection(db, 'assistantMessages'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as AssistantMessage);
      list.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return ta - tb;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'assistantMessages')
  );
}

export async function saveAssistantMessage(
  userId: string,
  msg: Omit<AssistantMessage, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/student/assistant-messages', {
      method: 'POST',
      body: JSON.stringify(msg),
    });
    emitDbChanged('student');
    return res.id;
  }

  const id = makeId('msg');
  try {
    await setDoc(doc(db, 'assistantMessages', id), {
      id,
      userId,
      bookId: clampStr(msg.bookId, 128),
      bookTitle: clampStr(msg.bookTitle, 200),
      role: msg.role,
      content: clampStr(msg.content, 16000) || ' ',
      citations: clampStrList(msg.citations, 15, 250),
      generalKnowledgeNote: clampStr(msg.generalKnowledgeNote, 500),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `assistantMessages/${id}`);
  }
}

// --- Activity Logs Subscription ---
export function subscribeActivityLogs(
  userId: string,
  onData: (list: ActivityLog[]) => void
): Unsubscribe {
  const q = query(collection(db, 'activityLogs'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ActivityLog);
      list.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
  );
}

// --- Exam Papers (AI-Generated Assessments) ---
export function subscribeExamPapers(
  userId: string,
  onData: (papers: ExamPaper[]) => void
): Unsubscribe {
  const q = query(collection(db, 'examPapers'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ExamPaper);
      list.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'examPapers')
  );
}

export async function createExamPaper(
  userId: string,
  authorName: string,
  paper: Omit<ExamPaper, 'id' | 'userId' | 'authorName' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/student/exam-papers', {
      method: 'POST',
      body: JSON.stringify({ ...paper, authorName }),
    });
    emitDbChanged('all');
    return res.id;
  }

  const id = makeId('paper');
  try {
    await setDoc(doc(db, 'examPapers', id), {
      id,
      userId,
      authorName: clampStr(authorName, 120) || 'Student',
      title: clampStr(paper.title, 200) || `${paper.subject} Exam Paper`,
      institution: clampStr(paper.institution, 160),
      subject: clampStr(paper.subject, 100) || 'General Studies',
      bookId: clampStr(paper.bookId, 128),
      bookTitle: clampStr(paper.bookTitle, 200),
      chapterTitles: clampStrList(paper.chapterTitles, 40, 200),
      customPrompt: clampStr(paper.customPrompt, 1500),
      difficulty: paper.difficulty,
      durationMinutes: Math.min(360, Math.max(5, Math.round(paper.durationMinutes))),
      totalMarks: Math.min(500, Math.max(1, Math.round(paper.totalMarks))),
      instructions: clampStr(paper.instructions, 1500),
      mcqs: (paper.mcqs ?? []).slice(0, 40),
      shortQuestions: (paper.shortQuestions ?? []).slice(0, 30),
      longQuestions: (paper.longQuestions ?? []).slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(
      userId,
      'paper_generated',
      `Generated exam paper: ${clampStr(paper.title, 180)}`,
      paper.subject,
      0
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `examPapers/${id}`);
  }
}

export async function updateExamPaperMeta(
  paperId: string,
  updates: { title: string; institution: string; instructions: string }
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/student/exam-papers/${encodeURIComponent(paperId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    emitDbChanged('all');
    return;
  }

  try {
    await updateDoc(doc(db, 'examPapers', paperId), {
      title: clampStr(updates.title, 200) || 'Exam Paper',
      institution: clampStr(updates.institution, 160),
      instructions: clampStr(updates.instructions, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `examPapers/${paperId}`);
  }
}

export async function deleteExamPaper(
  paperId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    const endpoint = adminSessionToken
      ? `/api/db/admin/exam-papers/${encodeURIComponent(paperId)}`
      : `/api/db/student/exam-papers/${encodeURIComponent(paperId)}`;
    await dbApiFetch(endpoint, { method: 'DELETE', adminSessionToken });
    emitDbChanged('all');
    return;
  }

  try {
    await deleteDoc(doc(db, 'examPapers', paperId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `examPapers/${paperId}`);
  }
}

// --- Admin Operations ---
export function subscribeManagedAccounts(
  onData: (accounts: ManagedAccount[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'managedAccounts'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ManagedAccount);
      list.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'managedAccounts')
  );
}

export async function createManagedAccount(
  createdBy: string,
  data: Omit<ManagedAccount, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  adminSessionToken?: string | null
): Promise<string> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ id: string }>('/api/db/admin/managed-accounts', {
      method: 'POST',
      body: JSON.stringify(data),
      adminSessionToken,
    });
    emitDbChanged('admin');
    return res.id;
  }

  const id = makeId('acc');
  try {
    await setDoc(doc(db, 'managedAccounts', id), {
      id,
      fullName: clampStr(data.fullName, 120) || 'Person',
      email: clampStr(data.email, 254),
      studentCode: clampStr(data.studentCode, 40),
      accessKey: clampStr(data.accessKey, 64),
      role: data.role,
      educationLevel: clampStr(data.educationLevel, 60),
      gradeOrClass: clampStr(data.gradeOrClass, 60),
      subjects: clampStrList(data.subjects, 20, 80),
      status: data.status,
      notes: clampStr(data.notes, 500),
      lastSeenAt: clampStr(data.lastSeenAt, 40),
      createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `managedAccounts/${id}`);
  }
}

export async function updateManagedAccount(
  accountId: string,
  updates: Omit<ManagedAccount, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/managed-accounts/${encodeURIComponent(accountId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
      adminSessionToken,
    });
    emitDbChanged('admin');
    return;
  }

  try {
    await updateDoc(doc(db, 'managedAccounts', accountId), {
      fullName: clampStr(updates.fullName, 120) || 'Person',
      email: clampStr(updates.email, 254),
      studentCode: clampStr(updates.studentCode, 40),
      accessKey: clampStr(updates.accessKey, 64),
      role: updates.role,
      educationLevel: clampStr(updates.educationLevel, 60),
      gradeOrClass: clampStr(updates.gradeOrClass, 60),
      subjects: clampStrList(updates.subjects, 20, 80),
      status: updates.status,
      notes: clampStr(updates.notes, 500),
      lastSeenAt: clampStr(updates.lastSeenAt, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `managedAccounts/${accountId}`);
  }
}

export async function deleteManagedAccount(
  accountId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/managed-accounts/${encodeURIComponent(accountId)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('admin');
    return;
  }

  try {
    await deleteDoc(doc(db, 'managedAccounts', accountId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `managedAccounts/${accountId}`);
  }
}

export function subscribeAllUsersAdmin(onData: (users: UserProfile[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserProfile);
      list.sort((a, b) => {
        const ta = (a.lastLoginAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.lastLoginAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'users')
  );
}

export async function fetchBookById(bookId: string): Promise<Book | null> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ book: Book | null }>(
      `/api/db/student/books/${encodeURIComponent(bookId)}`
    );
    return res.book;
  }

  try {
    const snap = await getDoc(doc(db, 'books', bookId));
    return snap.exists() ? (snap.data() as Book) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `books/${bookId}`);
  }
}

export async function updateUserAccountAdmin(
  uid: string,
  updates: {
    role: 'student' | 'admin';
    accountStatus: 'active' | 'suspended';
    fullName?: string;
    educationLevel?: string;
    gradeOrClass?: string;
    dailyStudyTargetHours?: number;
    subjects?: string[];
    onboardingCompleted?: boolean;
    loginCount?: number;
    lastLoginAt?: unknown;
  },
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/users/${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        role: updates.role,
        accountStatus: updates.accountStatus,
        ...(updates.fullName !== undefined ? { fullName: updates.fullName } : {}),
        ...(updates.educationLevel !== undefined ? { educationLevel: updates.educationLevel } : {}),
        ...(updates.gradeOrClass !== undefined ? { gradeOrClass: updates.gradeOrClass } : {}),
        ...(updates.dailyStudyTargetHours !== undefined
          ? { dailyStudyTargetHours: updates.dailyStudyTargetHours }
          : {}),
        ...(updates.subjects !== undefined ? { subjects: updates.subjects } : {}),
        ...(updates.onboardingCompleted !== undefined
          ? { onboardingCompleted: updates.onboardingCompleted }
          : {}),
      }),
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      role: updates.role,
      accountStatus: updates.accountStatus,
      ...(updates.fullName !== undefined ? { fullName: clampStr(updates.fullName, 120) } : {}),
      ...(updates.educationLevel !== undefined
        ? { educationLevel: clampStr(updates.educationLevel, 60) }
        : {}),
      ...(updates.gradeOrClass !== undefined ? { gradeOrClass: clampStr(updates.gradeOrClass, 60) } : {}),
      ...(updates.dailyStudyTargetHours !== undefined
        ? { dailyStudyTargetHours: updates.dailyStudyTargetHours }
        : {}),
      ...(updates.subjects !== undefined ? { subjects: clampStrList(updates.subjects, 20, 80) } : {}),
      ...(updates.onboardingCompleted !== undefined
        ? { onboardingCompleted: updates.onboardingCompleted }
        : {}),
      loginCount: typeof updates.loginCount === 'number' ? updates.loginCount : 1,
      lastLoginAt: updates.lastLoginAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function deleteUserAdmin(
  uid: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/users/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('admin');
    return;
  }
  await deleteDoc(doc(db, 'users', uid));
}

export async function bulkCreateManagedAccounts(
  accounts: Array<Omit<ManagedAccount, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  adminSessionToken?: string | null
): Promise<number> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ inserted: number }>('/api/db/admin/managed-accounts/bulk', {
      method: 'POST',
      body: JSON.stringify({ accounts }),
      adminSessionToken,
    });
    emitDbChanged('admin');
    return res.inserted;
  }

  for (const acc of accounts) {
    await createManagedAccount('admin-vault', acc, adminSessionToken);
  }
  return accounts.length;
}

export async function bulkUpdateManagedAccountsStatus(
  ids: string[],
  status: 'active' | 'pending' | 'suspended',
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/admin/managed-accounts/bulk-status', {
      method: 'PATCH',
      body: JSON.stringify({ ids, status }),
      adminSessionToken,
    });
    emitDbChanged('admin');
    return;
  }
  const batch = writeBatch(db);
  ids.forEach((id) => batch.update(doc(db, 'managedAccounts', id), { status, updatedAt: serverTimestamp() }));
  await batch.commit();
}

export async function bulkDeleteManagedAccounts(
  ids: string[],
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/admin/managed-accounts/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
      adminSessionToken,
    });
    emitDbChanged('admin');
    return;
  }
  const batch = writeBatch(db);
  ids.forEach((id) => batch.delete(doc(db, 'managedAccounts', id)));
  await batch.commit();
}

export async function fetchBookChunksAdmin(
  userId: string,
  bookId: string,
  adminSessionToken?: string | null
): Promise<DocumentChunk[]> {
  if ((await getDbProvider()) === 'supabase') {
    const res = await dbApiFetch<{ chunks: DocumentChunk[] }>(
      `/api/db/admin/books/${encodeURIComponent(bookId)}/chunks`,
      { adminSessionToken }
    );
    return res.chunks || [];
  }
  return fetchBookChunks(userId, bookId);
}

export async function updateBookAdmin(
  bookId: string,
  updates: {
    title: string;
    subject: string;
    author: string;
    educationLevel: string;
    processingStatus: Book['processingStatus'];
    requiresReview?: boolean;
    summary: string;
  },
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/books/${encodeURIComponent(bookId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await updateDoc(doc(db, 'books', bookId), {
    title: clampStr(updates.title, 200),
    subject: clampStr(updates.subject, 100),
    author: clampStr(updates.author, 120),
    educationLevel: clampStr(updates.educationLevel, 60),
    processingStatus: updates.processingStatus,
    requiresReview: updates.requiresReview ?? updates.processingStatus === 'needs_review',
    summary: clampStr(updates.summary, 4000),
    updatedAt: serverTimestamp(),
  });
}

export async function updateChapterAdmin(
  bookId: string,
  chapterId: string,
  updates: {
    title?: string;
    pageRange?: string;
    difficulty?: 'easy' | 'medium' | 'hard';
    estimatedMinutes?: number;
    completed?: boolean;
    topics?: string[];
  },
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(
      `/api/db/admin/books/${encodeURIComponent(bookId)}/chapters/${encodeURIComponent(chapterId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
        adminSessionToken,
      }
    );
    emitDbChanged('all');
    return;
  }
  await updateDoc(doc(db, 'books', bookId, 'chapters', chapterId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function updateExamPaperAdmin(
  paperId: string,
  updates: {
    title: string;
    institution: string;
    subject: string;
    difficulty: 'easy' | 'balanced' | 'hard';
    instructions: string;
  },
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/exam-papers/${encodeURIComponent(paperId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await updateDoc(doc(db, 'examPapers', paperId), {
    title: clampStr(updates.title, 200),
    institution: clampStr(updates.institution, 160),
    subject: clampStr(updates.subject, 100),
    difficulty: updates.difficulty,
    instructions: clampStr(updates.instructions, 1500),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteQuizAdmin(
  quizId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/quizzes/${encodeURIComponent(quizId)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await deleteDoc(doc(db, 'quizzes', quizId));
}

export async function deleteNoteAdmin(
  noteId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/notes/${encodeURIComponent(noteId)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await deleteDoc(doc(db, 'notes', noteId));
}

export async function deleteExaminationAdmin(
  examId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/examinations/${encodeURIComponent(examId)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await deleteDoc(doc(db, 'examinations', examId));
}

export async function updateSessionStatusAdmin(
  sessionId: string,
  status: StudySession['status'],
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await updateDoc(doc(db, 'studySessions', sessionId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSessionAdmin(
  sessionId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await deleteDoc(doc(db, 'studySessions', sessionId));
}

export async function deleteTimetableAdmin(
  timetableId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/timetables/${encodeURIComponent(timetableId)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await deleteDoc(doc(db, 'timetables', timetableId));
}

export async function deleteRevisionTaskAdmin(
  taskId: string,
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch(`/api/db/admin/revision-tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
      adminSessionToken,
    });
    emitDbChanged('all');
    return;
  }
  await deleteDoc(doc(db, 'revisionTasks', taskId));
}

export async function pruneActivityLogsAdmin(
  mode: 'older_than_30d' | 'all',
  adminSessionToken?: string | null
): Promise<void> {
  if ((await getDbProvider()) === 'supabase') {
    await dbApiFetch('/api/db/admin/activity-logs/prune', {
      method: 'POST',
      body: JSON.stringify({ mode }),
      adminSessionToken,
    });
    emitDbChanged('admin');
    return;
  }
  const snap = await getDocs(collection(db, 'activityLogs'));
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

export async function savePlatformSettingsAdmin(
  settings: PlatformSettings,
  adminSessionToken?: string | null
): Promise<{ settings: PlatformSettings; persistedInDb: boolean }> {
  const res = await dbApiFetch<{ settings: PlatformSettings; persistedInDb: boolean }>(
    '/api/db/admin/settings',
    {
      method: 'PUT',
      body: JSON.stringify(settings),
      adminSessionToken,
    }
  );
  emitDbChanged('settings');
  return res;
}

export function subscribeAllBooksAdmin(onData: (books: Book[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'books'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Book);
      list.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'books')
  );
}

export function subscribeAllExamPapersAdmin(onData: (papers: ExamPaper[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'examPapers'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ExamPaper);
      list.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'examPapers')
  );
}

export function subscribeAllQuizzesAdmin(onData: (quizzes: Quiz[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'quizzes'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Quiz);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'quizzes')
  );
}

export function subscribeAllActivityLogsAdmin(onData: (logs: ActivityLog[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'activityLogs'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ActivityLog);
      list.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
  );
}
