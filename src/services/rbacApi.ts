import { dbApiFetch, emitDbChanged } from './dbClient';
import type {
  AccountStatus,
  AdminAuditLog,
  AdminPermission,
  AiUsageLog,
  BookChapter,
  DocumentChunk,
  Flashcard,
  PasswordResetRequest,
  PlatformNotification,
  UserProfile,
  UserRole,
} from '../types/study';

// --- Student Notifications & Flashcards ---
export async function fetchStudentNotifications(): Promise<PlatformNotification[]> {
  const res = await dbApiFetch<{ notifications: PlatformNotification[] }>('/api/db/student/notifications');
  return res.notifications || [];
}

export async function markStudentNotificationRead(id: string): Promise<void> {
  await dbApiFetch(`/api/db/student/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
  emitDbChanged('student');
}

export async function createFlashcard(payload: {
  bookId?: string;
  bookTitle?: string;
  chapterId?: string;
  chapterTitle?: string;
  subject: string;
  front: string;
  back: string;
  difficulty?: 'easy' | 'medium' | 'hard';
}): Promise<string> {
  const res = await dbApiFetch<{ id: string }>('/api/db/student/flashcards', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  emitDbChanged('student');
  return res.id;
}

export async function updateFlashcard(
  id: string,
  payload: Partial<Pick<Flashcard, 'front' | 'back' | 'mastery' | 'nextReviewDate'>>
): Promise<void> {
  await dbApiFetch(`/api/db/student/flashcards/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  emitDbChanged('student');
}

export async function deleteFlashcard(id: string): Promise<void> {
  await dbApiFetch(`/api/db/student/flashcards/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  emitDbChanged('student');
}

// --- Admin: Student Lifecycle ---
export interface CreateStudentPayload {
  fullName: string;
  email: string;
  phone?: string;
  studentId?: string;
  username?: string;
  temporaryPassword?: string;
  accountStatus?: AccountStatus;
  educationLevel?: string;
  gradeOrClass?: string;
  subjects?: string[];
  avatarUrl?: string;
  additionalInfo?: string;
}

export async function adminCreateStudent(
  payload: CreateStudentPayload,
  adminSessionToken?: string | null
): Promise<{ student: UserProfile; temporaryPassword: string }> {
  const res = await dbApiFetch<{ student: UserProfile; temporaryPassword: string }>(
    '/api/db/admin/students',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      adminSessionToken,
    }
  );
  emitDbChanged('admin');
  return res;
}

export async function adminUpdateStudent(
  uid: string,
  payload: Partial<CreateStudentPayload> & { dailyStudyTargetHours?: number },
  adminSessionToken?: string | null
): Promise<UserProfile> {
  const res = await dbApiFetch<{ student: UserProfile }>(
    `/api/db/admin/students/${encodeURIComponent(uid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
      adminSessionToken,
    }
  );
  emitDbChanged('admin');
  return res.student;
}

export async function adminSetStudentStatus(
  uid: string,
  status: AccountStatus,
  adminSessionToken?: string | null
): Promise<UserProfile> {
  const res = await dbApiFetch<{ student: UserProfile }>(
    `/api/db/admin/students/${encodeURIComponent(uid)}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status }),
      adminSessionToken,
    }
  );
  emitDbChanged('admin');
  return res.student;
}

export async function adminResetStudentPassword(
  uid: string,
  adminSessionToken?: string | null
): Promise<{ student: UserProfile; temporaryPassword: string }> {
  const res = await dbApiFetch<{ student: UserProfile; temporaryPassword: string }>(
    `/api/db/admin/students/${encodeURIComponent(uid)}/reset-password`,
    {
      method: 'POST',
      adminSessionToken,
    }
  );
  emitDbChanged('admin');
  return res;
}

export async function adminDeleteStudent(
  uid: string,
  adminSessionToken?: string | null
): Promise<void> {
  await dbApiFetch(`/api/db/admin/students/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    adminSessionToken,
  });
  emitDbChanged('admin');
}

// --- Admin: Audited Book Inspection ---
export async function adminInspectBookContent(
  bookId: string,
  reason: string,
  adminSessionToken?: string | null
): Promise<{ chapters: BookChapter[]; chunks: DocumentChunk[] }> {
  return dbApiFetch<{ chapters: BookChapter[]; chunks: DocumentChunk[] }>(
    `/api/db/admin/books/${encodeURIComponent(bookId)}/inspect-content`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
      adminSessionToken,
    }
  );
}

// --- Admin: Notifications, AI Usage, Password Resets ---
export async function adminFetchNotifications(
  adminSessionToken?: string | null
): Promise<PlatformNotification[]> {
  const res = await dbApiFetch<{ notifications: PlatformNotification[] }>(
    '/api/db/admin/notifications',
    { adminSessionToken }
  );
  return res.notifications || [];
}

