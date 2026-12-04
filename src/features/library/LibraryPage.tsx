import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Edit3,
  FileUp,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';
import { extractDocumentText } from '../../services/pdfExtractor';
import {
  computeNextRevisionInterval,
  createBookWithExtraction,
  createRevisionTask,
  deleteBookAndSubcollections,
  fetchBookChapters,
  fetchBookChunks,
  makeId,
  toggleChapterCompletion,
  updateBookMetadata,
  updateChapterDetails,
} from '../../services/studyDb';
import type { Book, BookChapter, DocumentChunk } from '../../types/study';

interface AnalyzeBookResponse {
  title: string;
  subject: string;
  author: string;
  summary: string;
  requiresReview: boolean;
  chapters: Array<{
    chapterNumber: number;
    title: string;
    pageRange: string;
    difficulty: 'easy' | 'medium' | 'hard';
    estimatedMinutes: number;
    topics: string[];
    definitions: string[];
    formulas: string[];
    keyConcepts: string[];
    examples: string[];
    diagramRefs: string[];
    potentialQuestions: string[];
  }>;
}

export default function LibraryPage() {
  const { user, profile } = useAuth();
  const { books, platformSettings } = useStudyData();
  const maxUploadMb = Math.min(100, Math.max(5, platformSettings.maxUploadSizeMb || 50));

  const [subjectHint, setSubjectHint] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [librarySearch, setLibrarySearch] = useState('');
  const [inBookSearch, setInBookSearch] = useState('');

  const [editingBook, setEditingBook] = useState(false);
  const [bookTitleEdit, setBookTitleEdit] = useState('');
  const [bookSubjectEdit, setBookSubjectEdit] = useState('');
  const [bookAuthorEdit, setBookAuthorEdit] = useState('');

  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chTitleEdit, setChTitleEdit] = useState('');
  const [chTopicsEdit, setChTopicsEdit] = useState('');
  const [chDifficultyEdit, setChDifficultyEdit] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [chMinutesEdit, setChMinutesEdit] = useState(60);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const filteredBooks = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.subject.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q)
    );
  }, [books, librarySearch]);

  const chunkMatches = useMemo(() => {
    const q = inBookSearch.trim().toLowerCase();
    if (!q) return [];
    return chunks
      .filter((c) => c.content.toLowerCase().includes(q))
      .slice(0, 6)
      .map((c) => {
        const idx = c.content.toLowerCase().indexOf(q);
        const start = Math.max(0, idx - 100);
        const end = Math.min(c.content.length, idx + 220);
        return {
          id: c.id,
          pageRange: `Pages ${c.pageStart}–${c.pageEnd}`,
          excerpt: `...${c.content.slice(start, end)}...`,
        };
      });
  }, [chunks, inBookSearch]);

  const handleOpenBook = async (book: Book) => {
    if (!user) return;
    setSelectedBook(book);
    setEditingBook(false);
    setEditingChapterId(null);
    setInBookSearch('');
    setLoadingDetails(true);
    try {
      const [chList, chkList] = await Promise.all([
        fetchBookChapters(user.uid, book.id),
        fetchBookChunks(user.uid, book.id),
      ]);
      setChapters(chList);
      setChunks(chkList);
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.txt') && !lower.endsWith('.md')) {
      setUploadError('Please upload a PDF, TXT, or Markdown textbook/study document.');
      return;
    }
    if (file.size > maxUploadMb * 1024 * 1024) {
      setUploadError(`File exceeds ${maxUploadMb} MB limit. Please upload a smaller PDF.`);
      return;
    }

    setUploadError(null);
    setUploading(true);
    setUploadPercent(5);
    setUploadStage('Validating document...');

    try {
      const extracted = await extractDocumentText(file, (label, pct) => {
        setUploadStage(label);
        setUploadPercent(pct);
      });

      setUploadStage('Analyzing chapters, topics, definitions, and formulas with Gemini...');
      setUploadPercent(75);

      const analysis = await apiPost<
        {
          fileName: string;
          totalPages: number;
          educationLevel: string;
          subjectHint: string;
          chunks: Array<{ pageStart: number; pageEnd: number; text: string }>;
        },
        AnalyzeBookResponse
      >('/api/ai/analyze-book', {
        fileName: file.name,
        totalPages: extracted.totalPages,
        educationLevel: profile?.educationLevel || '',
        subjectHint: subjectHint.trim(),
        chunks: extracted.chunks.slice(0, 12).map((c) => ({
          pageStart: c.pageStart,
          pageEnd: c.pageEnd,
          text: c.content,
        })),
      });

      setUploadStage('Saving structured chapters and passages...');
      setUploadPercent(92);

      const bookId = makeId('book');
      const finalChapters =
        analysis.chapters.length > 0
          ? analysis.chapters
          : [
              {
                chapterNumber: 1,
                title: 'Section 1: Extracted Content (Review Required)',
                pageRange: `1-${extracted.totalPages}`,
                difficulty: 'medium' as const,
                estimatedMinutes: 60,
                topics: ['Uploaded Material Overview'],
                definitions: [],
                formulas: [],
                keyConcepts: [],
                examples: [],
                diagramRefs: [],
                potentialQuestions: [],
              },
            ];

      await createBookWithExtraction({
        userId: user.uid,
        uploaderName: profile?.fullName || user.displayName || 'Student',
        uploaderEmail: user.email || '',
        bookId,
        title: analysis.title || file.name.replace(/\.[^.]+$/, ''),
        subject: subjectHint.trim() || analysis.subject || 'General Studies',
        author: analysis.author || '',
        educationLevel: profile?.educationLevel || 'Student',
        totalPages: extracted.totalPages,
        fileName: file.name,
        fileSizeBytes: file.size,
        requiresReview: analysis.requiresReview || extracted.usedOcr,
        summary: analysis.summary || '',
        chapters: finalChapters,
        chunks: extracted.chunks,
      });

      setSubjectHint('');
      setUploadPercent(100);
      setStatusToast(
        `Processed "${analysis.title}" (${finalChapters.length} chapter${finalChapters.length === 1 ? '' : 's'}).`
      );
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Failed to process textbook.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveBookEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook) return;
    await updateBookMetadata(selectedBook.id, {
      title: bookTitleEdit,
      subject: bookSubjectEdit,
      author: bookAuthorEdit,
      educationLevel: selectedBook.educationLevel,
    });
    setSelectedBook({
      ...selectedBook,
      title: bookTitleEdit,
      subject: bookSubjectEdit,
      author: bookAuthorEdit,
    });
    setEditingBook(false);
    setStatusToast('Book metadata updated.');
  };

  const handleToggleChapterDone = async (ch: BookChapter) => {
    if (!selectedBook || !user) return;
    const nextDone = !ch.completed;
    const updatedList = chapters.map((item) =>
      item.id === ch.id ? { ...item, completed: nextDone } : item
    );
    const completedCount = updatedList.filter((item) => item.completed).length;

    await toggleChapterCompletion(
      selectedBook.id,
      ch.id,
      nextDone,
      ch.confidenceLevel,
      updatedList.length,
      completedCount
    );
    setChapters(updatedList);
    setSelectedBook({ ...selectedBook, completedChaptersCount: completedCount });

    if (nextDone) {
      const interval = computeNextRevisionInterval(1, ch.difficulty, 0, ch.confidenceLevel);
      const due = new Date();
      due.setDate(due.getDate() + interval);
      await createRevisionTask(user.uid, {
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        chapterId: ch.id,
        chapterTitle: ch.title,
        subject: selectedBook.subject,
        stage: 1,
        intervalDays: interval,
        dueDate: due.toISOString().slice(0, 10),
        difficulty: ch.difficulty,
        lastQuizScore: 0,
        confidence: ch.confidenceLevel,
        status: 'pending',
      });
      setStatusToast(`Marked "${ch.title}" completed and scheduled Stage 1 revision for ${due.toISOString().slice(0, 10)}.`);
    }
  };

  const handleSaveChapterEdit = async (ch: BookChapter) => {
    if (!selectedBook) return;
    const topics = chTopicsEdit
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await updateChapterDetails(selectedBook.id, ch.id, {
      chapterNumber: ch.chapterNumber,
      title: chTitleEdit.trim() || ch.title,
      pageRange: ch.pageRange,
      difficulty: chDifficultyEdit,
      estimatedMinutes: Number(chMinutesEdit) || ch.estimatedMinutes,
      topics,
      definitions: ch.definitions,
      formulas: ch.formulas,
      keyConcepts: ch.keyConcepts,
      examples: ch.examples,
      diagramRefs: ch.diagramRefs,
      potentialQuestions: ch.potentialQuestions,
    });
    setChapters((prev) =>
      prev.map((item) =>
        item.id === ch.id
          ? {
              ...item,
              title: chTitleEdit.trim() || ch.title,
              topics,
              difficulty: chDifficultyEdit,
              estimatedMinutes: Number(chMinutesEdit) || ch.estimatedMinutes,
            }
          : item
      )
    );
    setEditingChapterId(null);
    setStatusToast('Chapter structure updated.');
  };

  const handleDeleteBook = async (bookId: string) => {
    if (!user) return;
    await deleteBookAndSubcollections(user.uid, bookId);
    if (selectedBook?.id === bookId) {
      setSelectedBook(null);
      setChapters([]);
      setChunks([]);
    }
    setConfirmDeleteId(null);
    setStatusToast('Book removed from library.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">My Digital Library</h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload your textbooks, syllabi, or study notes. Chapters, topics, definitions, and
            formulas are extracted directly from your files.
          </p>
        </div>
      </div>

      {statusToast && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{statusToast}</span>
          <button
            type="button"
            onClick={() => setStatusToast(null)}
            className="text-emerald-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload Pipeline Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Upload Study Document
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Supports digital PDFs, scanned PDFs (via automatic Gemini OCR), and TXT/Markdown notes
              up to {maxUploadMb} MB.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Subject (optional — AI also detects automatically)
              </label>
              <input
                type="text"
                value={subjectHint}
                onChange={(e) => setSubjectHint(e.target.value)}
                placeholder="e.g., Physics, Linear Algebra, Biology"
                disabled={uploading}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div className="lg:col-span-7">
            <label
              className={`block border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
                uploading
                  ? 'border-indigo-300 bg-indigo-50/40 cursor-wait'
                  : 'border-slate-300 hover:border-indigo-500 hover:bg-slate-50 cursor-pointer'
              }`}
            >
              <input
                type="file"
                accept=".pdf,.txt,.md"
                onChange={handleFileUpload}
                disabled={uploading}
                className="sr-only"
              />
              <FileUp className="w-7 h-7 text-indigo-700 mx-auto mb-2" />
              {uploading ? (
                <div className="space-y-2 max-w-md mx-auto">
                  <p className="text-sm font-medium text-slate-900">{uploadStage}</p>
                  <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-700 transition-all"
                      style={{ width: `${uploadPercent}%` }}
                    />
                  </div>
                  <p className="font-mono tabular-nums text-xs text-slate-500">{uploadPercent}%</p>
                </div>
              ) : (
                <>
                  <p className="text-sm font-semibold text-slate-900">
                    Click to select a PDF textbook or study document
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Extracts chapters, definitions, formulas, and page-indexed passages
                  </p>
                </>
              )}
            </label>
            {uploadError && (
              <p className="mt-2.5 text-xs text-rose-700 font-medium">{uploadError}</p>
            )}
          </div>
        </div>
      </section>

      {/* Library Grid & Book Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Books List */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={librarySearch}
              onChange={(e) => setLibrarySearch(e.target.value)}
              placeholder="Filter books by title or subject..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          {filteredBooks.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              {books.length === 0
                ? 'No textbooks uploaded yet.'
                : 'No books match your search filter.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredBooks.map((book) => {
                const isSelected = selectedBook?.id === book.id;
                return (
                  <div
                    key={book.id}
                    className={`py-3.5 px-3 -mx-3 rounded-lg transition-colors ${
                      isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenBook(book)}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 line-clamp-2">
                          {book.title}
                        </p>
                        {book.requiresReview && (
                          <span title="Extraction incomplete — review chapters" className="shrink-0 mt-0.5">
                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {book.subject} · {book.totalPages} pages ·{' '}
                        <span className="font-mono tabular-nums">
                          {book.completedChaptersCount}/{book.chapterCount}
                        </span>{' '}
                        chapters
                      </p>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Book Details & Chapters */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          {!selectedBook ? (
            <div className="py-16 text-center text-slate-500">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">
                Select a textbook from the list to inspect chapters and search inside passages
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Book Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <p className="text-xs font-medium text-indigo-700 mb-1">
                    {selectedBook.subject} · {selectedBook.totalPages} pages · Status:{' '}
                    {selectedBook.processingStatus === 'needs_review' ? 'Needs Review' : 'Ready'}
                  </p>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    {selectedBook.title}
                  </h2>
                  {selectedBook.author && (
                    <p className="text-xs text-slate-500 mt-0.5">Author: {selectedBook.author}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setBookTitleEdit(selectedBook.title);
                      setBookSubjectEdit(selectedBook.subject);
                      setBookAuthorEdit(selectedBook.author);
                      setEditingBook(!editingBook);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Rename
                  </button>

                  {confirmDeleteId === selectedBook.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteBook(selectedBook.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedBook.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {editingBook && (
                <form
                  onSubmit={handleSaveBookEdit}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <input
                    type="text"
                    required
                    value={bookTitleEdit}
                    onChange={(e) => setBookTitleEdit(e.target.value)}
                    placeholder="Book Title"
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    required
                    value={bookSubjectEdit}
                    onChange={(e) => setBookSubjectEdit(e.target.value)}
                    placeholder="Subject"
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={bookAuthorEdit}
                      onChange={(e) => setBookAuthorEdit(e.target.value)}
                      placeholder="Author"
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              {selectedBook.requiresReview && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Extraction flagged this document for review (scanned pages or sparse embedded text).
                  Verify or edit chapter titles and topics below before generating a timetable.
                </div>
              )}

              {/* Search Inside Book */}
              <div>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={inBookSearch}
                    onChange={(e) => setInBookSearch(e.target.value)}
                    placeholder="Search inside extracted textbook passages..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                {inBookSearch.trim() && (
                  <div className="mt-3 space-y-2">
                    {chunkMatches.length === 0 ? (
                      <p className="text-xs text-slate-500">No passages matched &ldquo;{inBookSearch}&rdquo;.</p>
                    ) : (
                      chunkMatches.map((m) => (
                        <div key={m.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <p className="font-mono text-xs font-semibold text-indigo-700 mb-1">
                            {m.pageRange}
                          </p>
                          <p className="text-xs text-slate-700 leading-relaxed">{m.excerpt}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Chapters List */}
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 mb-3">
                  Extracted Chapters ({chapters.length})
                </h3>

                {loadingDetails ? (
                  <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
                ) : (
                  <div className="divide-y divide-slate-200 border-t border-slate-200">
                    {chapters.map((ch) => {
                      const isEditingCh = editingChapterId === ch.id;
                      return (
                        <div key={ch.id} className="py-4 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <button
                                type="button"
                                onClick={() => handleToggleChapterDone(ch)}
                                className={`mt-0.5 p-1 rounded border cursor-pointer ${
                                  ch.completed
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 text-transparent hover:border-indigo-600'
                                }`}
                                title={ch.completed ? 'Completed' : 'Mark chapter completed'}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                              <div>
                                <p className="text-sm font-semibold text-slate-900">
                                  Chapter {ch.chapterNumber}: {ch.title}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {ch.pageRange ? `Pages ${ch.pageRange} · ` : ''}
                                  Difficulty: {ch.difficulty} ·{' '}
                                  <span className="font-mono tabular-nums">
                                    {ch.estimatedMinutes} min
                                  </span>
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                if (isEditingCh) {
                                  setEditingChapterId(null);
                                } else {
                                  setEditingChapterId(ch.id);
                                  setChTitleEdit(ch.title);
                                  setChTopicsEdit(ch.topics.join(', '));
                                  setChDifficultyEdit(ch.difficulty);
                                  setChMinutesEdit(ch.estimatedMinutes);
                                }
                              }}
                              className="text-xs font-medium text-indigo-700 hover:underline self-start cursor-pointer"
                            >
                              {isEditingCh ? 'Cancel' : 'Edit Chapter'}
                            </button>
                          </div>

                          {isEditingCh ? (
                            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                              <input
                                type="text"
                                value={chTitleEdit}
                                onChange={(e) => setChTitleEdit(e.target.value)}
                                placeholder="Chapter Title"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                              />
                              <input
                                type="text"
                                value={chTopicsEdit}
                                onChange={(e) => setChTopicsEdit(e.target.value)}
                                placeholder="Topics (comma-separated)"
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                              />
                              <div className="flex flex-wrap items-center gap-3">
                                <select
                                  value={chDifficultyEdit}
                                  onChange={(e) =>
                                    setChDifficultyEdit(e.target.value as 'easy' | 'medium' | 'hard')
                                  }
                                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                                >
                                  <option value="easy">Easy</option>
                                  <option value="medium">Medium</option>
                                  <option value="hard">Hard</option>
                                </select>
                                <input
                                  type="number"
                                  min={15}
                                  max={600}
                                  value={chMinutesEdit}
                                  onChange={(e) => setChMinutesEdit(Number(e.target.value))}
                                  className="w-28 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveChapterEdit(ch)}
                                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                                >
                                  Save Chapter
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="pl-8 space-y-2 text-xs text-slate-600">
                              {ch.topics.length > 0 && (
                                <p>
                                  <span className="font-semibold text-slate-800">Topics: </span>
                                  {ch.topics.join(' · ')}
                                </p>
                              )}
                              {ch.definitions.length > 0 && (
                                <p>
                                  <span className="font-semibold text-slate-800">Definitions: </span>
                                  {ch.definitions.slice(0, 3).join(' · ')}
                                </p>
                              )}
                              {ch.formulas.length > 0 && (
                                <p className="font-mono text-slate-800">
                                  <span className="font-sans font-semibold">Formulas: </span>
                                  {ch.formulas.join('  |  ')}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
