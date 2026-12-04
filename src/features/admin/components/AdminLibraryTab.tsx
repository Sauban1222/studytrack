import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, CheckCircle2, Edit3, Trash2, X } from 'lucide-react';
import { formatAdminTimestamp } from '../adminUtils';
import {
  deleteBookAndSubcollections,
  fetchBookChapters,
  fetchBookChunksAdmin,
  updateBookAdmin,
  updateChapterAdmin,
} from '../../../services/studyDb';
import type { Book, BookChapter, DocumentChunk, UserProfile } from '../../../types/study';

interface AdminLibraryTabProps {
  books: Book[];
  users: UserProfile[];
  searchTerm: string;
  initialBook?: Book | null;
  adminSessionToken: string | null;
  onToast: (msg: string) => void;
}

export default function AdminLibraryTab({
  books,
  users,
  searchTerm,
  initialBook,
  adminSessionToken,
  onToast,
}: AdminLibraryTabProps) {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'needs_review' | 'processing' | 'failed'>('all');
  const [subjectFilter, setSubjectFilter] = useState('all');

  const [inspectedBook, setInspectedBook] = useState<Book | null>(initialBook ?? null);
  const [inspectorTab, setInspectorTab] = useState<'chapters' | 'chunks'>('chapters');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bSubject, setBSubject] = useState('');
  const [bAuthor, setBAuthor] = useState('');
  const [bLevel, setBLevel] = useState('');
  const [bStatus, setBStatus] = useState<Book['processingStatus']>('ready');
  const [bSummary, setBSummary] = useState('');
  const [savingBook, setSavingBook] = useState(false);

  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chTitle, setChTitle] = useState('');
  const [chDiff, setChDiff] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [chMinutes, setChMinutes] = useState(60);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const userById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    books.forEach((b) => {
      if (b.subject.trim()) set.add(b.subject.trim());
    });
    return Array.from(set).sort();
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter !== 'all' && b.processingStatus !== statusFilter) return false;
      if (subjectFilter !== 'all' && b.subject.trim() !== subjectFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.subject.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        (b.uploaderName || '').toLowerCase().includes(q) ||
        (b.uploaderEmail || '').toLowerCase().includes(q)
      );
    });
  }, [books, searchTerm, statusFilter, subjectFilter]);

  const loadBookDetails = async (book: Book) => {
    setInspectedBook(book);
    setEditingChapterId(null);
    setLoadingDetails(true);
    try {
      const [chs, chks] = await Promise.all([
        fetchBookChapters(book.userId, book.id, adminSessionToken),
        fetchBookChunksAdmin(book.userId, book.id, adminSessionToken),
      ]);
      setChapters(chs);
      setChunks(chks);
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    if (initialBook) {
      void loadBookDetails(initialBook);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBook?.id]);

  const openEditBook = (b: Book) => {
    setEditingBook(b);
    setBTitle(b.title);
    setBSubject(b.subject);
    setBAuthor(b.author || '');
    setBLevel(b.educationLevel || '');
    setBStatus(b.processingStatus);
    setBSummary(b.summary || '');
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBook) return;
    setSavingBook(true);
    try {
      await updateBookAdmin(
        editingBook.id,
        {
          title: bTitle.trim() || editingBook.title,
          subject: bSubject.trim() || editingBook.subject,
          author: bAuthor.trim(),
          educationLevel: bLevel.trim(),
          processingStatus: bStatus,
          requiresReview: bStatus === 'needs_review',
          summary: bSummary.trim(),
        },
        adminSessionToken
      );
      onToast(`Updated textbook "${bTitle.trim()}".`);
      setEditingBook(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update textbook.');
    } finally {
      setSavingBook(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-white border border-slate-200 p-1 rounded-lg text-xs">
          {(['all', 'ready', 'needs_review', 'processing', 'failed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-md font-medium capitalize cursor-pointer ${
                statusFilter === st ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">All Subjects ({subjects.length})</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Platform Textbook Library ({filteredBooks.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit metadata, clear review flags, inspect extracted chapters and text chunks, or build papers directly.
            </p>
          </div>

          {filteredBooks.length === 0 ? (
            <p className="text-sm text-slate-500 py-10 text-center">No textbooks match the active filter.</p>
          ) : (
            <div className="space-y-3">
              {filteredBooks.map((book) => {
                const owner = userById.get(book.userId);
                const active = inspectedBook?.id === book.id;
                const progress =
                  book.chapterCount > 0
                    ? Math.round((book.completedChaptersCount / book.chapterCount) * 100)
                    : 0;
                return (
                  <div
                    key={book.id}
                    className={`p-4 rounded-xl border transition-colors ${
                      active ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{book.title}</h3>
                        <p className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                          {book.subject} · {book.totalPages}p · {book.completedChaptersCount}/{book.chapterCount} ch ({progress}%)
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Uploaded by{' '}
                          <span className="font-medium text-slate-700">
                            {book.uploaderName || owner?.fullName || 'Student'}
                          </span>{' '}
                          · {formatAdminTimestamp(book.createdAt)} ·{' '}
                          <span
                            className={
                              book.processingStatus === 'ready'
                                ? 'text-emerald-700 font-medium'
                                : book.processingStatus === 'failed'
                                  ? 'text-rose-700 font-semibold'
                                  : 'text-amber-700 font-semibold'
                            }
                          >
                            {book.processingStatus}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => navigate(`/app/exam-paper?bookId=${book.id}`)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Paper
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditBook(book)}
                          className="p-1.5 text-slate-500 hover:text-indigo-700 border border-slate-200 rounded-lg cursor-pointer"
                          title="Edit textbook metadata"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void loadBookDetails(book)}
                          className="px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
                        >
                          Inspect
                        </button>
                        {confirmDeleteId === book.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteBookAndSubcollections(book.userId, book.id, adminSessionToken);
                              setConfirmDeleteId(null);
                              if (inspectedBook?.id === book.id) {
                                setInspectedBook(null);
                                setChapters([]);
                                setChunks([]);
                              }
                              onToast(`Deleted textbook "${book.title}".`);
                            }}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-lg cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(book.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            aria-label="Delete book"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Deep Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          {!inspectedBook ? (
            <div className="text-center py-12 text-sm text-slate-500 flex flex-col items-center gap-2">
              <BookOpen className="w-6 h-6 text-slate-300" />
              Select any textbook to inspect or edit its chapters and extracted text passages.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <p className="text-xs font-semibold text-indigo-700">Curriculum Inspector</p>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                  {inspectedBook.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {inspectedBook.fileName} · {(inspectedBook.fileSizeBytes / 1024).toFixed(0)} KB · {inspectedBook.processingStatus}
                </p>
              </div>

              {inspectedBook.summary && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {inspectedBook.summary}
                </p>
              )}

              <div className="inline-flex bg-slate-100 p-1 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setInspectorTab('chapters')}
                  className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                    inspectorTab === 'chapters' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  Chapters ({chapters.length})
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('chunks')}
                  className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                    inspectorTab === 'chunks' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  Extracted Passages ({chunks.length})
                </button>
              </div>

              {loadingDetails ? (
                <p className="text-xs text-slate-500 py-6">Loading textbook data...</p>
              ) : inspectorTab === 'chapters' ? (
                <div className="space-y-2.5 max-h-[28rem] overflow-y-auto pr-1">
                  {chapters.map((ch) => (
                    <div key={ch.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2">
                      {editingChapterId === ch.id ? (
                        <div className="space-y-2 text-xs">
                          <input
                            type="text"
                            value={chTitle}
                            onChange={(e) => setChTitle(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={chDiff}
                              onChange={(e) => setChDiff(e.target.value as 'easy' | 'medium' | 'hard')}
                              className="px-2 py-1 border border-slate-200 rounded bg-white"
                            >
                              <option value="easy">Easy</option>
                              <option value="medium">Medium</option>
                              <option value="hard">Hard</option>
                            </select>
                            <input
                              type="number"
                              min={10}
                              max={600}
                              value={chMinutes}
                              onChange={(e) => setChMinutes(Number(e.target.value))}
                              className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingChapterId(null)}
                              className="text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await updateChapterAdmin(
                                  inspectedBook.id,
                                  ch.id,
                                  {
                                    title: chTitle.trim() || ch.title,
                                    difficulty: chDiff,
                                    estimatedMinutes: chMinutes,
                                  },
                                  adminSessionToken
                                );
                                setChapters((prev) =>
                                  prev.map((item) =>
                                    item.id === ch.id
                                      ? { ...item, title: chTitle.trim() || ch.title, difficulty: chDiff, estimatedMinutes: chMinutes }
                                      : item
                                  )
                                );
                                setEditingChapterId(null);
                                onToast(`Updated Chapter ${ch.chapterNumber}.`);
                              }}
                              className="font-semibold text-indigo-700 cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-slate-900">
                                Ch {ch.chapterNumber}: {ch.title}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                                Pages {ch.pageRange || 'N/A'} · {ch.difficulty} · {ch.estimatedMinutes}m
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  const next = !ch.completed;
                                  await updateChapterAdmin(
                                    inspectedBook.id,
                                    ch.id,
                                    { completed: next },
                                    adminSessionToken
                                  );
                                  setChapters((prev) =>
                                    prev.map((item) => (item.id === ch.id ? { ...item, completed: next } : item))
                                  );
                                }}
                                title={ch.completed ? 'Mark incomplete' : 'Mark completed'}
                                className={`p-1 rounded cursor-pointer ${
                                  ch.completed ? 'text-emerald-700 bg-emerald-50' : 'text-slate-400 hover:text-slate-700'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingChapterId(ch.id);
                                  setChTitle(ch.title);
                                  setChDiff(ch.difficulty);
                                  setChMinutes(ch.estimatedMinutes);
                                }}
                                className="p-1 text-slate-400 hover:text-indigo-700 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {ch.topics.length > 0 && (
                            <p className="text-[11px] text-slate-700">
                              Topics: {ch.topics.slice(0, 6).join(', ')}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[28rem] overflow-y-auto pr-1">
                  {chunks.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">No text chunks stored for this book.</p>
                  ) : (
                    chunks.map((chk) => (
                      <div key={chk.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 text-xs">
                        <p className="font-mono text-[11px] font-semibold text-indigo-700">
                          Chunk #{chk.chunkIndex + 1} · Pages {chk.pageStart}–{chk.pageEnd}
                          {chk.chapterTitle ? ` · ${chk.chapterTitle}` : ''}
                        </p>
                        <p className="text-slate-700 mt-1 line-clamp-4 whitespace-pre-wrap">{chk.content}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Edit Book */}
      {editingBook && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBook}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">Edit Textbook Metadata</h3>
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Book Title</label>
                <input
                  type="text"
                  required
                  value={bTitle}
                  onChange={(e) => setBTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={bSubject}
                  onChange={(e) => setBSubject(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Author</label>
                <input
                  type="text"
                  value={bAuthor}
                  onChange={(e) => setBAuthor(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Education Level</label>
                <input
                  type="text"
                  value={bLevel}
                  onChange={(e) => setBLevel(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Processing Status</label>
                <select
                  value={bStatus}
                  onChange={(e) => setBStatus(e.target.value as Book['processingStatus'])}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="ready">Ready</option>
                  <option value="needs_review">Needs Review</option>
                  <option value="processing">Processing</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            </div>
            <div className="text-xs">
              <label className="block font-medium text-slate-700 mb-1">Summary</label>
              <textarea
                rows={3}
                value={bSummary}
                onChange={(e) => setBSummary(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBook}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
              >
                {savingBook ? 'Saving...' : 'Save Textbook'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
