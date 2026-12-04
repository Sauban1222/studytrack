import { useEffect, useState } from 'react';
import { BookmarkPlus, ClipboardCheck, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';
import {
  createNoteRecord,
  fetchBookChapters,
  fetchBookChunks,
} from '../../services/studyDb';
import type { BookChapter } from '../../types/study';

interface TestPrepResult {
  importantTopics: string[];
  importantDefinitions: Array<{
    term: string;
    definition: string;
    source: 'textbook' | 'supplementary';
  }>;
  formulaSheet: Array<{
    formula: string;
    explanation: string;
    variables: string;
    source: 'textbook' | 'supplementary';
  }>;
  importantQuestions: {
    short: string[];
    long: string[];
    conceptual: string[];
    numerical: string[];
  };
  quickRevisionMarkdown: string;
  mockTest: Array<{
    question: string;
    type: 'mcq' | 'short';
    options: string[];
    answer: string;
    marks: number;
  }>;
  supplementaryNotice: string;
}

export default function TestPrepPage() {
  const { user, profile } = useAuth();
  const { books } = useStudyData();

  const [bookId, setBookId] = useState('');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chapterId, setChapterId] = useState('');
  const [testDate, setTestDate] = useState('');
  const [prepLevel, setPrepLevel] = useState('Balanced Exam Prep');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TestPrepResult | null>(null);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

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

  const selectedBook = books.find((b) => b.id === bookId);
  const selectedChapter = chapters.find((c) => c.id === chapterId);

  const handleGenerate = async () => {
    if (!user || !selectedBook || !selectedChapter) {
      setError('Please select a textbook and chapter first.');
      return;
    }
    setError(null);
    setSavedMsg(null);
    setLoading(true);
    try {
      const chunks = await fetchBookChunks(user.uid, selectedBook.id);
      const relevant = chunks
        .filter(
          (c) =>
            c.content.toLowerCase().includes(selectedChapter.title.toLowerCase()) ||
            c.chunkIndex < 4
        )
        .slice(0, 5)
        .map((c) => `[Pages ${c.pageStart}-${c.pageEnd}]\n${c.content}`);

      const res = await apiPost<Record<string, unknown>, TestPrepResult>(
        '/api/ai/test-prep',
        {
          subject: selectedBook.subject,
          bookTitle: selectedBook.title,
          chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
          testDate: testDate || 'Upcoming',
          prepLevel,
          chapterDetails: {
            topics: selectedChapter.topics,
            definitions: selectedChapter.definitions,
            formulas: selectedChapter.formulas,
            keyConcepts: selectedChapter.keyConcepts,
          },
          passages: relevant,
        }
      );
      setResult(res);
      setRevealedAnswers({});
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate test preparation guide.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToNotes = async () => {
    if (!user || !result || !selectedBook || !selectedChapter) return;
    const md = [
      `## Quick Revision Guide\n${result.quickRevisionMarkdown}`,
      `## Important Topics\n${result.importantTopics.map((t) => `- ${t}`).join('\n')}`,
      `## Short Questions\n${result.importantQuestions.short.map((q) => `- ${q}`).join('\n')}`,
      `## Long & Conceptual Questions\n${[...result.importantQuestions.long, ...result.importantQuestions.conceptual].map((q) => `- ${q}`).join('\n')}`,
    ].join('\n\n');

    await createNoteRecord(user.uid, {
      noteType: 'test_prep',
      subject: selectedBook.subject,
      bookId: selectedBook.id,
      bookTitle: selectedBook.title,
      chapterId: selectedChapter.id,
      chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
      title: `Test Prep: ${selectedChapter.title}`,
      learningLevel: profile?.educationLevel || 'Student',
      language: profile?.preferredLanguage || 'English',
      examFocused: true,
      contentMarkdown: md,
      definitions: result.importantDefinitions.map((d) => `${d.term}: ${d.definition}`),
      formulas: result.formulaSheet.map((f) => `${f.formula} (${f.explanation})`),
      importantQuestions: [
        ...result.importantQuestions.short,
        ...result.importantQuestions.long,
      ],
    });
    setSavedMsg('Saved complete test preparation packet to AI Notes (ready for PDF export).');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          AI Test Preparation Center
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Select a textbook chapter and upcoming test date to generate grounded topics, definitions,
          formulas, practice questions, quick revision notes, and a mock test.
        </p>
      </div>

      {/* Selector Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Test Date</label>
            <input
              type="date"
              value={testDate}
              onChange={(e) => setTestDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Preparation Level
            </label>
            <select
              value={prepLevel}
              onChange={(e) => setPrepLevel(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="Last-Minute Crash Review">Last-Minute Crash Review</option>
              <option value="Balanced Exam Prep">Balanced Exam Prep</option>
              <option value="Deep Conceptual Mastery">Deep Conceptual Mastery</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !selectedChapter}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4" />
            {loading ? 'Preparing...' : 'Build Test Packet'}
          </button>
        </div>

        {error && <p className="mt-3 text-xs text-rose-700">{error}</p>}
      </section>

      {savedMsg && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {savedMsg}
        </div>
      )}

      {result && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl px-5 py-4">
            <p className="text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Source Attribution: </span>
              {result.supplementaryNotice}
            </p>
            <button
              type="button"
              onClick={handleSaveToNotes}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-white border border-indigo-200 rounded-lg hover:bg-indigo-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save to Notes &amp; Export PDF
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* A. Important Topics */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-3">
                A. Important Topics
              </h2>
              <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
                {result.importantTopics.map((topic, idx) => (
                  <li key={idx}>{topic}</li>
                ))}
              </ul>
            </section>

            {/* E. Quick Revision */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-3">
                E. Quick Revision Guide
              </h2>
              <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                {result.quickRevisionMarkdown}
              </p>
            </section>
          </div>

          {/* B. Important Definitions */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              B. Important Definitions
            </h2>
            <div className="divide-y divide-slate-200">
              {result.importantDefinitions.map((def, idx) => (
                <div key={idx} className="py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-slate-900">{def.term}: </span>
                    <span className="text-sm text-slate-700">{def.definition}</span>
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">
                    {def.source === 'textbook' ? 'Textbook' : 'AI Supplementary'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* C. Formula Sheet */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              C. Formula Sheet
            </h2>
            {result.formulaSheet.length === 0 ? (
              <p className="text-sm text-slate-500">No mathematical formulas detected in this chapter.</p>
            ) : (
              <div className="divide-y divide-slate-200">
                {result.formulaSheet.map((f, idx) => (
                  <div key={idx} className="py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-sm font-semibold text-indigo-800">{f.formula}</p>
                      <span className="text-xs text-slate-500">
                        {f.source === 'textbook' ? 'Textbook' : 'AI Supplementary'}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{f.explanation}</p>
                    <p className="text-xs text-slate-500">Variables: {f.variables}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* D. Important Questions */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              D. Important Examination Questions
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Short Questions</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
                  {result.importantQuestions.short.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Long Questions</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
                  {result.importantQuestions.long.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Conceptual Questions</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
                  {result.importantQuestions.conceptual.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Numerical / Applied Problems</h3>
                {result.importantQuestions.numerical.length === 0 ? (
                  <p className="text-slate-500">No numerical problems applicable for this chapter.</p>
                ) : (
                  <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
                    {result.importantQuestions.numerical.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* F. Mock Test */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              F. Chapter Mock Test
            </h2>
            <div className="divide-y divide-slate-200">
              {result.mockTest.map((item, idx) => {
                const shown = Boolean(revealedAnswers[idx]);
                return (
                  <div key={idx} className="py-4 space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <p className="text-sm font-medium text-slate-900">
                        {idx + 1}. {item.question}
                      </p>
                      <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                        {item.marks} marks
                      </span>
                    </div>
                    {item.options.length > 0 && (
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 pl-4">
                        {item.options.map((opt, oIdx) => (
                          <li key={oIdx}>• {opt}</li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedAnswers((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                    >
                      {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {shown ? 'Hide Model Answer' : 'Reveal Model Answer'}
                    </button>
                    {shown && (
                      <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                        Answer: {item.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
