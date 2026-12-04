import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Edit2,
  RefreshCw,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';
import {
  deleteStudySession,
  fetchBookChapters,
  saveGeneratedTimetable,
  updateSessionSchedule,
  updateSessionStatus,
} from '../../services/studyDb';
import type { DayOfWeek, StudySession } from '../../types/study';

const DAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

interface GeneratedTimetableResponse {
  title: string;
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
}

interface RescheduleProposal {
  missedSession: StudySession;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  rationale: string;
  feasible: boolean;
}

export default function TimetablePage() {
  const { user } = useAuth();
  const { books, availability, examinations, timetables, studySessions, quizzes } =
    useStudyData();

  const [viewMode, setViewMode] = useState<'weekly' | 'daily'>('weekly');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Monday');
  const [weekStartDate, setWeekStartDate] = useState(() => {
    const d = new Date();
    const diff = d.getDay() === 0 ? -6 : 1 - d.getDay();
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  });

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<RescheduleProposal | null>(null);
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);

  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editTopic, setEditTopic] = useState('');

  const latestTimetable = useMemo(() => {
    if (!timetables.length) return null;
    return [...timetables].sort((a, b) => {
      const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
      const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
      return tb - ta;
    })[0];
  }, [timetables]);

  const handleGenerateTimetable = async () => {
    if (!user) return;
    if (!availability) {
      setError('Please configure your weekly availability first before generating a timetable.');
      return;
    }
    if (books.length === 0) {
      setError('Please upload at least one textbook in My Library first.');
      return;
    }

    setError(null);
    setGenerating(true);
    try {
      const allChaptersNested = await Promise.all(
        books.map(async (b) => {
          const chs = await fetchBookChapters(user.uid, b.id);
          return chs.map((c) => ({
            id: c.id,
            bookId: b.id,
            bookTitle: b.title,
            subject: b.subject,
            title: `Chapter ${c.chapterNumber}: ${c.title}`,
            difficulty: c.difficulty,
            estimatedMinutes: c.estimatedMinutes,
            completed: c.completed,
            topics: c.topics,
          }));
        })
      );

      const allChapters = allChaptersNested.flat();
      const completedQuizzes = quizzes.filter((q) => q.status === 'completed');
      const subjectMap = new Map<string, number[]>();
      for (const q of completedQuizzes) {
        const arr = subjectMap.get(q.subject) || [];
        arr.push(q.percentage);
        subjectMap.set(q.subject, arr);
      }
      const quizPerformanceSummary = Array.from(subjectMap.entries()).map(([subject, scores]) => ({
        subject,
        averagePercentage: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      }));

      const generated = await apiPost<Record<string, unknown>, GeneratedTimetableResponse>(
        '/api/ai/generate-timetable',
        {
          weekStartDate,
          availability: {
            weeklySlots: availability.weeklySlots,
            preferredStudyDurationMin: availability.preferredStudyDurationMin,
            breakDurationMin: availability.breakDurationMin,
            maxDailyStudyHours: availability.maxDailyStudyHours,
            preferredStudyTime: availability.preferredStudyTime,
            weeklyHolidays: availability.weeklyHolidays,
          },
          chapters: allChapters,
          examinations: examinations.map((e) => ({
            id: e.id,
            title: e.title,
            subject: e.subject,
            examDate: e.examDate,
            priority: e.priority,
            includedChapterIds: e.includedChapterIds,
            includedChapterTitles: e.includedChapterTitles,
          })),
          quizPerformanceSummary,
        }
      );

      await saveGeneratedTimetable({
        userId: user.uid,
        title: generated.title || `Weekly Plan (${weekStartDate})`,
        weekStartDate,
        feasible: generated.feasible,
        conflictExplanation: generated.conflictExplanation || '',
        recommendations: generated.recommendations || [],
        sessions: generated.sessions || [],
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate timetable.');
    } finally {
      setGenerating(false);
    }
  };

  const handleMarkMissedAndPropose = async (sess: StudySession) => {
    if (!user || !availability) return;
    setReschedulingId(sess.id);
    setError(null);
    try {
      await updateSessionStatus(user.uid, sess, 'missed');
      const res = await apiPost<
        Record<string, unknown>,
        Omit<RescheduleProposal, 'missedSession'>
      >('/api/ai/reschedule-session', {
        missedSession: {
          id: sess.id,
          subject: sess.subject,
          bookTitle: sess.bookTitle,
          chapterTitle: sess.chapterTitle,
          topic: sess.topic,
          durationMinutes: sess.durationMinutes,
          priority: sess.priority,
        },
        weeklySlots: availability.weeklySlots,
        weeklyHolidays: availability.weeklyHolidays,
        existingSessions: studySessions.map((s) => ({
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          status: s.status,
        })),
        examinations: examinations.map((e) => ({
          title: e.title,
          subject: e.subject,
          examDate: e.examDate,
          priority: e.priority,
        })),
      });
      setProposal({ missedSession: sess, ...res });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to find a reschedule slot.');
    } finally {
      setReschedulingId(null);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!proposal) return;
    const s = proposal.missedSession;
    const [sh, sm] = proposal.startTime.split(':').map(Number);
    const [eh, em] = proposal.endTime.split(':').map(Number);
    const dur = Math.max(15, eh * 60 + em - (sh * 60 + sm));
    await updateSessionSchedule(s.id, {
      dayOfWeek: proposal.dayOfWeek,
      date: s.date,
      startTime: proposal.startTime,
      endTime: proposal.endTime,
      durationMinutes: dur,
      sessionType: s.sessionType,
      subject: s.subject,
      bookId: s.bookId,
      bookTitle: s.bookTitle,
      chapterId: s.chapterId,
      chapterTitle: s.chapterTitle,
      topic: s.topic,
      priority: s.priority,
      status: 'rescheduled',
      notes: `Rescheduled: ${proposal.rationale}`,
    });
    setProposal(null);
  };

  const handleSaveSessionEdit = async () => {
    if (!editingSession) return;
    const [sh, sm] = editStart.split(':').map(Number);
    const [eh, em] = editEnd.split(':').map(Number);
    const dur = Math.max(5, eh * 60 + em - (sh * 60 + sm));
    await updateSessionSchedule(editingSession.id, {
      dayOfWeek: editingSession.dayOfWeek,
      date: editingSession.date,
      startTime: editStart,
      endTime: editEnd,
      durationMinutes: dur,
      sessionType: editingSession.sessionType,
      subject: editingSession.subject,
      bookId: editingSession.bookId,
      bookTitle: editingSession.bookTitle,
      chapterId: editingSession.chapterId,
      chapterTitle: editingSession.chapterTitle,
      topic: editTopic,
      priority: editingSession.priority,
      status: editingSession.status,
      notes: editingSession.notes,
    });
    setEditingSession(null);
  };

  const visibleDays = viewMode === 'weekly' ? DAYS : [selectedDay];

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            AI Smart Timetable
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Strictly aligned with your availability windows, exam deadlines, chapter difficulty, and
            quiz performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={weekStartDate}
            onChange={(e) => setWeekStartDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white"
          />

          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('weekly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'weekly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Daily
            </button>
          </div>

          <button
            type="button"
            onClick={handleGenerateTimetable}
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {generating
              ? 'Generating Plan...'
              : studySessions.length > 0
              ? 'Regenerate Timetable'
              : 'Generate Timetable'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Feasibility & Conflict Banner */}
      {latestTimetable && (!latestTimetable.feasible || latestTimetable.conflictExplanation) && (
        <div
          className={`p-5 rounded-xl border ${
            latestTimetable.feasible
              ? 'bg-slate-50 border-slate-200 text-slate-800'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                latestTimetable.feasible ? 'text-slate-500' : 'text-amber-700'
              }`}
            />
            <div className="space-y-2 text-xs sm:text-sm">
              <p className="font-semibold">
                {latestTimetable.feasible
                  ? 'Schedule Validation Notes'
                  : 'Workload Exceeds Available Study Hours'}
              </p>
              {latestTimetable.conflictExplanation && (
                <p className="leading-relaxed">{latestTimetable.conflictExplanation}</p>
              )}
              {latestTimetable.recommendations.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-xs">
                  {latestTimetable.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              )}
              {!latestTimetable.feasible && (
                <div className="pt-1 flex gap-4 text-xs font-semibold">
                  <Link to="/app/availability" className="text-indigo-700 hover:underline">
                    Increase Available Hours →
                  </Link>
                  <Link to="/app/examinations" className="text-indigo-700 hover:underline">
                    Adjust Exam Priorities →
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Missed Session Rescheduling Confirmation */}
      {proposal && (
        <div className="bg-white border border-indigo-300 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-indigo-700">
              Confirm Missed Session Rescheduling
            </p>
            <p className="text-sm font-medium text-slate-900">
              Move {proposal.missedSession.subject} ({proposal.missedSession.chapterTitle}) to{' '}
              <span className="font-mono">
                {proposal.dayOfWeek} {proposal.startTime}–{proposal.endTime}
              </span>
            </p>
            <p className="text-xs text-slate-600">{proposal.rationale}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleConfirmReschedule}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
            >
              Confirm Slot
            </button>
            <button
              type="button"
              onClick={() => setProposal(null)}
              className="px-3 py-2 text-xs text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Day Selector in Daily Mode */}
      {viewMode === 'daily' && (
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDay(d)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                selectedDay === d
                  ? 'bg-indigo-700 text-white border-indigo-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      )}

      {/* Sessions List by Day */}
      {studySessions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <CalendarDays className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
            No study timetable generated yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mb-5">
            Make sure you have uploaded at least one textbook in My Library and reviewed your
            Availability windows, then click Generate Timetable.
          </p>
          <div className="flex items-center justify-center gap-4 text-xs font-semibold">
            <Link to="/app/library" className="text-indigo-700 hover:underline">
              My Library
            </Link>
            <Link to="/app/availability" className="text-indigo-700 hover:underline">
              Availability
            </Link>
            <Link to="/app/examinations" className="text-indigo-700 hover:underline">
              Examinations
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {visibleDays.map((day) => {
            const daySessions = studySessions.filter((s) => s.dayOfWeek === day);
            return (
              <section key={day} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-slate-900">{day}</h2>
                  <span className="font-mono tabular-nums text-xs text-slate-500">
                    {daySessions.filter((s) => s.sessionType !== 'break').length} study blocks
                  </span>
                </div>

                {daySessions.length === 0 ? (
                  <div className="px-6 py-4 text-xs text-slate-500">
                    No sessions scheduled for {day}.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {daySessions.map((sess) => {
                      const isEditing = editingSession?.id === sess.id;
                      return (
                        <div key={sess.id} className="px-6 py-4 space-y-3">
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="flex items-start gap-5 min-w-0">
                              <span className="font-mono tabular-nums text-xs sm:text-sm font-medium text-slate-700 w-28 shrink-0 pt-0.5">
                                {sess.startTime} – {sess.endTime}
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-0.5">
                                  <span className="font-medium text-indigo-700 capitalize">
                                    {sess.sessionType}
                                  </span>
                                  <span>·</span>
                                  <span>{sess.durationMinutes} min</span>
                                  <span>·</span>
                                  <span
                                    className={
                                      sess.status === 'completed'
                                        ? 'text-emerald-700 font-semibold'
                                        : sess.status === 'missed'
                                        ? 'text-rose-700 font-semibold'
                                        : sess.status === 'rescheduled'
                                        ? 'text-indigo-700 font-semibold'
                                        : 'text-slate-600'
                                    }
                                  >
                                    {sess.status}
                                  </span>
                                </div>
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {sess.subject}
                                  {sess.chapterTitle ? ` — ${sess.chapterTitle}` : ''}
                                </p>
                                {sess.topic && (
                                  <p className="text-xs text-slate-600 truncate">{sess.topic}</p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {sess.status !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() => user && updateSessionStatus(user.uid, sess, 'completed')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-50 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Complete
                                </button>
                              )}

                              {sess.sessionType !== 'break' && sess.status === 'planned' && (
                                <button
                                  type="button"
                                  disabled={reschedulingId === sess.id}
                                  onClick={() => handleMarkMissedAndPropose(sess)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 border border-amber-200 rounded-lg hover:bg-amber-50 cursor-pointer"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${
                                      reschedulingId === sess.id ? 'animate-spin' : ''
                                    }`}
                                  />
                                  Missed / Reschedule
                                </button>
                              )}

                              {sess.status === 'planned' && (
                                <button
                                  type="button"
                                  onClick={() => user && updateSessionStatus(user.uid, sess, 'skipped')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                                >
                                  <SkipForward className="w-3.5 h-3.5" />
                                  Skip
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingSession(null);
                                  } else {
                                    setEditingSession(sess);
                                    setEditStart(sess.startTime);
                                    setEditEnd(sess.endTime);
                                    setEditTopic(sess.topic);
                                  }
                                }}
                                className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
                                title="Edit session"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => deleteStudySession(sess.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-700 border border-slate-200 rounded-lg cursor-pointer"
                                title="Delete session"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center gap-3">
                              <input
                                type="time"
                                value={editStart}
                                onChange={(e) => setEditStart(e.target.value)}
                                className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                              />
                              <input
                                type="time"
                                value={editEnd}
                                onChange={(e) => setEditEnd(e.target.value)}
                                className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                              />
                              <input
                                type="text"
                                value={editTopic}
                                onChange={(e) => setEditTopic(e.target.value)}
                                placeholder="Topic"
                                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                              />
                              <button
                                type="button"
                                onClick={handleSaveSessionEdit}
                                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-lg cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
