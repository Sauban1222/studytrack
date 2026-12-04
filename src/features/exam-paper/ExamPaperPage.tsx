import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckSquare,
  Download,
  Edit3,
  FileDown,
  FileText,
  Printer,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';
import {
  exportExamPaperToMarkdown,
  exportExamPaperToPdf,
} from '../../services/pdfExport';
import {
  createExamPaper,
  deleteExamPaper,
  fetchBookById,
  fetchBookChapters,
  fetchBookChunks,
  updateExamPaperMeta,
} from '../../services/studyDb';
import type {
  Book,
  BookChapter,
  ExamPaper,
  ExamPaperLongQuestion,
  ExamPaperMcq,
  ExamPaperShortQuestion,
} from '../../types/study';

interface GenerateExamPaperResponse {
  title: string;
  instructions: string;
  totalMarks: number;
  mcqs: ExamPaperMcq[];
  shortQuestions: ExamPaperShortQuestion[];
  longQuestions: ExamPaperLongQuestion[];
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export default function ExamPaperPage() {
  const { user, profile } = useAuth();
  const { books, examPapers } = useStudyData();
  const [searchParams] = useSearchParams();

  const [bookId, setBookId] = useState<string>(searchParams.get('bookId') || '');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);

  const [subject, setSubject] = useState(profile?.subjects?.[0] || 'Physics');
  const [title, setTitle] = useState('');
  const [institution, setInstitution] = useState('StudyGenius Academic Assessment');
  const [customPrompt, setCustomPrompt] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'balanced' | 'hard'>('balanced');
  const [durationMinutes, setDurationMinutes] = useState(90);

