import { useEffect, useMemo, useState } from 'react';
import { Download, Edit3, FileText, Printer, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';
import { exportNoteToPdf } from '../../services/pdfExport';
import {
  createNoteRecord,
  deleteNoteRecord,
  fetchBookChapters,
  fetchBookChunks,
  updateNoteContent,
} from '../../services/studyDb';
import type { BookChapter, Note } from '../../types/study';

export default function NotesPage() {
  const { user, profile } = useAuth();
  const { books, notes } = useStudyData();

  const [bookId, setBookId] = useState('');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chapterId, setChapterId] = useState('');
  const [noteType, setNoteType] = useState<
    'short' | 'detailed' | 'summary' | 'definitions' | 'formulas' | 'questions' | 'last_minute'
  >('detailed');
  const [learningLevel, setLearningLevel] = useState(
    profile?.educationLevel || 'Undergraduate'
  );
  const [language, setLanguage] = useState(profile?.preferredLanguage || 'English');
  const [examFocused, setExamFocused] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');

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

  useEffect(() => {
    if (!selectedNote && notes.length > 0) {
      setSelectedNote(notes[0]);
    }
  }, [notes, selectedNote]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        n.contentMarkdown.toLowerCase().includes(q)
    );
  }, [notes, searchQuery]);

  const selectedBook = books.find((b) => b.id === bookId);
  const selectedChapter = chapters.find((c) => c.id === chapterId);

  const handleGenerate = async () => {
    if (!user || !selectedBook || !selectedChapter) {
      setError('Select a textbook and chapter first.');
      return;
    }
    setError(null);
    setGenerating(true);
    try {
      const chunks = await fetchBookChunks(user.uid, selectedBook.id);
      const passages = chunks
        .slice(0, 5)
        .map((c) => `[Pages ${c.pageStart}-${c.pageEnd}]\n${c.content}`);

      const res = await apiPost<
        Record<string, unknown>,
        {
          title: string;
          contentMarkdown: string;
          definitions: string[];
          formulas: string[];
          importantQuestions: string[];
        }
      >('/api/ai/generate-notes', {
        noteType,
        subject: selectedBook.subject,
        bookTitle: selectedBook.title,
        chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
        learningLevel,
        language,
        examFocused,
        passages,
        chapterData: {
          topics: selectedChapter.topics,
          definitions: selectedChapter.definitions,
          formulas: selectedChapter.formulas,
        },
      });

      const id = await createNoteRecord(user.uid, {
        noteType,
        subject: selectedBook.subject,
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        chapterId: selectedChapter.id,
        chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
        title: res.title,
        learningLevel,
        language,
        examFocused,
        contentMarkdown: res.contentMarkdown,
        definitions: res.definitions,
        formulas: res.formulas,
        importantQuestions: res.importantQuestions,
      });

      setSelectedNote({
        id,
        userId: user.uid,
        noteType,
        subject: selectedBook.subject,
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        chapterId: selectedChapter.id,
        chapterTitle: `Chapter ${selectedChapter.chapterNumber}: ${selectedChapter.title}`,
        title: res.title,
        learningLevel,
        language,
        examFocused,
        contentMarkdown: res.contentMarkdown,
        definitions: res.definitions,
        formulas: res.formulas,
        importantQuestions: res.importantQuestions,
      });
      setEditing(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate notes.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedNote) return;
    await updateNoteContent(selectedNote.id, {
      title: editTitle.trim() || selectedNote.title,
      contentMarkdown: editBody,
      definitions: selectedNote.definitions,
      formulas: selectedNote.formulas,
      importantQuestions: selectedNote.importantQuestions,
    });
    setSelectedNote({
      ...selectedNote,
      title: editTitle.trim() || selectedNote.title,
      contentMarkdown: editBody,
    });
    setEditing(false);
  };

  const handleDeleteNote = async (id: string) => {
    await deleteNoteRecord(id);
    if (selectedNote?.id === id) {
      setSelectedNote(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          AI Notes &amp; Formula Sheets
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Generate tailored study notes, formula sheets, and revision summaries from your books,
          edit them inline, and export formatted PDFs.
        </p>
      </div>

      {/* Generator Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Format</label>
            <select
              value={noteType}
              onChange={(e) =>
                setNoteType(
                  e.target.value as
                    | 'short'
                    | 'detailed'
                    | 'summary'
                    | 'definitions'
                    | 'formulas'
                    | 'questions'
                    | 'last_minute'
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="short">Short Notes</option>
              <option value="detailed">Detailed Notes</option>
              <option value="summary">Chapter Summary</option>
              <option value="definitions">Important Definitions</option>
              <option value="formulas">Formula Sheet</option>
              <option value="questions">Important Questions</option>
              <option value="last_minute">Last-Minute Revision</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Language</label>
            <input
              type="text"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Academic Level
            </label>
            <input
              type="text"
              value={learningLevel}
              onChange={(e) => setLearningLevel(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={examFocused}
              onChange={(e) => setExamFocused(e.target.checked)}
              className="rounded border-slate-300 text-indigo-700"
            />
            Exam-focused mode (prioritize testable theorems, definitions, and pitfalls)
          </label>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || !selectedChapter}
            className="px-4 py-2 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
          >
            {generating ? 'Generating Notes...' : 'Generate & Save Notes'}
          </button>
        </div>

        {error && <p className="text-xs text-rose-700">{error}</p>}
      </section>

      {/* Notes Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search saved notes..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {filteredNotes.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No saved notes found.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setSelectedNote(n);
                    setEditing(false);
                  }}
                  className={`w-full text-left py-3 px-2.5 -mx-2.5 rounded-lg transition-colors cursor-pointer ${
                    selectedNote?.id === n.id ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900 line-clamp-1">{n.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {n.subject} · {n.noteType.replace('_', ' ')}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          {!selectedNote ? (
            <div className="py-16 text-center text-slate-500">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm">Select or generate a study note to view, edit, or export to PDF.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs text-indigo-700 font-medium mb-1">
                    {selectedNote.subject} · {selectedNote.bookTitle} · {selectedNote.chapterTitle}
                  </p>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    {selectedNote.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => exportNoteToPdf(selectedNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editing) {
                        setEditing(false);
                      } else {
                        setEditTitle(selectedNote.title);
                        setEditBody(selectedNote.contentMarkdown);
                        setEditing(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {editing ? 'Cancel' : 'Edit'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNote(selectedNote.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-700 border border-slate-200 rounded-lg cursor-pointer"
                    title="Delete note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {editing ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded-lg"
                  />
                  <textarea
                    rows={14}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {selectedNote.contentMarkdown}
                  </div>

                  {selectedNote.definitions.length > 0 && (
                    <div className="pt-4 border-t border-slate-200">
                      <h3 className="text-sm font-semibold text-slate-900 mb-2">
                        Key Definitions
                      </h3>
                      <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
                        {selectedNote.definitions.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedNote.formulas.length > 0 && (
                    <div className="pt-4 border-t border-slate-200">
                      <h3 className="text-sm font-semibold text-slate-900 mb-2">Formulas</h3>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 font-mono text-xs space-y-1.5 text-slate-800">
                        {selectedNote.formulas.map((f, i) => (
                          <p key={i}>{f}</p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
