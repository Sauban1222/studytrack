import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  FileText,
  GraduationCap,
  KeyRound,
  Users,
} from 'lucide-react';
import { formatAdminTimestamp } from '../adminUtils';
import type {
  ActivityLog,
  Book,
  ExamPaper,
  Examination,
  ManagedAccount,
  Note,
  PlatformSettings,
  Quiz,
  RevisionTask,
  StudySession,
  UserProfile,
} from '../../../types/study';

interface AdminOverviewTabProps {
  users: UserProfile[];
  managedAccounts: ManagedAccount[];
  books: Book[];
  examPapers: ExamPaper[];
  quizzes: Quiz[];
  notes: Note[];
  examinations: Examination[];
  studySessions: StudySession[];
  revisionTasks: RevisionTask[];
  activityLogs: ActivityLog[];
  platformSettings: PlatformSettings;
  onNavigateTab: (tab: 'overview' | 'users' | 'library' | 'content' | 'schedules' | 'governance') => void;
  onSelectBook: (book: Book) => void;
}

export default function AdminOverviewTab({
  users,
  managedAccounts,
  books,
  examPapers,
  quizzes,
  notes,
  examinations,
  studySessions,
  revisionTasks,
  activityLogs,
  platformSettings,
  onNavigateTab,
  onSelectBook,
}: AdminOverviewTabProps) {
  const userById = new Map<string, UserProfile>();
  users.forEach((u) => userById.set(u.uid, u));

  const activeUsers = users.filter((u) => (u.accountStatus || 'active') === 'active').length;
  const suspendedUsers = users.filter((u) => u.accountStatus === 'suspended').length;
  const totalLogins = users.reduce((s, u) => s + (u.loginCount ?? 1), 0);

  const totalChapters = books.reduce((s, b) => s + b.chapterCount, 0);
  const completedChapters = books.reduce((s, b) => s + b.completedChaptersCount, 0);
  const chapterCompletionPct = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

  const completedQuizzes = quizzes.filter((q) => q.status === 'completed');
  const avgQuizScore =
    completedQuizzes.length > 0
      ? Math.round(completedQuizzes.reduce((s, q) => s + Number(q.percentage || 0), 0) / completedQuizzes.length)
      : 0;

  const nonBreakSessions = studySessions.filter((s) => s.sessionType !== 'break');
  const completedSessions = nonBreakSessions.filter((s) => s.status === 'completed');
  const missedSessions = nonBreakSessions.filter((s) => s.status === 'missed' || s.status === 'skipped');
  const plannedSessions = nonBreakSessions.filter((s) => s.status === 'planned');
  const completedStudyHours = (
    completedSessions.reduce((s, x) => s + x.durationMinutes, 0) / 60
  ).toFixed(1);
  const plannedStudyHours = (
    nonBreakSessions.reduce((s, x) => s + x.durationMinutes, 0) / 60
  ).toFixed(1);

  const todayIso = new Date().toISOString().slice(0, 10);
  const pendingRevisions = revisionTasks.filter((r) => r.status === 'pending').length;
  const overdueRevisions = revisionTasks.filter(
    (r) => r.status === 'pending' && r.dueDate < todayIso
  ).length;
  const upcomingExams = examinations.filter((e) => e.examDate >= todayIso).length;

  const booksNeedingReview = books.filter(
    (b) => b.requiresReview || b.processingStatus === 'needs_review' || b.processingStatus === 'failed'
  );

  // Subject content distribution
  const subjectMap = new Map<
    string,
    { subject: string; books: number; papers: number; quizzes: number; notes: number }
  >();
  const touchSubject = (raw: string) => {
    const key = raw.trim() || 'General';
    if (!subjectMap.has(key)) {
      subjectMap.set(key, { subject: key, books: 0, papers: 0, quizzes: 0, notes: 0 });
    }
    return subjectMap.get(key)!;
  };
  books.forEach((b) => (touchSubject(b.subject).books += 1));
  examPapers.forEach((p) => (touchSubject(p.subject).papers += 1));
  quizzes.forEach((q) => (touchSubject(q.subject).quizzes += 1));
  notes.forEach((n) => (touchSubject(n.subject).notes += 1));
  const subjectChartData = Array.from(subjectMap.values()).slice(0, 8);

  const sessionDistribution = [
    { name: 'Completed', value: completedSessions.length, color: '#16A34A' },
    { name: 'Planned', value: plannedSessions.length, color: '#4338CA' },
    { name: 'Missed / Skipped', value: missedSessions.length, color: '#DC2626' },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      {/* Governance Alert Strip if Maintenance or Announcement active */}
      {(platformSettings.maintenanceMode || platformSettings.announcementEnabled) && (
        <div className="bg-white border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900">
                {platformSettings.maintenanceMode
                  ? 'Maintenance Mode is currently active across student workspaces'
                  : `Active Broadcast: ${platformSettings.announcementTitle || 'Platform Notice'}`}
              </p>
              <p className="text-slate-600 mt-0.5">
                {platformSettings.maintenanceMode
                  ? platformSettings.maintenanceMessage
                  : platformSettings.announcementMessage}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('governance')}
            className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Manage Governance
          </button>
        </div>
      )}

      {/* Executive 6-Metric KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Platform Students</span>
            <Users className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {users.length}
            </p>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {totalLogins} logins
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
            {activeUsers} active · {suspendedUsers} suspended
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Provisioned Credentials</span>
            <KeyRound className="w-4 h-4 text-indigo-700" />
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {managedAccounts.length}
          </p>
          <p className="text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
            {managedAccounts.filter((a) => a.status === 'active').length} active ·{' '}
            {managedAccounts.filter((a) => a.status === 'pending').length} pending
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Library &amp; Syllabus Mastery</span>
            <BookOpen className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {books.length}
            </p>
            <span className="text-xs font-mono text-emerald-700 tabular-nums">
              {chapterCompletionPct}% completed
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
            {completedChapters}/{totalChapters} chapters · {booksNeedingReview.length} review
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>AI Content &amp; Assessments</span>
            <FileText className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {examPapers.length + quizzes.length + notes.length}
            </p>
            <span className="text-xs font-mono text-indigo-700 tabular-nums">
              {avgQuizScore}% avg quiz
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
            {examPapers.length} papers · {quizzes.length} quizzes · {notes.length} notes
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Study Sessions Executed</span>
            <CalendarClock className="w-4 h-4 text-indigo-700" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
              {completedStudyHours}h
            </p>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              of {plannedStudyHours}h planned
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
            {completedSessions.length} done · {plannedSessions.length} planned ·{' '}
            {missedSessions.length} missed
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Exams &amp; Revision Queue</span>
            <GraduationCap className="w-4 h-4 text-indigo-700" />
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {upcomingExams}
          </p>
          <p className="text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
            upcoming exams · {pendingRevisions} revisions ({overdueRevisions} overdue)
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Subject Coverage Across Platform
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Textbooks, generated exam papers, quizzes, and notes grouped by subject.
              </p>
            </div>
          </div>
          {subjectChartData.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              No subject records available yet.
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="books" name="Books" fill="#4338CA" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="papers" name="Exam Papers" fill="#0F172A" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="quizzes" name="Quizzes" fill="#16A34A" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="notes" name="Notes" fill="#D97706" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <h2 className="font-display text-base font-bold text-slate-900">
            Study Session Adherence
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Distribution of non-break study blocks across all student timetables.
          </p>
          {sessionDistribution.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-12">
              No study sessions scheduled yet.
            </div>
          ) : (
            <>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={sessionDistribution}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {sessionDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-3">
                {sessionDistribution.map((d) => (
                  <div key={d.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-700">
                      <span
                        className="w-2.5 h-2.5 rounded-xs inline-block"
                        style={{ backgroundColor: d.color }}
                      />
                      {d.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {d.value}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Operational Attention & Live Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Action Queue &amp; Reviews
              </h2>
              <p className="text-xs text-slate-500">
                Items requiring administrator verification or intervention.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('library')}
              className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              Open Library
            </button>
          </div>

          {booksNeedingReview.length === 0 && suspendedUsers === 0 && overdueRevisions === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              All textbooks processed cleanly and no accounts require urgent action.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {booksNeedingReview.slice(0, 5).map((b) => (
                <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{b.title}</p>
                    <p className="text-[11px] text-amber-700">
                      Status: {b.processingStatus} · {b.uploaderName || 'Student'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBook(b);
                      onNavigateTab('library');
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-50 shrink-0 cursor-pointer"
                  >
                    Review
                  </button>
                </div>
              ))}
              {suspendedUsers > 0 && (
                <div className="py-3 flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900">Suspended Student Accounts</p>
                    <p className="text-[11px] text-rose-700 font-mono tabular-nums">
                      {suspendedUsers} account(s) currently paused
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('users')}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    Inspect Users
                  </button>
                </div>
              )}
              {overdueRevisions > 0 && (
                <div className="py-3 flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900">Overdue Spaced-Repetition Tasks</p>
                    <p className="text-[11px] text-amber-700 font-mono tabular-nums">
                      {overdueRevisions} task(s) past due date
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('schedules')}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    View Queue
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Recent Platform Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('governance')}
              className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              Audit Logs ({activityLogs.length})
            </button>
          </div>
          {activityLogs.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No activity logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
              {activityLogs.slice(0, 12).map((log) => {
                const actor = userById.get(log.userId);
                return (
                  <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 truncate">{log.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {actor?.fullName || 'Student'} · {log.subject || log.activityType}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                      {formatAdminTimestamp(log.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
