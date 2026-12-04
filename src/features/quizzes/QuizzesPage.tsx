import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';
import {
  computeNextRevisionInterval,
  createQuizRecord,
  createRevisionTask,
  fetchBookChapters,
  fetchBookChunks,
  submitQuizAttempt,
} from '../../services/studyDb';
import type { BookChapter, Quiz, QuizAnswer, QuizQuestion } from '../../types/study';

export default function QuizzesPage() {
  const { user } = useAuth();
  const { books, quizzes } = useStudyData();

  const [bookId, setBookId] = useState('');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chapterId, setChapterId] = useState('');
  const [topicFocus, setTopicFocus] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [questionCount, setQuestionCount] = useState(5);
  const [timedMinutes, setTimedMinutes] = useState(10);
  const [types, setTypes] = useState<Array<'mcq' | 'true_false' | 'short_answer'>>([
    'mcq',
    'true_false',
  ]);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Active quiz state
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [revisionScheduledNotice, setRevisionScheduledNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!bookId && books.length > 0) {
      setBookId(books[0].id);
    }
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

  useEffect(() => {
    if (!activeQuiz || activeQuiz.status === 'completed' || secondsLeft === null) return;
    if (secondsLeft <= 0) {
      handleFinishQuiz();
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s !== null ? Math.max(0, s - 1) : null));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeQuiz, secondsLeft]);

  const selectedBook = books.find((b) => b.id === bookId);
  const selectedChapter = chapters.find((c) => c.id === chapterId);

  const toggleType = (t: 'mcq' | 'true_false' | 'short_answer') => {
    setTypes((prev) =>
      prev.includes(t)
        ? prev.length > 1
          ? prev.filter((item) => item !== t)
          : prev
        : [...prev, t]
    );
  };

  const handleGenerateQuiz = async () => {
    if (!user || !selectedBook || !selectedChapter) {
      setError('Select a textbook and chapter first.');
      return;
    }
    setError(null);
    setGenerating(true);
    setRevisionScheduledNotice(null);
    try {
      const chunks = await fetchBookChunks(user.uid, selectedBook.id);
      const passages = chunks
        .slice(0, 5)
        .map((c) => `[Pages ${c.pageStart}-${c.pageEnd}]\n${c.content}`);

      const res = await apiPost<
        Record<string, unknown>,
        { questions: QuizQuestion[] }
      >('/api/ai/generate-quiz', {
        subject: selectedBook.subject,
        bookTitle: selectedBook.title,
        chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
        topic: topicFocus.trim(),
        difficulty,
        questionCount,
        questionTypes: types,
        passages,
        chapterTopics: selectedChapter.topics,
      });

      const id = await createQuizRecord(user.uid, {
        subject: selectedBook.subject,
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        chapterId: selectedChapter.id,
        chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
        topic: topicFocus.trim() || selectedChapter.title,
        difficulty,
        questionCount: res.questions.length,
        timedMinutes,
        questions: res.questions,
        totalQuestions: res.questions.length,
      });

      const created: Quiz = {
        id,
        userId: user.uid,
        subject: selectedBook.subject,
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        chapterId: selectedChapter.id,
        chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
        topic: topicFocus.trim() || selectedChapter.title,
        difficulty,
        questionCount: res.questions.length,
        timedMinutes,
        questions: res.questions,
        answers: [],
        score: 0,
        totalQuestions: res.questions.length,
        percentage: 0,
        weakTopics: [],
        recommendations: [],
        status: 'ready',
      };

      setActiveQuiz(created);
      setCurrentIndex(0);
      setUserAnswers({});
      setConfirmSubmit(false);
      setSecondsLeft(timedMinutes > 0 ? timedMinutes * 60 : null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setGenerating(false);
    }
  };

  const handleFinishQuiz = async () => {
    if (!user || !activeQuiz || activeQuiz.status === 'completed') return;
    const evaluated: QuizAnswer[] = activeQuiz.questions.map((q) => {
      const given = (userAnswers[q.id] ?? '').trim();
      let isCorrect = false;
      if (q.type === 'short_answer') {
        const expectedWords = q.correctAnswer
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 3);
        const givenLower = given.toLowerCase();
        const matches = expectedWords.filter((w) => givenLower.includes(w));
        isCorrect =
          givenLower === q.correctAnswer.toLowerCase() ||
          (expectedWords.length > 0 && matches.length >= Math.ceil(expectedWords.length * 0.5));
      } else {
        isCorrect = given.toLowerCase() === q.correctAnswer.trim().toLowerCase();
      }
      return { questionId: q.id, userAnswer: given, isCorrect };
    });

    const score = evaluated.filter((a) => a.isCorrect).length;
    const total = activeQuiz.questions.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

    const weakSet = new Set<string>();
    activeQuiz.questions.forEach((q, idx) => {
      if (!evaluated[idx].isCorrect && q.topicReference) {
        weakSet.add(q.topicReference);
      }
    });
    const weakTopics = Array.from(weakSet);
    const recommendations =
      weakTopics.length > 0
        ? weakTopics.map((wt) => `Review "${wt}" in ${activeQuiz.chapterTitle} before next exam.`)
        : ['Strong mastery demonstrated. Schedule a spaced-repetition review in 7 days.'];

    await submitQuizAttempt(
      user.uid,
      activeQuiz,
      evaluated,
      score,
      percentage,
      weakTopics,
      recommendations
    );

    setActiveQuiz({
      ...activeQuiz,
      answers: evaluated,
      score,
      percentage,
      weakTopics,
      recommendations,
      status: 'completed',
    });
    setConfirmSubmit(false);
    setSecondsLeft(null);
  };

  const handleScheduleRevisionFromQuiz = async (quiz: Quiz) => {
    if (!user) return;
    const interval = computeNextRevisionInterval(1, quiz.difficulty, quiz.percentage, quiz.percentage >= 75 ? 4 : 2);
    const due = new Date();
    due.setDate(due.getDate() + interval);
    await createRevisionTask(user.uid, {
      bookId: quiz.bookId,
      bookTitle: quiz.bookTitle,
      chapterId: quiz.chapterId,
      chapterTitle: quiz.chapterTitle,
      subject: quiz.subject,
      stage: 1,
      intervalDays: interval,
      dueDate: due.toISOString().slice(0, 10),
      difficulty: quiz.difficulty,
      lastQuizScore: quiz.percentage,
      confidence: quiz.percentage >= 80 ? 4 : quiz.percentage >= 50 ? 3 : 2,
      status: 'pending',
    });
    setRevisionScheduledNotice(
      `Scheduled adaptive revision for ${quiz.chapterTitle} on ${due.toISOString().slice(0, 10)} (in ${interval} day${interval === 1 ? '' : 's'}).`
    );
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">AI Quiz Generator</h1>
          <p className="text-sm text-slate-600 mt-1">
            Generate chapter-specific quizzes grounded in your uploaded textbooks, take timed
            attempts, and track weak topics.
          </p>
        </div>
        {activeQuiz && (
          <button
            type="button"
            onClick={() => {
              setActiveQuiz(null);
              setSecondsLeft(null);
            }}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 cursor-pointer self-start"
          >
            Back to Generator
          </button>
        )}
      </div>

      {/* Generator Form */}
      {!activeQuiz && (
        <>
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Configure Chapter Quiz
            </h2>

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                      {b.title} ({b.subject})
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

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Topic Focus (optional)
                </label>
                <input
                  type="text"
                  value={topicFocus}
                  onChange={(e) => setTopicFocus(e.target.value)}
                  placeholder="All chapter topics"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Number of Questions
                </label>
                <select
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white"
                >
                  <option value={5}>5 Questions</option>
                  <option value={10}>10 Questions</option>
                  <option value={15}>15 Questions</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Timer Option
                </label>
                <select
                  value={timedMinutes}
                  onChange={(e) => setTimedMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white"
                >
                  <option value={0}>Untimed</option>
                  <option value={10}>10 Minutes</option>
                  <option value={20}>20 Minutes</option>
                  <option value={30}>30 Minutes</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Question Types
                </label>
                <div className="flex flex-wrap gap-3 pt-1">
                  {[
                    { id: 'mcq', label: 'Multiple Choice' },
                    { id: 'true_false', label: 'True / False' },
                    { id: 'short_answer', label: 'Short Answer' },
                  ].map((qt) => (
                    <label
                      key={qt.id}
                      className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={types.includes(qt.id as 'mcq' | 'true_false' | 'short_answer')}
                        onChange={() =>
                          toggleType(qt.id as 'mcq' | 'true_false' | 'short_answer')
                        }
                        className="rounded border-slate-300 text-indigo-700"
                      />
                      {qt.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleGenerateQuiz}
                disabled={generating || !selectedChapter}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
              >
                {generating ? 'Generating Quiz...' : 'Generate & Start Quiz'}
              </button>
            </div>
          </section>

          {/* Past Quizzes */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              Saved Quizzes &amp; Attempts ({quizzes.length})
            </h2>
            {quizzes.length === 0 ? (
              <p className="text-sm text-slate-500">
                No quizzes generated yet. Generate your first chapter quiz above.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {quizzes.map((q) => (
                  <div
                    key={q.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {q.subject} · {q.chapterTitle}
                      </p>
                      <p className="text-xs text-slate-500">
                        {q.totalQuestions} questions · {q.difficulty} ·{' '}
                        {q.status === 'completed'
                          ? `Score: ${q.score}/${q.totalQuestions} (${q.percentage}%)`
                          : 'Ready to attempt'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuiz(q);
                        setCurrentIndex(0);
                        setUserAnswers({});
                        setConfirmSubmit(false);
                        setSecondsLeft(
                          q.status === 'ready' && q.timedMinutes > 0 ? q.timedMinutes * 60 : null
                        );
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-50 cursor-pointer self-start"
                    >
                      {q.status === 'completed' ? 'Review Results' : 'Resume Quiz'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Active Quiz Runner */}
      {activeQuiz && activeQuiz.status === 'ready' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs font-medium text-indigo-700">
                {activeQuiz.subject} · {activeQuiz.chapterTitle}
              </p>
              <p className="font-mono tabular-nums text-xs text-slate-500 mt-0.5">
                Question {currentIndex + 1} of {activeQuiz.questions.length}
              </p>
            </div>
            {secondsLeft !== null && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 font-mono tabular-nums text-xs font-semibold text-slate-900">
                <Clock className="w-3.5 h-3.5 text-indigo-700" />
                {formatTimer(secondsLeft)}
              </div>
            )}
          </div>

          {/* Question Navigation Pills */}
          <div className="flex flex-wrap gap-1.5">
            {activeQuiz.questions.map((q, idx) => {
              const answered = Boolean(userAnswers[q.id]?.trim());
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`w-8 h-8 rounded-lg font-mono text-xs font-medium border cursor-pointer ${
                    currentIndex === idx
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : answered
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Current Question */}
          {(() => {
            const q = activeQuiz.questions[currentIndex];
            if (!q) return null;
            return (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Topic: {q.topicReference} · {q.difficulty}
                </p>
                <h2 className="font-display text-lg font-semibold text-slate-900">{q.question}</h2>

                {q.type === 'short_answer' ? (
                  <textarea
                    rows={3}
                    value={userAnswers[q.id] ?? ''}
                    onChange={(e) =>
                      setUserAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="Type your concise answer..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                ) : (
                  <div className="space-y-2.5">
                    {q.options.map((opt) => {
                      const chosen = userAnswers[q.id] === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setUserAnswers((prev) => ({ ...prev, [q.id]: opt }))
                          }
                          className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors cursor-pointer ${
                            chosen
                              ? 'border-indigo-700 bg-indigo-50 text-slate-900 font-medium'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Previous / Next / Submit */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous
              </button>
              <button
                type="button"
                disabled={currentIndex === activeQuiz.questions.length - 1}
                onClick={() =>
                  setCurrentIndex((i) => Math.min(activeQuiz.questions.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {confirmSubmit ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-600">
                  Answered {Object.values(userAnswers).filter(Boolean).length}/
                  {activeQuiz.questions.length}. Submit now?
                </span>
                <button
                  type="button"
                  onClick={handleFinishQuiz}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                >
                  Confirm Submit
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSubmit(false)}
                  className="px-3 py-2 text-xs text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmSubmit(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
              >
                Submit Quiz
              </button>
            )}
          </div>
        </section>
      )}

      {/* Quiz Result Page */}
      {activeQuiz && activeQuiz.status === 'completed' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Total Score</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-slate-900">
                  {activeQuiz.score}/{activeQuiz.totalQuestions}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Percentage</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-indigo-700">
                  {activeQuiz.percentage}%
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Correct</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700">
                  {activeQuiz.score}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Incorrect</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-rose-700">
                  {activeQuiz.totalQuestions - activeQuiz.score}
                </p>
              </div>
            </div>

            <div className="pt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">Weak Topics</h3>
                {activeQuiz.weakTopics.length === 0 ? (
                  <p className="text-xs text-emerald-700">No weak topics identified in this attempt.</p>
                ) : (
                  <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                    {activeQuiz.weakTopics.map((wt, i) => (
                      <li key={i}>{wt}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  Revision Recommendations
                </h3>
                <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1 mb-3">
                  {activeQuiz.recommendations.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => handleScheduleRevisionFromQuiz(activeQuiz)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Schedule Adaptive Revision
                </button>
                {revisionScheduledNotice && (
                  <p className="text-xs text-emerald-700 mt-2">{revisionScheduledNotice}</p>
                )}
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 divide-y divide-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900 pb-3">
              Answer Explanations
            </h3>
            {activeQuiz.questions.map((q, idx) => {
              const ans = activeQuiz.answers[idx];
              const ok = ans?.isCorrect;
              return (
                <div key={q.id} className="py-4 space-y-1.5">
                  <div className="flex items-start gap-2.5">
                    {ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    )}
                    <p className="text-sm font-medium text-slate-900">
                      {idx + 1}. {q.question}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 pl-6">
                    Your Answer:{' '}
                    <span className="font-medium text-slate-900">
                      {ans?.userAnswer || 'No answer'}
                    </span>{' '}
                    · Correct Answer:{' '}
                    <span className="font-semibold text-emerald-800">{q.correctAnswer}</span>
                  </p>
                  <p className="text-xs text-slate-600 pl-6 leading-relaxed">{q.explanation}</p>
                </div>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}