  const [mcqCount, setMcqCount] = useState(10);
  const [mcqMarks, setMcqMarks] = useState(1);
  const [shortCount, setShortCount] = useState(5);
  const [shortMarks, setShortMarks] = useState(3);
  const [longCount, setLongCount] = useState(3);
  const [longMarks, setLongMarks] = useState(10);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPaper, setSelectedPaper] = useState<ExamPaper | null>(null);
  const [viewMode, setViewMode] = useState<'paper' | 'key'>('paper');
  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editInstitution, setEditInstitution] = useState('');
  const [editInstructions, setEditInstructions] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [externalBook, setExternalBook] = useState<Book | null>(null);

  useEffect(() => {
    const paramBook = searchParams.get('bookId');
    if (paramBook) {
      setBookId(paramBook);
    } else if (!bookId && books.length > 0) {
      setBookId(books[0].id);
    }
  }, [books, bookId, searchParams]);

  useEffect(() => {
    if (!bookId || books.some((b) => b.id === bookId)) {
      setExternalBook(null);
      return;
    }
    fetchBookById(bookId)
      .then((b) => setExternalBook(b))
      .catch(() => setExternalBook(null));
  }, [bookId, books]);

  useEffect(() => {
    const paramPaper = searchParams.get('paperId');
    if (paramPaper && examPapers.length > 0) {
      const found = examPapers.find((p) => p.id === paramPaper);
      if (found) {
        setSelectedPaper(found);
        return;
      }
    }
    if (!selectedPaper && examPapers.length > 0) {
      setSelectedPaper(examPapers[0]);
    }
  }, [examPapers, selectedPaper, searchParams]);

  const selectedBook = useMemo(
    () => books.find((b) => b.id === bookId) || (externalBook?.id === bookId ? externalBook : undefined),
    [books, bookId, externalBook]
  );

  useEffect(() => {
    if (!user || !selectedBook) {
      setChapters([]);
      setSelectedChapterIds([]);
      return;
    }
    setSubject(selectedBook.subject);
    fetchBookChapters(selectedBook.userId, selectedBook.id).then((list) => {
      setChapters(list);
      setSelectedChapterIds(list.slice(0, 3).map((c) => c.id));
    });
  }, [user, selectedBook]);

  const filteredPapers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return examPapers;
    return examPapers.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.bookTitle.toLowerCase().includes(q)
    );
  }, [examPapers, searchQuery]);

  const targetTotalMarks = mcqCount * mcqMarks + shortCount * shortMarks + longCount * longMarks;

  const toggleChapter = (id: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyPreset = (preset: 'board' | 'mcq' | 'subjective') => {
    if (preset === 'board') {
      setMcqCount(10);
      setMcqMarks(1);
      setShortCount(5);
      setShortMarks(3);
      setLongCount(3);
      setLongMarks(10);
      setDurationMinutes(120);
      setCustomPrompt(
        'Create a balanced board-style examination paper with Section A MCQs, Section B short conceptual questions, and Section C long structured/numerical questions.'
      );
    } else if (preset === 'mcq') {
      setMcqCount(15);
      setMcqMarks(1);
      setShortCount(0);
      setLongCount(0);
      setDurationMinutes(30);
      setCustomPrompt('Create a fast-paced 15-question objective MCQ diagnostic test with tricky distractors.');
    } else {
      setMcqCount(0);
      setShortCount(6);
      setShortMarks(4);
      setLongCount(3);
      setLongMarks(12);
      setDurationMinutes(90);
      setCustomPrompt('Create a subjective analytical paper focused on definitions, derivations, and long essay/problem questions.');
    }
  };

  const handleGeneratePaper = async () => {
    if (!user) return;
    const cleanSubject = subject.trim() || selectedBook?.subject || 'General Studies';
    if (mcqCount + shortCount + longCount < 1 && !customPrompt.trim()) {
      setError('Specify at least one question count or write instructions in the AI prompt box.');
      return;
    }

    setError(null);
    setToast(null);
    setGenerating(true);

    try {
      let passages: string[] = [];
      let chosenChapters: BookChapter[] = [];

      if (selectedBook) {
        chosenChapters = chapters.filter((c) => selectedChapterIds.includes(c.id));
        if (chosenChapters.length === 0) chosenChapters = chapters.slice(0, 3);
        const chunks = await fetchBookChunks(selectedBook.userId, selectedBook.id);
        passages = chunks
          .slice(0, 8)
          .map((c) => `[Pages ${c.pageStart}-${c.pageEnd}]\n${c.content}`);
      }

      const chapterData = {
        topics: chosenChapters.flatMap((c) => c.topics).slice(0, 60),
        definitions: chosenChapters.flatMap((c) => c.definitions).slice(0, 60),
        formulas: chosenChapters.flatMap((c) => c.formulas).slice(0, 60),
        potentialQuestions: chosenChapters.flatMap((c) => c.potentialQuestions).slice(0, 50),
      };

      const generated = await apiPost<Record<string, unknown>, GenerateExamPaperResponse>(
        '/api/ai/generate-exam-paper',
        {
          title: title.trim(),
          institution: institution.trim(),
          subject: cleanSubject,
          bookTitle: selectedBook?.title || '',
          chapterTitles: chosenChapters.map((c) => `Ch ${c.chapterNumber}: ${c.title}`),
          customPrompt: customPrompt.trim(),
          difficulty,
          durationMinutes,
          mcqCount,
          mcqMarks,
          shortCount,
          shortMarks,
          longCount,
          longMarks,
          passages,
          chapterData,
        }
      );

      const chapterTitles = chosenChapters.map((c) => `Ch ${c.chapterNumber}: ${c.title}`);
      const paperPayload = {
        title: generated.title || title.trim() || `${cleanSubject} Exam Paper`,
        institution: institution.trim() || 'StudyGenius Academic Assessment',
        subject: cleanSubject,
        bookId: selectedBook?.id || '',
        bookTitle: selectedBook?.title || '',
        chapterTitles,
        customPrompt: customPrompt.trim(),
        difficulty,
        durationMinutes,
        totalMarks: generated.totalMarks,
        instructions: generated.instructions,
        mcqs: generated.mcqs,
        shortQuestions: generated.shortQuestions,
        longQuestions: generated.longQuestions,
      };

      const savedId = await createExamPaper(
        user.uid,
        profile?.fullName || user.displayName || 'Student',
        paperPayload
      );

      setSelectedPaper({
        id: savedId,
        userId: user.uid,
        authorName: profile?.fullName || user.displayName || 'Student',
        ...paperPayload,
      });
      setViewMode('paper');
      setToast('Exam paper generated and saved to your archive. Ready for PDF download.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate exam paper.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveMeta = async () => {
    if (!selectedPaper) return;
    await updateExamPaperMeta(selectedPaper.id, {
      title: editTitle,
      institution: editInstitution,
      instructions: editInstructions,
    });
    setSelectedPaper({
      ...selectedPaper,
      title: editTitle,
      institution: editInstitution,
      instructions: editInstructions,
    });
    setEditingMeta(false);
    setToast('Paper header and instructions updated.');
  };

  const handleDeletePaper = async (paperId: string) => {
    await deleteExamPaper(paperId);
    setConfirmDeleteId(null);
    if (selectedPaper?.id === paperId) {
      setSelectedPaper(null);
    }
    setToast('Saved paper deleted.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-700 mb-1">AI Paper Setter</p>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            AI Exam Paper Generator
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Tell AI what kind of exam paper you need — MCQs, short questions, long questions, and answer key — saved and ready to download.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyPreset('board')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Board Pattern
          </button>
          <button
            type="button"
            onClick={() => applyPreset('mcq')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            MCQ Only
          </button>
          <button
            type="button"
            onClick={() => applyPreset('subjective')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Short + Long Subjective
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}
      {toast && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {toast}
        </div>
      )}

      {/* Paper Generator Configurator */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <label className="block text-xs font-semibold text-slate-800 mb-1.5">
            Instructions for AI Paper Setter
          </label>
          <textarea
            rows={2}
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="e.g., Make a final term paper with 10 conceptual MCQs, 5 short reasoning questions, and 3 long numerical/essay questions covering chapters 1–3..."
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Source Textbook
            </label>
            <select
              value={bookId}
              onChange={(e) => setBookId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Custom Topic (No Book)</option>
              {externalBook && !books.some((b) => b.id === externalBook.id) && (
                <option value={externalBook.id}>
                  {externalBook.title} ({externalBook.subject})
                </option>
              )}
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.subject})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Physics, Calculus, Biology..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Paper Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Mid-Term Examination 2026"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Institution Header</label>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Academy / University Name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {selectedBook && chapters.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-700">
                Include Textbook Chapters ({selectedChapterIds.length}/{chapters.length} selected)
              </span>
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedChapterIds(chapters.map((c) => c.id))}
                  className="text-indigo-700 hover:underline cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedChapterIds([])}
                  className="text-slate-500 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-36 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-lg">
              {chapters.map((ch) => {
                const checked = selectedChapterIds.includes(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => toggleChapter(ch.id)}
                    className={`flex items-center gap-2 text-left px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                      checked
                        ? 'bg-indigo-50 text-indigo-900 border border-indigo-200 font-medium'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <CheckSquare
                      className={`w-3.5 h-3.5 shrink-0 ${
                        checked ? 'text-indigo-700' : 'text-slate-300'
                      }`}
                    />
                    <span className="truncate">
                      Ch {ch.chapterNumber}: {ch.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">MCQs</label>
            <input
              type="number"
              min={0}
              max={40}
              value={mcqCount}
              onChange={(e) => setMcqCount(Math.max(0, Number(e.target.value)))}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">MCQ Marks</label>
            <input
              type="number"
              min={1}
              max={10}
              value={mcqMarks}
              onChange={(e) => setMcqMarks(Math.max(1, Number(e.target.value)))}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Short Qs</label>
            <input
              type="number"
              min={0}
              max={30}
              value={shortCount}
              onChange={(e) => setShortCount(Math.max(0, Number(e.target.value)))}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Short Marks</label>
            <input
              type="number"
              min={1}
              max={20}
              value={shortMarks}
              onChange={(e) => setShortMarks(Math.max(1, Number(e.target.value)))}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Long Qs</label>
            <input
              type="number"
              min={0}
              max={20}
              value={longCount}
              onChange={(e) => setLongCount(Math.max(0, Number(e.target.value)))}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Long Marks</label>
            <input
              type="number"
              min={1}
              max={30}
              value={longMarks}
              onChange={(e) => setLongMarks(Math.max(1, Number(e.target.value)))}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Duration (m)</label>
            <input
              type="number"
              min={5}
              max={360}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Math.max(5, Number(e.target.value)))}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'easy' | 'balanced' | 'hard')}
              className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="easy">Easy</option>
              <option value="balanced">Balanced</option>
              <option value="hard">Hard</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Target Structure: {mcqCount} MCQs · {shortCount} Short · {longCount} Long ·{' '}
            <span className="font-semibold text-slate-900">{targetTotalMarks} Total Marks</span>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={handleGeneratePaper}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? 'Generating & Saving Paper...' : 'Generate & Save Exam Paper'}
          </button>
        </div>
      </div>

      {/* Saved Papers & Formal Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Papers Sidebar */}
        <div className="lg:col-span-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search saved papers..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>

          {filteredPapers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
              No saved exam papers yet. Configure sections above and click Generate.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredPapers.map((p) => {
                const active = selectedPaper?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPaper(p);
                      setEditingMeta(false);
                      setConfirmDeleteId(null);
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-50/60 border-indigo-300'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900 truncate">{p.title}</p>
                    <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      {p.subject} · {p.totalMarks} Marks · {p.durationMinutes}m
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {p.mcqs.length} MCQs · {p.shortQuestions.length} Short · {p.longQuestions.length} Long
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Paper Preview & Downloads */}
        <div className="lg:col-span-8">
          {!selectedPaper ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm text-slate-600">
                Select a saved exam paper or generate a new one to preview and download PDFs.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {/* Action Toolbar */}
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewMode('paper')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      viewMode === 'paper'
                        ? 'bg-indigo-700 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Question Paper
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('key')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      viewMode === 'key'
                        ? 'bg-indigo-700 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Answer Key & Rubric
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportExamPaperToPdf(selectedPaper, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Question PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => exportExamPaperToPdf(selectedPaper, true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    PDF + Answer Key
                  </button>
                  <button
                    type="button"
                    onClick={() => exportExamPaperToMarkdown(selectedPaper, true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    .MD File
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMeta(!editingMeta);
                      setEditTitle(selectedPaper.title);
                      setEditInstitution(selectedPaper.institution);
                      setEditInstructions(selectedPaper.instructions);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  {confirmDeleteId === selectedPaper.id ? (
                    <button
                      type="button"
                      onClick={() => handleDeletePaper(selectedPaper.id)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-lg cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedPaper.id)}
                      aria-label="Delete paper"
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {editingMeta && (
                <div className="p-6 bg-slate-50 border-b border-slate-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Paper Title
                      </label>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Institution
                      </label>
                      <input
                        type="text"
                        value={editInstitution}
                        onChange={(e) => setEditInstitution(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Instructions
                    </label>
                    <textarea
                      rows={2}
                      value={editInstructions}
                      onChange={(e) => setEditInstructions(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setEditingMeta(false)}
                      className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveMeta}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-lg cursor-pointer"
                    >
                      Save Header
                    </button>
                  </div>
                </div>
              )}

              {/* Formal Paper Document */}
              <div className="p-8 space-y-7">
                <div className="text-center border-b border-slate-200 pb-6">
                  <p className="text-xs font-bold tracking-wider text-indigo-700 uppercase">
                    {selectedPaper.institution || 'StudyGenius Academic Assessment'}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                    {selectedPaper.title}
                  </h2>
                  <p className="text-xs text-slate-600 mt-2 font-mono tabular-nums">
                    Subject: {selectedPaper.subject} · Time Allowed: {selectedPaper.durationMinutes} mins · Maximum Marks: {selectedPaper.totalMarks}
                  </p>
                  {selectedPaper.bookTitle && (
                    <p className="text-xs text-slate-500 mt-1">
                      Source: {selectedPaper.bookTitle}
                      {selectedPaper.chapterTitles.length
                        ? ` (${selectedPaper.chapterTitles.join(', ')})`
                        : ''}
                    </p>
                  )}
                </div>

                {viewMode === 'paper' ? (
                  <>
                    <div className="flex flex-wrap justify-between gap-4 text-xs text-slate-600 border-b border-slate-100 pb-4">
                      <span>Candidate Name: _______________________________</span>
                      <span>Roll / Student ID: ___________________</span>
                    </div>

                    {selectedPaper.instructions && (
                      <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                        <span className="font-semibold text-slate-900">General Instructions: </span>
                        {selectedPaper.instructions}
                      </div>
                    )}

                    {/* Section A: MCQs */}
                    {selectedPaper.mcqs.length > 0 && (
                      <section className="space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <h3 className="font-display text-sm font-bold text-slate-900 uppercase tracking-wide">
                            Section A — Multiple Choice Questions
                          </h3>
                          <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                            [{selectedPaper.mcqs.reduce((s, q) => s + q.marks, 0)} Marks]
                          </span>
                        </div>
                        <div className="space-y-4">
                          {selectedPaper.mcqs.map((m, idx) => (
                            <div key={idx} className="text-sm text-slate-800">
                              <p className="font-medium text-slate-900">
                                {idx + 1}. {m.question}{' '}
                                <span className="text-xs font-mono text-slate-500">[{m.marks}m]</span>
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2 pl-4">
                                {m.options.map((opt, oi) => (
                                  <p key={oi} className="text-xs text-slate-700">
                                    ({OPTION_LETTERS[oi] ?? oi + 1}) {opt}
                                  </p>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Section B: Short Questions */}
                    {selectedPaper.shortQuestions.length > 0 && (
                      <section className="space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <h3 className="font-display text-sm font-bold text-slate-900 uppercase tracking-wide">
                            Section B — Short Answer Questions
                          </h3>
                          <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                            [{selectedPaper.shortQuestions.reduce((s, q) => s + q.marks, 0)} Marks]
                          </span>
                        </div>
                        <div className="space-y-3">
                          {selectedPaper.shortQuestions.map((sq, idx) => (
                            <div
                              key={idx}
                              className="flex items-start justify-between gap-4 text-sm text-slate-900"
                            >
                              <p>
                                Q{idx + 1}. {sq.question}
                              </p>
                              <span className="text-xs font-mono font-semibold text-slate-600 shrink-0 tabular-nums">
                                [{sq.marks} Marks]
                              </span>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Section C: Long Questions */}
                    {selectedPaper.longQuestions.length > 0 && (
                      <section className="space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <h3 className="font-display text-sm font-bold text-slate-900 uppercase tracking-wide">
                            Section C — Long / Structured Questions
                          </h3>
                          <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                            [{selectedPaper.longQuestions.reduce((s, q) => s + q.marks, 0)} Marks]
                          </span>
                        </div>
                        <div className="space-y-3">
                          {selectedPaper.longQuestions.map((lq, idx) => (
                            <div
                              key={idx}
                              className="flex items-start justify-between gap-4 text-sm text-slate-900"
                            >
                              <p>
                                Q{idx + 1}. {lq.question}
                              </p>
                              <span className="text-xs font-mono font-semibold text-slate-600 shrink-0 tabular-nums">
                                [{lq.marks} Marks]
                              </span>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                ) : (
                  <div className="space-y-6">
                    {selectedPaper.mcqs.length > 0 && (
                      <section className="space-y-3">
                        <h3 className="font-display text-sm font-bold text-indigo-800 uppercase tracking-wide border-b border-slate-200 pb-2">
                          Section A — MCQ Answer Key
                        </h3>
                        <div className="space-y-2.5">
                          {selectedPaper.mcqs.map((m, idx) => (
                            <div key={idx} className="text-xs text-slate-700">
                              <p className="font-semibold text-slate-900">
                                {idx + 1}. {m.correctAnswer}
                              </p>
                              {m.explanation && (
                                <p className="text-slate-600 mt-0.5">{m.explanation}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {selectedPaper.shortQuestions.length > 0 && (
                      <section className="space-y-3">
                        <h3 className="font-display text-sm font-bold text-indigo-800 uppercase tracking-wide border-b border-slate-200 pb-2">
                          Section B — Short Question Solutions & Marking Points
                        </h3>
                        <div className="space-y-3">
                          {selectedPaper.shortQuestions.map((sq, idx) => (
                            <div key={idx} className="text-xs text-slate-700 border-b border-slate-100 pb-3 last:border-0">
                              <p className="font-semibold text-slate-900">
                                Q{idx + 1} [{sq.marks}m]: {sq.question}
                              </p>
                              <p className="mt-1 text-slate-800">{sq.modelAnswer}</p>
                              <p className="mt-1 text-slate-500">
                                Marking Points: {sq.markingPoints}
                              </p>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {selectedPaper.longQuestions.length > 0 && (
                      <section className="space-y-3">
                        <h3 className="font-display text-sm font-bold text-indigo-800 uppercase tracking-wide border-b border-slate-200 pb-2">
                          Section C — Long Question Model Answers & Rubric
                        </h3>
                        <div className="space-y-4">
                          {selectedPaper.longQuestions.map((lq, idx) => (
                            <div key={idx} className="text-xs text-slate-700 border-b border-slate-100 pb-3 last:border-0">
                              <p className="font-semibold text-slate-900">
                                Q{idx + 1} [{lq.marks}m]: {lq.question}
                              </p>
                              <p className="mt-1 text-slate-800 whitespace-pre-wrap">{lq.modelAnswer}</p>
                              <p className="mt-1 text-slate-500">
                                Rubric: {lq.markingRubric}
                              </p>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
