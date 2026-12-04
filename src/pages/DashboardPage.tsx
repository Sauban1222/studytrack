import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../hooks/useAuth';
import { useStudyData } from '../hooks/useStudyData';
import { apiPost } from '../lib/apiClient';
import { updateSessionStatus } from '../services/studyDb';

const DAYS_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const {
    books,
    examinations,
    studySessions,
    quizzes,
    revisionTasks,
    activityLogs,
    dataReady,
  } = useStudyData();

  const [aiRecs, setAiRecs] = useState<
    Array<{ title: string; reason: string; actionLabel: string; targetRoute: string }>
  >([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayDayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });

  const totalChapters = books.reduce((s, b) => s + (b.chapterCount || 0), 0);
  const completedChapters = books.reduce((s, b) => s + (b.completedChaptersCount || 0), 0);
  const pendingChapters = Math.max(0, totalChapters - completedChapters);

  const completedQuizzes = quizzes.filter((q) => q.status === 'completed');
  const avgQuizScore = completedQuizzes.length
    ? Math.round(
        completedQuizzes.reduce((sum, q) => sum + (q.percentage || 0), 0) / completedQuizzes.length
      )
    : null;

  const completedStudyMinutes = studySessions
    .filter((s) => s.status === 'completed' && s.sessionType !== 'break')
    .reduce((sum, s) => sum + s.durationMinutes, 0);
  const weeklyHours = (completedStudyMinutes / 60).toFixed(1);

  const dueRevisions = revisionTasks.filter(
    (r) => r.status === 'pending' && r.dueDate <= todayIso
  );

  const todaySessions = useMemo(
    () =>
      studySessions.filter(
        (s) => s.date === todayIso || (s.dayOfWeek === todayDayName && s.status === 'planned')
      ),
    [studySessions, todayIso, todayDayName]
  );

  const nextSession = useMemo(
    () =>
      studySessions.find(
        (s) => s.status === 'planned' && s.sessionType !== 'break'
      ) || null,
    [studySessions]
  );

  const weeklyChartData = useMemo(() => {
    return DAYS_ORDER.map((day) => {
      const daySessions = studySessions.filter(
        (s) => s.dayOfWeek === day && s.sessionType !== 'break'
      );
      const completedMin = daySessions
        .filter((s) => s.status === 'completed')
        .reduce((sum, s) => sum + s.durationMinutes, 0);
      const plannedMin = daySessions
        .filter((s) => s.status === 'planned')
        .reduce((sum, s) => sum + s.durationMinutes, 0);
      return {
        day: day.slice(0, 3),
        Completed: Number((completedMin / 60).toFixed(1)),
        Planned: Number((plannedMin / 60).toFixed(1)),
      };
    });
  }, [studySessions]);

  const subjectProgress = useMemo(() => {
    const map = new Map<string, { completed: number; total: number }>();
    for (const b of books) {
      const cur = map.get(b.subject) || { completed: 0, total: 0 };
      cur.completed += b.completedChaptersCount || 0;
      cur.total += b.chapterCount || 0;
      map.set(b.subject, cur);
    }
    return Array.from(map.entries()).map(([subject, counts]) => ({
      subject,
      ...counts,
      pct: counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0,
    }));
  }, [books]);

  const handleGenerateRecommendations = async () => {
    setLoadingRecs(true);
    setRecError(null);
    try {
      const completedSessionsCount = studySessions.filter((s) => s.status === 'completed').length;
      const missedSessionsCount = studySessions.filter((s) => s.status === 'missed').length;
      const res = await apiPost<
        Record<string, unknown>,
        { recommendations: typeof aiRecs }
      >('/api/ai/analytics-recommendations', {
        totalStudyHours: Number(weeklyHours),
        completedSessions: completedSessionsCount,
        missedSessions: missedSessionsCount,
        completedChapters,
        remainingChapters: pendingChapters,
        averageQuizScore: avgQuizScore ?? 0,
        subjectBreakdown: subjectProgress.map((sp) => {
          const subQuizzes = completedQuizzes.filter((q) => q.subject === sp.subject);
          const qAvg = subQuizzes.length
            ? subQuizzes.reduce((a, q) => a + q.percentage, 0) / subQuizzes.length
            : 0;
          return {
            subject: sp.subject,
            quizAverage: Math.round(qAvg),
            chaptersCompleted: sp.completed,
            chaptersTotal: sp.total,
          };
        }),
        upcomingExams: examinations.slice(0, 6).map((e) => ({
          title: e.title,
          subject: e.subject,
          examDate: e.examDate,
          priority: e.priority,
        })),
      });
      setAiRecs(res.recommendations);
    } catch (err: unknown) {
      setRecError(err instanceof Error ? err.message : 'Unable to fetch AI recommendations.');
    } finally {
      setLoadingRecs(false);
    }
  };

  if (!dataReady) {
    return (
      <div className="space-y-6">
        <div className="h-20 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Welcome & Next Study Session */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-indigo-700 mb-1">
            {profile?.educationLevel || 'Student Workspace'} · Daily Target{' '}
            <span className="font-mono tabular-nums">{profile?.dailyStudyTargetHours ?? 2}h</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Welcome back, {profile?.fullName || user?.displayName || 'Student'}
          </h1>
        </div>

        {nextSession ? (
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Next Session · {nextSession.dayOfWeek} {nextSession.startTime}–{nextSession.endTime}
              </p>
              <p className="text-sm font-semibold text-slate-900">
                {nextSession.subject} — {nextSession.chapterTitle || nextSession.topic}
              </p>
            </div>
            <button
              type="button"
              onClick={() => user && updateSessionStatus(user.uid, nextSession, 'completed')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Mark Completed
            </button>
          </div>
        ) : (
          <Link
            to="/app/timetable"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 self-start whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-4 h-4" />
            Generate Weekly Timetable
          </Link>
        )}
      </section>

      {/* Core Metrics Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Uploaded Books</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {books.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Chapters Done</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700">
            {completedChapters}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Pending Chapters</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {pendingChapters}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Completed Hours</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {weeklyHours}h
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Quiz Average</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-indigo-700">
            {avgQuizScore !== null ? `${avgQuizScore}%` : '—'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Revisions Due</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-amber-700">
            {dueRevisions.length}
          </p>
        </div>
      </section>

      {/* Main Grid: Today's Schedule + Weekly Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Today&apos;s Study Schedule ({todayDayName})
            </h2>
            <Link to="/app/timetable" className="text-xs font-medium text-indigo-700 hover:underline">
              Full Week
            </Link>
          </div>

          {todaySessions.length === 0 ? (
            <div className="flex-1 flex flex-col justify-center items-start py-6 text-sm text-slate-600">
              <p className="mb-3">No study sessions scheduled for today yet.</p>
              <Link
                to="/app/timetable"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline"
              >
                Open Smart Timetable <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {todaySessions.map((sess) => (
                <div key={sess.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono tabular-nums text-xs text-slate-500">
                      {sess.startTime} – {sess.endTime} · {sess.sessionType}
                    </p>
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {sess.subject}
                      {sess.chapterTitle ? ` · ${sess.chapterTitle}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      sess.status === 'completed'
                        ? 'text-emerald-700'
                        : sess.status === 'missed'
                        ? 'text-rose-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {sess.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Weekly Study Hours
              </h2>
              <p className="text-xs text-slate-500">Planned vs. completed hours from your timetable</p>
            </div>
            <Link to="/app/analytics" className="text-xs font-medium text-indigo-700 hover:underline">
              Analytics
            </Link>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} unit="h" />
                <Tooltip />
                <Bar dataKey="Completed" fill="#4338CA" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Planned" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Secondary Grid: Subject Progress, Upcoming Exams, Revision Reminders */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Subject Progress */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Subject Progress</h2>
            <BookOpen className="w-4 h-4 text-slate-400" />
          </div>
          {subjectProgress.length === 0 ? (
            <div className="text-sm text-slate-600">
              <p className="mb-3">Upload a textbook in My Library to track chapter completion by subject.</p>
              <Link to="/app/library" className="text-xs font-semibold text-indigo-700 hover:underline">
                Upload First Textbook →
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {subjectProgress.map((sp) => (
                <div key={sp.subject}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800">{sp.subject}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {sp.completed}/{sp.total} chapters ({sp.pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-700 rounded-full transition-all"
                      style={{ width: `${sp.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Examinations */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Upcoming Examinations
            </h2>
            <GraduationCap className="w-4 h-4 text-slate-400" />
          </div>
          {examinations.length === 0 ? (
            <div className="text-sm text-slate-600">
              <p className="mb-3">No examinations added yet.</p>
              <Link
                to="/app/examinations"
                className="text-xs font-semibold text-indigo-700 hover:underline"
              >
                Add Examination Date →
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {examinations.slice(0, 4).map((exam) => {
                const diffDays = Math.ceil(
                  (new Date(`${exam.examDate}T00:00:00`).getTime() - Date.now()) / 86_400_000
                );
                return (
                  <div key={exam.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{exam.title}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {exam.subject} · {exam.includedChapterTitles.length} chapters
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                        {exam.examDate}
                      </p>
                      <p className="text-xs text-slate-500">
                        {diffDays >= 0 ? `${diffDays}d left` : 'Past'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Revision Reminders & Recent Activity */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Revision Reminders
            </h2>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          {revisionTasks.filter((r) => r.status === 'pending').length === 0 ? (
            <p className="text-sm text-slate-600">
              Complete chapters or quizzes to populate your spaced-repetition queue.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {revisionTasks
                .filter((r) => r.status === 'pending')
                .slice(0, 4)
                .map((task) => (
                  <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {task.chapterTitle}
                      </p>
                      <p className="text-xs text-slate-500">
                        {task.subject} · Stage {task.stage}
                      </p>
                    </div>
                    <Link
                      to="/app/revision"
                      className="font-mono tabular-nums text-xs font-medium text-indigo-700 hover:underline shrink-0"
                    >
                      Due {task.dueDate}
                    </Link>
                  </div>
                ))}
            </div>
          )}
        </div>
      </section>

      {/* Recent Activities & AI Recommendations */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Recent Activities
          </h2>
          {activityLogs.length === 0 ? (
            <p className="text-sm text-slate-600">
              Your real-time textbook uploads, completed study sessions, and quiz results will appear
              here.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {activityLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <span className="text-slate-800 truncate">{log.title}</span>
                  <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                    {log.subject || 'General'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                AI Study Recommendations
              </h2>
              <p className="text-xs text-slate-500">
                Generated directly from your books, quiz scores, and upcoming exams
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateRecommendations}
              disabled={loadingRecs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRecs ? 'animate-spin' : ''}`} />
              {loadingRecs ? 'Analyzing...' : 'Refresh Insights'}
            </button>
          </div>

          {recError && (
            <p className="text-xs text-rose-700 mb-3">{recError}</p>
          )}

          {aiRecs.length === 0 ? (
            <div className="space-y-2.5 text-sm text-slate-600">
              {books.length === 0 ? (
                <p>
                  Start by uploading your first PDF textbook in{' '}
                  <Link to="/app/library" className="text-indigo-700 font-medium hover:underline">
                    My Library
                  </Link>
                  , then click Refresh Insights for tailored recommendations.
                </p>
              ) : (
                <p>
                  Click &ldquo;Refresh Insights&rdquo; to analyze your {books.length} book(s),{' '}
                  {completedChapters}/{totalChapters} chapters, and {examinations.length} upcoming
                  exam(s).
                </p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {aiRecs.map((rec, idx) => (
                <div key={idx} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{rec.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{rec.reason}</p>
                  </div>
                  <Link
                    to={rec.targetRoute}
                    className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    {rec.actionLabel} →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
