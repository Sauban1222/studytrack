import { getActiveAuthToken } from '../lib/apiClient';
import type {
  ActivityLog,
  AssistantMessage,
  AvailabilityProfile,
  Book,
  ExamPaper,
  Examination,
  Flashcard,
  ManagedAccount,
  Note,
  PlatformNotification,
  PlatformSettings,
  Quiz,
  RevisionTask,
  StudySession,
  Timetable,
  UserProfile,
} from '../types/study';

export type DbProvider = 'supabase' | 'firestore';

let cachedProviderPromise: Promise<DbProvider> | null = null;

export function getDbProvider(): Promise<DbProvider> {
  if (!cachedProviderPromise) {
    cachedProviderPromise = fetch('/api/db/status')
      .then(async (res) => {
        if (!res.ok) return 'firestore' as DbProvider;
        const data = (await res.json()) as { provider?: string };
        return data.provider === 'supabase' ? 'supabase' : 'firestore';
      })
      .catch(() => 'firestore' as DbProvider);
  }
  return cachedProviderPromise;
}

export const DB_CHANGED_EVENT = 'studygenius-db-changed';

export function emitDbChanged(scope: 'student' | 'admin' | 'settings' | 'all' = 'all'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DB_CHANGED_EVENT, { detail: { scope } }));
  }
}

export async function dbApiFetch<T>(
  path: string,
  options: RequestInit & { adminSessionToken?: string | null } = {}
): Promise<T> {
  const { adminSessionToken, headers: customHeaders, ...rest } = options;
  const headers: Record<string, string> = {
    ...(customHeaders as Record<string, string> | undefined),
  };
  if (rest.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const activeToken = await getActiveAuthToken();
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }
  if (adminSessionToken) {
    headers['X-Admin-Session'] = adminSessionToken;
  }

  const res = await fetch(path, {
    ...rest,
    headers,
  });

  if (!res.ok) {
    let message = 'Database request failed.';
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) message = errBody.error;
    } catch {
      // Ignore non-JSON error
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export interface StudentBundle {
  profile: UserProfile | null;
  books: Book[];
  availability: AvailabilityProfile | null;
  examinations: Examination[];
  timetables: Timetable[];
  studySessions: StudySession[];
  quizzes: Quiz[];
  notes: Note[];
  examPapers: ExamPaper[];
  revisionTasks: RevisionTask[];
  flashcards?: Flashcard[];
  notifications?: PlatformNotification[];
  assistantMessages: AssistantMessage[];
  activityLogs: ActivityLog[];
}

export interface AdminBundle {
  managedAccounts: ManagedAccount[];
  users: UserProfile[];
  books: Book[];
  examPapers: ExamPaper[];
  quizzes: Quiz[];
  notes: Note[];
  examinations: Examination[];
  timetables: Timetable[];
  studySessions: StudySession[];
  revisionTasks: RevisionTask[];
  assistantMessages: AssistantMessage[];
  activityLogs: ActivityLog[];
  platformSettings: PlatformSettings;
  settingsPersistedInDb?: boolean;
}
