import { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  MessageSquareText,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { formatAdminTimestamp } from '../adminUtils';
import {
  deleteExaminationAdmin,
  deleteRevisionTaskAdmin,
  deleteSessionAdmin,
  deleteTimetableAdmin,
  updateSessionStatusAdmin,
} from '../../../services/studyDb';
import type {
  AssistantMessage,
  Examination,
  RevisionTask,
  StudySession,
  Timetable,
  UserProfile,
} from '../../../types/study';

interface AdminSchedulesTabProps {
  examinations: Examination[];
  timetables: Timetable[];
  studySessions: StudySession[];
  revisionTasks: RevisionTask[];
  assistantMessages: AssistantMessage[];
  users: UserProfile[];
  searchTerm: string;
  adminSessionToken: string | null;
  onToast: (msg: string) => void;
}

export default function AdminSchedulesTab({
  examinations,
  timetables,
  studySessions,
  revisionTasks,
  assistantMessages,
  users,
  searchTerm,
  adminSessionToken,
  onToast,
}: AdminSchedulesTabProps) {
  const [subTab, setSubTab] = useState<'examinations' | 'timetables' | 'revisions' | 'assistant'>(
    'examinations'
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sessionStatusFilter, setSessionStatusFilter] = useState<
    'all' | 'planned' | 'completed' | 'missed' | 'skipped'
  >('all');
  const [revisionFilter, setRevisionFilter] = useState<'all' | 'pending' | 'completed' | 'overdue'>(
    'all'
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const userById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const qLower = searchTerm.trim().toLowerCase();
  const todayIso = new Date().toISOString().slice(0, 10);

  const filteredExams = useMemo(() => {
    if (!qLower) return examinations;
    return examinations.filter((e) => {
      const owner = userById.get(e.userId);
      return (
        e.title.toLowerCase().includes(qLower) ||
        e.subject.toLowerCase().includes(qLower) ||
        e.bookTitle.toLowerCase().includes(qLower) ||
        (owner?.fullName || '').toLowerCase().includes(qLower) ||
        (owner?.email || '').toLowerCase().includes(qLower)
      );
    });
  }, [examinations, qLower, userById]);

  const filteredTimetables = useMemo(() => {
    if (!qLower) return timetables;
    return timetables.filter((t) => {
      const owner = userById.get(t.userId);
      return (
        t.title.toLowerCase().includes(qLower) ||
        (owner?.fullName || '').toLowerCase().includes(qLower) ||
        (owner?.email || '').toLowerCase().includes(qLower)
      );
    });
  }, [timetables, qLower, userById]);

  const filteredSessions = useMemo(() => {
    return studySessions.filter((s) => {
      if (sessionStatusFilter !== 'all' && s.status !== sessionStatusFilter) return false;
      if (!qLower) return true;
      const owner = userById.get(s.userId);
      return (
        s.subject.toLowerCase().includes(qLower) ||
        s.topic.toLowerCase().includes(qLower) ||
        s.bookTitle.toLowerCase().includes(qLower) ||
        s.chapterTitle.toLowerCase().includes(qLower) ||
        (owner?.fullName || '').toLowerCase().includes(qLower)
      );
    });
  }, [studySessions, sessionStatusFilter, qLower, userById]);

  const filteredRevisions = useMemo(() => {
    return revisionTasks.filter((r) => {
      if (revisionFilter === 'pending' && r.status !== 'pending') return false;
      if (revisionFilter === 'completed' && r.status !== 'completed') return false;
      if (revisionFilter === 'overdue' && !(r.status === 'pending' && r.dueDate < todayIso)) {
        return false;
      }
      if (!qLower) return true;
      const owner = userById.get(r.userId);
      return (
        r.chapterTitle.toLowerCase().includes(qLower) ||
        r.subject.toLowerCase().includes(qLower) ||
        r.bookTitle.toLowerCase().includes(qLower) ||
        (owner?.fullName || '').toLowerCase().includes(qLower)
      );
    });
  }, [revisionTasks, revisionFilter, qLower, todayIso, userById]);

  const filteredAssistant = useMemo(() => {
    if (!qLower) return assistantMessages;
    return assistantMessages.filter((m) => {
      const owner = userById.get(m.userId);
      return (
        m.content.toLowerCase().includes(qLower) ||
        m.bookTitle.toLowerCase().includes(qLower) ||
        (owner?.fullName || '').toLowerCase().includes(qLower) ||
        (owner?.email || '').toLowerCase().includes(qLower)
      );
    });
  }, [assistantMessages, qLower, userById]);

  const handleDeleteExam = async (exam: Examination) => {
    setBusyId(exam.id);
    try {
      await deleteExaminationAdmin(exam.id, adminSessionToken);
      setConfirmDeleteId(null);
      onToast(`Removed examination "${exam.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove examination.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTimetable = async (tt: Timetable) => {
    setBusyId(tt.id);
    try {
      await deleteTimetableAdmin(tt.id, adminSessionToken);
      setConfirmDeleteId(null);
      onToast(`Removed timetable "${tt.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove timetable.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSessionStatus = async (session: StudySession) => {
    const nextStatus: StudySession['status'] =
      session.status === 'completed'
        ? 'planned'
        : session.status === 'planned'
          ? 'completed'
          : 'planned';
    setBusyId(session.id);
    try {
      await updateSessionStatusAdmin(session.id, nextStatus, adminSessionToken);
      onToast(`Updated session status to ${nextStatus}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update session status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSession = async (session: StudySession) => {
    setBusyId(session.id);
    try {
      await deleteSessionAdmin(session.id, adminSessionToken);
      setConfirmDeleteId(null);
      onToast(`Removed scheduled session (${session.subject}).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete session.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRevision = async (task: RevisionTask) => {
    setBusyId(task.id);
    try {
      await deleteRevisionTaskAdmin(task.id, adminSessionToken);
      setConfirmDeleteId(null);
      onToast(`Removed revision task "${task.chapterTitle}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete revision task.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSubTab('examinations')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            subTab === 'examinations'
              ? 'bg-indigo-700 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <GraduationCap className="w-3.5 h-3.5" />
          Examinations ({filteredExams.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('timetables')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            subTab === 'timetables'
              ? 'bg-indigo-700 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5" />
          Timetables &amp; Sessions ({filteredTimetables.length} / {filteredSessions.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('revisions')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            subTab === 'revisions'
              ? 'bg-indigo-700 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Revision Queue ({filteredRevisions.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('assistant')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            subTab === 'assistant'
              ? 'bg-indigo-700 text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          AI Tutor Logs ({filteredAssistant.length})
        </button>
      </div>

      {/* Examinations Table */}
      {subTab === 'examinations' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Scheduled Student Examinations
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upcoming and past exams configured across student workspaces.
              </p>
            </div>
          </div>

          {filteredExams.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No examination records match the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Examination</th>
                    <th className="py-3 px-4 font-semibold">Student</th>
                    <th className="py-3 px-4 font-semibold">Exam Date</th>
                    <th className="py-3 px-4 font-semibold">Priority</th>
                    <th className="py-3 px-4 font-semibold">Syllabus Scope</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExams.map((exam) => {
                    const owner = userById.get(exam.userId);
                    const isUpcoming = exam.examDate >= todayIso;
                    return (
                      <tr key={exam.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{exam.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {exam.subject} {exam.bookTitle ? `· ${exam.bookTitle}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-800">{owner?.fullName || 'Student'}</p>
                          <p className="text-[11px] text-slate-500">{owner?.email || exam.userId}</p>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          <span className={isUpcoming ? 'text-slate-900 font-semibold' : 'text-slate-400'}>
                            {exam.examDate}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold uppercase text-[11px] ${
                              exam.priority === 'high'
                                ? 'text-rose-700'
                                : exam.priority === 'medium'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {exam.priority}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-mono tabular-nums">
                          {exam.includedChapterTitles?.length || 0} chapters
                        </td>
                        <td className="py-3 px-4 text-right">
                          {confirmDeleteId === exam.id ? (
                            <span className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === exam.id}
                                onClick={() => void handleDeleteExam(exam)}
                                className="text-rose-700 font-semibold hover:underline cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-500 hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(exam.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-700 cursor-pointer"
                              title="Delete examination"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Timetables & Sessions */}
      {subTab === 'timetables' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900">
                Generated Weekly Timetables ({filteredTimetables.length})
              </h2>
            </div>
            {filteredTimetables.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No generated timetables found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Timetable Title</th>
                      <th className="py-3 px-4 font-semibold">Student</th>
                      <th className="py-3 px-4 font-semibold">Week Start</th>
                      <th className="py-3 px-4 font-semibold">Planned Volume</th>
                      <th className="py-3 px-4 font-semibold">Feasibility</th>
                      <th className="py-3 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTimetables.map((tt) => {
                      const owner = userById.get(tt.userId);
                      return (
                        <tr key={tt.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-semibold text-slate-900">{tt.title}</td>
                          <td className="py-3 px-4">
                            <p className="text-slate-800">{owner?.fullName || 'Student'}</p>
                            <p className="text-[11px] text-slate-500">{owner?.email || tt.userId}</p>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                            {tt.weekStartDate}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                            {(tt.totalPlannedMinutes / 60).toFixed(1)}h ({tt.totalPlannedMinutes} min)
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                tt.feasible ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {tt.feasible ? 'Feasible' : 'Tight / Conflict'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {confirmDeleteId === tt.id ? (
                              <span className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyId === tt.id}
                                  onClick={() => void handleDeleteTimetable(tt)}
                                  className="text-rose-700 font-semibold hover:underline cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-slate-500 hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(tt.id)}
                                className="p-1.5 text-slate-500 hover:text-rose-700 cursor-pointer"
                                title="Delete timetable"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Study Sessions ({filteredSessions.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toggle session completion state or clean up stale study blocks.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['all', 'planned', 'completed', 'missed', 'skipped'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setSessionStatusFilter(status)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                      sessionStatusFilter === status
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No study sessions match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Subject &amp; Topic</th>
                      <th className="py-3 px-4 font-semibold">Student</th>
                      <th className="py-3 px-4 font-semibold">Schedule</th>
                      <th className="py-3 px-4 font-semibold">Type</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSessions.slice(0, 120).map((s) => {
                      const owner = userById.get(s.userId);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">
                              {s.subject} {s.chapterTitle ? `· ${s.chapterTitle}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate max-w-xs">
                              {s.topic || s.bookTitle || 'Study block'}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {owner?.fullName || 'Student'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                            {s.date} · {s.startTime}–{s.endTime} ({s.durationMinutes}m)
                          </td>
                          <td className="py-3 px-4 capitalize text-slate-600">{s.sessionType}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold capitalize ${
                                s.status === 'completed'
                                  ? 'text-emerald-700'
                                  : s.status === 'planned'
                                    ? 'text-indigo-700'
                                    : 'text-rose-700'
                              }`}
                            >
                              {s.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === s.id}
                                onClick={() => void handleToggleSessionStatus(s)}
                                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                              >
                                {s.status === 'completed' ? 'Mark Planned' : 'Mark Completed'}
                              </button>
                              {confirmDeleteId === s.id ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyId === s.id}
                                    onClick={() => void handleDeleteSession(s)}
                                    className="text-rose-700 font-semibold hover:underline cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-slate-500 hover:underline cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(s.id)}
                                  className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                                  title="Delete session"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Revision Queue */}
      {subTab === 'revisions' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Spaced-Repetition Revision Queue ({filteredRevisions.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track active memory-retention stages and overdue chapter revisions.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(['all', 'pending', 'overdue', 'completed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setRevisionFilter(f)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    revisionFilter === f
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filteredRevisions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No spaced-repetition revision tasks match the selected filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Chapter &amp; Subject</th>
                    <th className="py-3 px-4 font-semibold">Student</th>
                    <th className="py-3 px-4 font-semibold">Stage / Interval</th>
                    <th className="py-3 px-4 font-semibold">Due Date</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRevisions.map((task) => {
                    const owner = userById.get(task.userId);
                    const isOverdue = task.status === 'pending' && task.dueDate < todayIso;
                    return (
                      <tr key={task.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{task.chapterTitle}</p>
                          <p className="text-[11px] text-slate-500">
                            {task.subject} · {task.bookTitle}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {owner?.fullName || 'Student'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                          Stage {task.stage} · {task.intervalDays}d
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          <span className={isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-700'}>
                            {task.dueDate}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {task.status === 'completed' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Completed
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                              <Clock className="w-3.5 h-3.5" />
                              Overdue
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-700">Pending</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {confirmDeleteId === task.id ? (
                            <span className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => void handleDeleteRevision(task)}
                                className="text-rose-700 font-semibold hover:underline cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-500 hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(task.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-700 cursor-pointer"
                              title="Remove revision task"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* AI Tutor Logs */}
      {subTab === 'assistant' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              AI Study Assistant Interaction Transcript ({filteredAssistant.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Recent questions and textbook-grounded answers audited across student accounts.
            </p>
          </div>
          {filteredAssistant.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No assistant conversation turns recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[36rem] overflow-y-auto">
              {filteredAssistant.slice(0, 150).map((msg) => {
                const owner = userById.get(msg.userId);
                return (
                  <div key={msg.id} className="p-5 hover:bg-slate-50/60">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold uppercase tracking-wide ${
                            msg.role === 'assistant' ? 'text-indigo-700' : 'text-slate-900'
                          }`}
                        >
                          {msg.role === 'assistant' ? 'AI Tutor' : owner?.fullName || 'Student'}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{msg.bookTitle || 'General Query'}</span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {formatAdminTimestamp(msg.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed line-clamp-4">
                      {msg.content}
                    </p>
                    {msg.citations && msg.citations.length > 0 && (
                      <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                        Citations: {msg.citations.slice(0, 4).join(' · ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
