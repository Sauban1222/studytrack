import { useEffect, useState } from 'react';
import { CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import {
  completeRevisionAndScheduleNext,
  computeNextRevisionInterval,
  createRevisionTask,
  fetchBookChapters,
} from '../../services/studyDb';
import type { BookChapter, RevisionTask } from '../../types/study';

export default function RevisionPage() {
  const { user } = useAuth();
  const { books, revisionTasks } = useStudyData();

  const [bookId, setBookId] = useState('');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chapterId, setChapterId] = useState('');
  const [confidenceMap, setConfidenceMap] = useState<Record<string, number>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!bookId && books.length > 0) setBookId(books[0].id);
  }, [books, bookId]);

  useEffect(() => {
    if (!user || !bookId) {
      setChapters([]);
      setChapterId('');
      return;
    }
    fetchBookChapters(user.uid, bookId).then((list) => {
      setChapters(list);
      setChapterId(list[0]?.id || '');
    });
  }, [user, bookId]);

  const pendingTasks = revisionTasks.filter((t) => t.status === 'pending');
  const completedTasks = revisionTasks.filter((t) => t.status === 'completed');

  const handleAddRevision = async () => {
    if (!user) return;
    const book = books.find((b) => b.id === bookId);
    const ch = chapters.find((c) => c.id === chapterId);
    if (!book || !ch) return;

    const interval = computeNextRevisionInterval(1, ch.difficulty, 0, ch.confidenceLevel);
    const due = new Date();
    due.setDate(due.getDate() + interval);

    await createRevisionTask(user.uid, {
      bookId: book.id,
      bookTitle: book.title,
      chapterId: ch.id,
      chapterTitle: `Chapter ${ch.chapterNumber}: ${ch.title}`,
      subject: book.subject,
      stage: 1,
      intervalDays: interval,
      dueDate: due.toISOString().slice(0, 10),
      difficulty: ch.difficulty,
      lastQuizScore: 0,
      confidence: ch.confidenceLevel,
      status: 'pending',
    });

    setStatusMessage(
      `Scheduled Stage 1 spaced revision for "${ch.title}" on ${due.toISOString().slice(0, 10)}.`
    );
  };

  const handleCompleteRevision = async (task: RevisionTask) => {
    if (!user) return;
    const conf = confidenceMap[task.id] ?? task.confidence;
    await completeRevisionAndScheduleNext(user.uid, task, conf);
    setStatusMessage(
      task.stage < 6
        ? `Completed Stage ${task.stage} for "${task.chapterTitle}" and scheduled Stage ${task.stage + 1}.`
        : `Completed final Stage 6 mastery cycle for "${task.chapterTitle}".`
    );
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Smart Spaced-Repetition Revision
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Schedules 1, 3, 7, 14, 28, and 45-day reviews calibrated to chapter difficulty, quiz
          performance, and your confidence level.
        </p>
      </div>

      {statusMessage && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {statusMessage}
        </div>
      )}

      {/* Schedule Chapter into Revision Queue */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-3">
          Enqueue Chapter for Spaced Repetition
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Textbook</label>
            <select
              value={bookId}
              onChange={(e) => setBookId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Select book</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Chapter</label>
            <select
              value={chapterId}
              onChange={(e) => setChapterId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Select chapter</option>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  Ch {c.chapterNumber}: {c.title}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleAddRevision}
            disabled={!chapterId}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add to Revision Queue
          </button>
        </div>
      </section>

      {/* Pending Revisions */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Upcoming &amp; Due Revisions ({pendingTasks.length})
          </h2>
          <RefreshCw className="w-4 h-4 text-slate-400" />
        </div>

        {pendingTasks.length === 0 ? (
          <p className="text-sm text-slate-500">
            No pending revision tasks. Complete a chapter in My Library or enqueue one above.
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingTasks.map((task) => {
              const isOverdue = task.dueDate <= todayIso;
              const conf = confidenceMap[task.id] ?? task.confidence;
              return (
                <div
                  key={task.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-0.5">
                      <span className="font-medium text-indigo-700">{task.subject}</span>
                      <span>·</span>
                      <span>
                        Stage {task.stage} ({task.intervalDays}d interval)
                      </span>
                      <span>·</span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          isOverdue ? 'text-amber-700' : 'text-slate-700'
                        }`}
                      >
                        Due {task.dueDate}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{task.chapterTitle}</p>
                    <p className="text-xs text-slate-500">
                      {task.bookTitle} · Difficulty: {task.difficulty}
                      {task.lastQuizScore > 0 ? ` · Last Quiz: ${task.lastQuizScore}%` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <label className="text-xs text-slate-600 flex items-center gap-2">
                      Confidence:
                      <select
                        value={conf}
                        onChange={(e) =>
                          setConfidenceMap((prev) => ({
                            ...prev,
                            [task.id]: Number(e.target.value),
                          }))
                        }
                        className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value={1}>1 — Low</option>
                        <option value={2}>2 — Shaky</option>
                        <option value={3}>3 — Moderate</option>
                        <option value={4}>4 — Good</option>
                        <option value={5}>5 — Mastered</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleCompleteRevision(task)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Revised
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Revision History */}
      {completedTasks.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-3">
            Completed Revision Sessions ({completedTasks.length})
          </h2>
          <div className="divide-y divide-slate-200">
            {completedTasks.slice(0, 10).map((task) => (
              <div key={task.id} className="py-2.5 flex items-center justify-between text-xs">
                <span className="text-slate-800 font-medium">
                  {task.subject} · {task.chapterTitle} (Stage {task.stage})
                </span>
                <span className="text-emerald-700 font-medium">Completed</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
