import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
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
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';

const CHART_COLORS = ['#4338CA', '#0F172A', '#0284C7', '#059669', '#D97706', '#6366F1'];
const DAYS_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function AnalyticsPage() {
  const { books, examinations, studySessions, quizzes, revisionTasks } = useStudyData();
  const [recs, setRecs] = useState<
    Array<{ title: string; reason: string; actionLabel: string; targetRoute: string }>
  >([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const completedSessions = studySessions.filter(
    (s) => s.status === 'completed' && s.sessionType !== 'break'
  );
  const missedSessions = studySessions.filter(
    (s) => s.status === 'missed' && s.sessionType !== 'break'
  );
  const totalStudyHours = Number(
    (completedSessions.reduce((acc, s) => acc + s.durationMinutes, 0) / 60).toFixed(1)
  );

  const completedChapters = books.reduce((s, b) => s + (b.completedChaptersCount || 0), 0);
  const totalChapters = books.reduce((s, b) => s + (b.chapterCount || 0), 0);
  const remainingChapters = Math.max(0, totalChapters - completedChapters);

  const completedQuizzes = quizzes.filter((q) => q.status === 'completed');
  const avgQuizScore = completedQuizzes.length
    ? Math.round(
        completedQuizzes.reduce((acc, q) => acc + q.percentage, 0) / completedQuizzes.length
      )
    : 0;

  const completedRevisions = revisionTasks.filter((r) => r.status === 'completed').length;
  const revisionRate = revisionTasks.length
    ? Math.round((completedRevisions / revisionTasks.length) * 100)
    : 0;

  const weeklyActivityData = useMemo(
    () =>
      DAYS_ORDER.map((day) => {
        const dayMins = completedSessions
          .filter((s) => s.dayOfWeek === day)
          .reduce((acc, s) => acc + s.durationMinutes, 0);
        return { day: day.slice(0, 3), Hours: Number((dayMins / 60).toFixed(1)) };
      }),
    [completedSessions]
  );

  const subjectPerfData = useMemo(() => {
    const subjects = Array.from(
      new Set([...books.map((b) => b.subject), ...completedQuizzes.map((q) => q.subject)])
    );
    return subjects.map((subject) => {
      const subBooks = books.filter((b) => b.subject === subject);
      const chTotal = subBooks.reduce((a, b) => a + (b.chapterCount || 0), 0);
      const chDone = subBooks.reduce((a, b) => a + (b.completedChaptersCount || 0), 0);
      const subQuizzes = completedQuizzes.filter((q) => q.subject === subject);
      const quizAvg = subQuizzes.length
        ? Math.round(subQuizzes.reduce((a, q) => a + q.percentage, 0) / subQuizzes.length)
        : 0;
      const chapterPct = chTotal > 0 ? Math.round((chDone / chTotal) * 100) : 0;
      return {
        subject,
        'Quiz Avg (%)': quizAvg,
        'Chapter Progress (%)': chapterPct,
        chDone,
        chTotal,
      };
    });
  }, [books, completedQuizzes]);

  const timeDistributionData = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of completedSessions) {
      map.set(s.subject, (map.get(s.subject) || 0) + s.durationMinutes);
    }
    return Array.from(map.entries()).map(([name, mins]) => ({
      name,
      hours: Number((mins / 60).toFixed(1)),
    }));
  }, [completedSessions]);

  const handleLoadRecommendations = async () => {
    setLoadingRecs(true);
    try {
      const res = await apiPost<Record<string, unknown>, { recommendations: typeof recs }>(
        '/api/ai/analytics-recommendations',
        {
          totalStudyHours,
          completedSessions: completedSessions.length,
          missedSessions: missedSessions.length,
          completedChapters,
          remainingChapters,
          averageQuizScore: avgQuizScore,
          subjectBreakdown: subjectPerfData.map((s) => ({
            subject: s.subject,
            quizAverage: s['Quiz Avg (%)'],
            chaptersCompleted: s.chDone,
            chaptersTotal: s.chTotal,
          })),
          upcomingExams: examinations.map((e) => ({
            title: e.title,
            subject: e.subject,
            examDate: e.examDate,
            priority: e.priority,
          })),
        }
      );
      setRecs(res.recommendations);
    } finally {
      setLoadingRecs(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Learning Analytics</h1>
          <p className="text-sm text-slate-600 mt-1">
            Real performance telemetry across study sessions, chapter mastery, quiz scores, and
            examination readiness.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadRecommendations}
          disabled={loadingRecs}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingRecs ? 'animate-spin' : ''}`} />
          {loadingRecs ? 'Analyzing Metrics...' : 'Generate AI Insights'}
        </button>
      </div>

      {/* Metrics Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Total Study Hours</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {totalStudyHours}h
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Completed Sessions</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700">
            {completedSessions.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Missed Sessions</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-rose-700">
            {missedSessions.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Chapters Progress</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {completedChapters}/{totalChapters}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Quiz Average</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-indigo-700">
            {completedQuizzes.length ? `${avgQuizScore}%` : '—'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Revision Rate</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {revisionRate}%
          </p>
        </div>
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Weekly Study Activity (Completed Hours)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyActivityData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} unit="h" />
                <Tooltip />
                <Bar dataKey="Hours" fill="#4338CA" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Subject Progress &amp; Quiz Performance
          </h2>
          {subjectPerfData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Upload books or complete quizzes to view subject-wise analytics.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectPerfData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="subject" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} domain={[0, 100]} unit="%" />
                  <Tooltip />
                  <Bar dataKey="Chapter Progress (%)" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Quiz Avg (%)" fill="#4338CA" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Study Time Distribution
          </h2>
          {timeDistributionData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500">
              Complete scheduled study sessions to see time allocation across subjects.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={timeDistributionData}
                    dataKey="hours"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label={({ name, value }) => `${name} (${value}h)`}
                  >
                    {timeDistributionData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Upcoming Examination Readiness
          </h2>
          {examinations.length === 0 ? (
            <p className="text-sm text-slate-500">
              Add upcoming exams in Examinations to measure chapter readiness.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {examinations.map((exam) => {
                const subBook = books.find((b) => b.id === exam.bookId);
                const readinessPct =
                  subBook && subBook.chapterCount > 0
                    ? Math.round((subBook.completedChaptersCount / subBook.chapterCount) * 100)
                    : 0;
                return (
                  <div key={exam.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{exam.title}</p>
                      <p className="text-xs text-slate-500">
                        {exam.subject} · {exam.examDate} · {exam.priority} priority
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono tabular-nums text-sm font-semibold text-indigo-700">
                        {readinessPct}% book done
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {recs.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Actionable AI Recommendations
          </h2>
          <div className="divide-y divide-slate-200">
            {recs.map((r, i) => (
              <div key={i} className="py-3 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{r.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{r.reason}</p>
                </div>
                <Link
                  to={r.targetRoute}
                  className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                >
                  {r.actionLabel} →
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