export async function adminSendNotification(
  payload: {
    targetRole: 'all' | 'student' | 'admin';
    targetUserId?: string;
    title: string;
    message: string;
    tone: 'info' | 'warning' | 'critical';
  },
  adminSessionToken?: string | null
): Promise<PlatformNotification> {
  const res = await dbApiFetch<{ notification: PlatformNotification }>(
    '/api/db/admin/notifications',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      adminSessionToken,
    }
  );
  emitDbChanged('all');
  return res.notification;
}

export async function adminDeleteNotification(
  id: string,
  adminSessionToken?: string | null
): Promise<void> {
  await dbApiFetch(`/api/db/admin/notifications/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    adminSessionToken,
  });
  emitDbChanged('all');
}

export async function adminFetchAiUsageLogs(
  adminSessionToken?: string | null
): Promise<AiUsageLog[]> {
  const res = await dbApiFetch<{ logs: AiUsageLog[] }>('/api/db/admin/ai-usage', {
    adminSessionToken,
  });
  return res.logs || [];
}

export async function adminFetchPasswordResetRequests(
  adminSessionToken?: string | null
): Promise<PasswordResetRequest[]> {
  const res = await dbApiFetch<{ requests: PasswordResetRequest[] }>(
    '/api/db/admin/password-reset-requests',
    { adminSessionToken }
  );
  return res.requests || [];
}

export async function adminDismissResetRequest(
  id: string,
  adminSessionToken?: string | null
): Promise<void> {
  await dbApiFetch(`/api/db/admin/password-reset-requests/${encodeURIComponent(id)}/dismiss`, {
    method: 'POST',
    adminSessionToken,
  });
  emitDbChanged('admin');
}

// --- Super Admin Exclusive APIs ---
export async function superAdminFetchAdmins(
  adminSessionToken?: string | null
): Promise<UserProfile[]> {
  const res = await dbApiFetch<{ admins: UserProfile[] }>('/api/db/super-admin/admins', {
    adminSessionToken,
  });
  return res.admins || [];
}

export async function superAdminCreateAdmin(
  payload: {
    fullName: string;
    email: string;
    username: string;
    phone?: string;
    role: 'admin' | 'super_admin';
    permissions: AdminPermission[];
    temporaryPassword?: string;
  },
  adminSessionToken?: string | null
): Promise<{ admin: UserProfile; temporaryPassword: string }> {
  const res = await dbApiFetch<{ admin: UserProfile; temporaryPassword: string }>(
    '/api/db/super-admin/admins',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      adminSessionToken,
    }
  );
  emitDbChanged('admin');
  return res;
}

export async function superAdminUpdateAdmin(
  uid: string,
  payload: {
    fullName?: string;
    phone?: string;
    role?: UserRole;
    accountStatus?: AccountStatus;
    permissions?: AdminPermission[];
  },
  adminSessionToken?: string | null
): Promise<UserProfile> {
  const res = await dbApiFetch<{ admin: UserProfile }>(
    `/api/db/super-admin/admins/${encodeURIComponent(uid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
      adminSessionToken,
    }
  );
  emitDbChanged('admin');
  return res.admin;
}

export async function superAdminResetAdminPassword(
  uid: string,
  adminSessionToken?: string | null
): Promise<{ admin: UserProfile; temporaryPassword: string }> {
  const res = await dbApiFetch<{ admin: UserProfile; temporaryPassword: string }>(
    `/api/db/super-admin/admins/${encodeURIComponent(uid)}/reset-password`,
    {
      method: 'POST',
      adminSessionToken,
    }
  );
  emitDbChanged('admin');
  return res;
}

export async function superAdminDeleteAdmin(
  uid: string,
  adminSessionToken?: string | null
): Promise<void> {
  await dbApiFetch(`/api/db/super-admin/admins/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    adminSessionToken,
  });
  emitDbChanged('admin');
}

export async function superAdminFetchAuditLogs(
  adminSessionToken?: string | null
): Promise<AdminAuditLog[]> {
  const res = await dbApiFetch<{ logs: AdminAuditLog[] }>('/api/db/super-admin/audit-logs', {
    adminSessionToken,
  });
  return res.logs || [];
}

export interface SystemStatusReport {
  supabaseConfigured: boolean;
  upgradedUsersColumns?: boolean;
  tables: Record<string, boolean>;
  geminiConfigured?: boolean;
}

export async function superAdminFetchSystemStatus(
  adminSessionToken?: string | null
): Promise<SystemStatusReport> {
  return dbApiFetch<SystemStatusReport>('/api/db/super-admin/system-status', {
    adminSessionToken,
  });
}
