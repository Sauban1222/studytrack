import React, { useMemo, useState } from 'react';
import { Download, Edit3, Eye, Trash2, X } from 'lucide-react';
import { formatAdminTimestamp } from '../adminUtils';
import {
  exportExamPaperToMarkdown,
  exportExamPaperToPdf,
  exportNoteToPdf,
} from '../../../services/pdfExport';
import {
  deleteExamPaper,
  deleteNoteAdmin,
  deleteQuizAdmin,
  updateExamPaperAdmin,
} from '../../../services/studyDb';
import type { ExamPaper, Note, Quiz, UserProfile } from '../../../types/study';

interface AdminContentTabProps {
  papers: ExamPaper[];
  quizzes: Quiz[];
  notes: Note[];
  users: UserProfile[];
  searchTerm: string;
  adminSessionToken: string | null;
  onToast: (msg: string) => void;
}

export default function AdminContentTab({
  papers,
  quizzes,
  notes,
  users,
  searchTerm,
  adminSessionToken,
  onToast,
}: AdminContentTabProps) {
  const [subTab, setSubTab] = useState<'papers' | 'quizzes' | 'notes'>('papers');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modals / Drawers
  const [previewPaper, setPreviewPaper] = useState<ExamPaper | null>(null);
  const [editingPaper, setEditingPaper] = useState<ExamPaper | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pInst, setPInst] = useState('');
  const [pSubject, setPSubject] = useState('');
  const [pDiff, setPDiff] = useState<'easy' | 'balanced' | 'hard'>('balanced');
  const [pInstText, setPInstText] = useState('');
  const [savingPaper, setSavingPaper] = useState(false);

  const [previewQuiz, setPreviewQuiz] = useState<Quiz | null>(null);
  const [previewNote, setPreviewNote] = useState<Note | null>(null);

  const userById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const qLower = searchTerm.trim().toLowerCase();

  const filteredPapers = useMemo(
    () =>
      !qLower
        ? papers
        : papers.filter(
            (p) =>
              p.title.toLowerCase().includes(qLower) ||
              p.subject.toLowerCase().includes(qLower) ||
              p.authorName.toLowerCase().includes(qLower)
          ),
    [papers, qLower]
  );

  const filteredQuizzes = useMemo(
    () =>
      !qLower
        ? quizzes
        : quizzes.filter((q) => {
            const st = userById.get(q.userId);
            return (
              q.subject.toLowerCase().includes(qLower) ||
              q.chapterTitle.toLowerCase().includes(qLower) ||
              q.bookTitle.toLowerCase().includes(qLower) ||
              (st?.fullName || '').toLowerCase().includes(qLower)
            );
          }),
    [quizzes, qLower, userById]
  );

  const filteredNotes = useMemo(
    () =>
      !qLower
        ? notes
        : notes.filter((n) => {
            const st = userById.get(n.userId);
            return (
              n.title.toLowerCase().includes(qLower) ||
              n.subject.toLowerCase().includes(qLower) ||
              n.chapterTitle.toLowerCase().includes(qLower) ||
              (st?.fullName || '').toLowerCase().includes(qLower)
            );
          }),
    [notes, qLower, userById]
  );

  const openEditPaper = (p: ExamPaper) => {
    setEditingPaper(p);
    setPTitle(p.title);
    setPInst(p.institution || '');
    setPSubject(p.subject);
    setPDiff(p.difficulty);
    setPInstText(p.instructions || '');
  };

  const handleSavePaperEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPaper) return;
    setSavingPaper(true);
    try {
      await updateExamPaperAdmin(
        editingPaper.id,
        {
          title: pTitle.trim() || editingPaper.title,
          institution: pInst.trim(),
          subject: pSubject.trim() || editingPaper.subject,
          difficulty: pDiff,
          instructions: pInstText.trim(),
        },
        adminSessionToken
      );
      onToast(`Updated exam paper "${pTitle.trim()}".`);
      setEditingPaper(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update exam paper.');
    } finally {
      setSavingPaper(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap bg-white border border-slate-200 p-1 rounded-lg text-xs">
        <button
          type="button"
          onClick={() => setSubTab('papers')}
          className={`px-3.5 py-1.5 font-semibold rounded-md cursor-pointer ${
            subTab === 'papers' ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Exam Papers ({papers.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('quizzes')}
          className={`px-3.5 py-1.5 font-semibold rounded-md cursor-pointer ${
            subTab === 'quizzes' ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          AI Quizzes ({quizzes.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('notes')}
          className={`px-3.5 py-1.5 font-semibold rounded-md cursor-pointer ${
            subTab === 'notes' ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          AI Study Notes ({notes.length})
        </button>
      </div>

      {/* EXAM PAPERS TABLE */}
      {subTab === 'papers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-slate-900 mb-1">
            Generated Exam Papers ({filteredPapers.length})
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Inspect full papers and answer keys, edit institution headers, export PDFs, or remove papers.
          </p>
          {filteredPapers.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No exam papers found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Paper Title</th>
                    <th className="py-2.5 pr-4 font-semibold">Author</th>
                    <th className="py-2.5 pr-4 font-semibold">Subject / Source</th>
                    <th className="py-2.5 pr-4 font-semibold">Structure</th>
                    <th className="py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPapers.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900">{p.title}</p>
                        <p className="text-[11px] text-slate-500">{p.institution || 'Default Assessment'}</p>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{p.authorName || 'Student'}</td>
                      <td className="py-3 pr-4 text-slate-600">
                        {p.subject}
                        {p.bookTitle ? ` · ${p.bookTitle}` : ''}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-700">
                        {p.mcqs.length}M / {p.shortQuestions.length}S / {p.longQuestions.length}L · {p.totalMarks}m
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewPaper(p)}
                            className="inline-flex items-center gap-1 text-indigo-700 hover:underline cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditPaper(p)}
                            className="text-slate-500 hover:text-slate-900 cursor-pointer"
                            title="Edit metadata"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportExamPaperToPdf(p, false)}
                            className="inline-flex items-center gap-1 text-slate-700 hover:underline cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => exportExamPaperToPdf(p, true)}
                            className="text-slate-700 hover:underline cursor-pointer"
                          >
                            +Key
                          </button>
                          <button
                            type="button"
                            onClick={() => exportExamPaperToMarkdown(p, true)}
                            className="text-slate-500 hover:underline cursor-pointer"
                          >
                            .MD
                          </button>
                          {confirmDeleteId === p.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteExamPaper(p.id, adminSessionToken);
                                setConfirmDeleteId(null);
                                onToast(`Deleted exam paper "${p.title}".`);
                              }}
                              className="text-rose-700 font-semibold cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* QUIZZES TABLE */}
      {subTab === 'quizzes' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-slate-900 mb-1">
            Student Quiz Assessments ({filteredQuizzes.length})
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Inspect question banks, student responses, weak-topic diagnostics, or remove old quizzes.
          </p>
          {filteredQuizzes.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No quizzes recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Student</th>
                    <th className="py-2.5 pr-4 font-semibold">Subject · Chapter</th>
                    <th className="py-2.5 pr-4 font-semibold">Difficulty</th>
                    <th className="py-2.5 pr-4 font-semibold">Score</th>
                    <th className="py-2.5 pr-4 font-semibold">Status</th>
                    <th className="py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQuizzes.map((q) => {
                    const student = userById.get(q.userId);
                    return (
                      <tr key={q.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-medium text-slate-900">
                          {student?.fullName || q.userId.slice(0, 8)}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">
                          {q.subject} · {q.chapterTitle || q.bookTitle || q.topic}
                        </td>
                        <td className="py-3 pr-4 capitalize text-slate-600">{q.difficulty}</td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-800">
                          {q.status === 'completed'
                            ? `${q.score}/${q.totalQuestions} (${Math.round(q.percentage)}%)`
                            : '—'}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={
                              q.status === 'completed' ? 'text-emerald-700 font-medium' : 'text-slate-600'
                            }
                          >
                            {q.status}
                          </span>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setPreviewQuiz(q)}
                              className="text-indigo-700 hover:underline cursor-pointer"
                            >
                              Inspect
                            </button>
                            {confirmDeleteId === q.id ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteQuizAdmin(q.id, adminSessionToken);
                                  setConfirmDeleteId(null);
                                  onToast('Deleted quiz record.');
                                }}
                                className="text-rose-700 font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(q.id)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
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
      )}

      {/* STUDY NOTES TABLE */}
      {subTab === 'notes' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-slate-900 mb-1">
            Generated AI Study Notes ({filteredNotes.length})
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Review saved study guides, export formatted PDFs, or clean up obsolete notes.
          </p>
          {filteredNotes.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No AI study notes generated yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Note Title</th>
                    <th className="py-2.5 pr-4 font-semibold">Student</th>
                    <th className="py-2.5 pr-4 font-semibold">Subject · Type</th>
                    <th className="py-2.5 pr-4 font-semibold">Created</th>
                    <th className="py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNotes.map((n) => {
                    const student = userById.get(n.userId);
                    return (
                      <tr key={n.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-slate-900">{n.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {n.bookTitle} {n.chapterTitle ? `· ${n.chapterTitle}` : ''}
                          </p>
                        </td>
                        <td className="py-3 pr-4 text-slate-600">{student?.fullName || n.userId.slice(0, 8)}</td>
                        <td className="py-3 pr-4 text-slate-600 capitalize">
                          {n.subject} · {n.noteType.replace('_', ' ')}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-500">
                          {formatAdminTimestamp(n.createdAt)}
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setPreviewNote(n)}
                              className="text-indigo-700 hover:underline cursor-pointer"
                            >
                              Read
                            </button>
                            <button
                              type="button"
                              onClick={() => exportNoteToPdf(n)}
                              className="text-slate-700 hover:underline cursor-pointer"
                            >
                              PDF
                            </button>
                            {confirmDeleteId === n.id ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteNoteAdmin(n.id, adminSessionToken);
                                  setConfirmDeleteId(null);
                                  onToast(`Deleted note "${n.title}".`);
                                }}
                                className="text-rose-700 font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(n.id)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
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
      )}

      {/* Modal: Preview Exam Paper */}
      {previewPaper && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-indigo-700">
                  {previewPaper.institution || 'StudyGenius Academic Assessment'}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900">{previewPaper.title}</h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  {previewPaper.subject} · {previewPaper.durationMinutes}m · {previewPaper.totalMarks} Marks
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPaper(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-700">
              {previewPaper.instructions && (
                <p className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <span className="font-semibold text-slate-900">Instructions:</span> {previewPaper.instructions}
                </p>
              )}
              {previewPaper.mcqs.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Section A — MCQs ({previewPaper.mcqs.length})
                  </h4>
                  {previewPaper.mcqs.map((m, i) => (
                    <div key={i} className="p-3 border border-slate-200 rounded-lg">
                      <p className="font-semibold text-slate-900">
                        {i + 1}. {m.question} [{m.marks}m]
                      </p>
                      <p className="mt-1 text-slate-600">{m.options.join('  |  ')}</p>
                      <p className="mt-1 text-emerald-700 font-medium">Answer: {m.correctAnswer}</p>
                    </div>
                  ))}
                </div>
              )}
              {previewPaper.shortQuestions.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Section B — Short Questions ({previewPaper.shortQuestions.length})
                  </h4>
                  {previewPaper.shortQuestions.map((q, i) => (
                    <div key={i} className="p-3 border border-slate-200 rounded-lg">
                      <p className="font-semibold text-slate-900">
                        Q{i + 1}. {q.question} [{q.marks}m]
                      </p>
                      <p className="mt-1 text-slate-600">Model Answer: {q.modelAnswer}</p>
                    </div>
                  ))}
                </div>
              )}
              {previewPaper.longQuestions.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Section C — Long Questions ({previewPaper.longQuestions.length})
                  </h4>
                  {previewPaper.longQuestions.map((q, i) => (
                    <div key={i} className="p-3 border border-slate-200 rounded-lg">
                      <p className="font-semibold text-slate-900">
                        Q{i + 1}. {q.question} [{q.marks}m]
                      </p>
                      <p className="mt-1 text-slate-600">Rubric: {q.markingRubric}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Exam Paper Meta */}
      {editingPaper && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePaperEdit}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">Edit Exam Paper Details</h3>
              <button
                type="button"
                onClick={() => setEditingPaper(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Paper Title</label>
                <input
                  type="text"
                  required
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Institution Name</label>
                <input
                  type="text"
                  value={pInst}
                  onChange={(e) => setPInst(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Subject</label>
                  <input
                    type="text"
                    required
                    value={pSubject}
                    onChange={(e) => setPSubject(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Difficulty</label>
                  <select
                    value={pDiff}
                    onChange={(e) => setPDiff(e.target.value as 'easy' | 'balanced' | 'hard')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  >
                    <option value="easy">Easy</option>
                    <option value="balanced">Balanced</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Instructions</label>
                <textarea
                  rows={3}
                  value={pInstText}
                  onChange={(e) => setPInstText(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingPaper(null)}
                className="px-4 py-2 font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPaper}
                className="px-4 py-2 font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
              >
                {savingPaper ? 'Saving...' : 'Save Paper'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Quiz Inspector */}
      {previewQuiz && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {previewQuiz.subject} Quiz · {previewQuiz.chapterTitle || previewQuiz.bookTitle}
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  Score: {previewQuiz.score}/{previewQuiz.totalQuestions} ({Math.round(previewQuiz.percentage)}%) · {previewQuiz.difficulty}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuiz(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              {previewQuiz.weakTopics.length > 0 && (
                <p className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                  <span className="font-semibold">Weak Topics:</span> {previewQuiz.weakTopics.join(', ')}
                </p>
              )}
              {previewQuiz.questions.map((q, idx) => (
                <div key={q.id || idx} className="p-3 border border-slate-200 rounded-lg space-y-1">
                  <p className="font-semibold text-slate-900">
                    {idx + 1}. {q.question}
                  </p>
                  <p className="text-emerald-700">Correct Answer: {q.correctAnswer}</p>
                  <p className="text-slate-500">{q.explanation}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Note Reader */}
      {previewNote && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">{previewNote.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {previewNote.subject} · {previewNote.bookTitle} · {previewNote.chapterTitle}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportNoteToPdf(previewNote)}
                  className="px-2.5 py-1 text-xs font-medium text-indigo-700 border border-indigo-200 rounded-lg cursor-pointer"
                >
                  Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewNote(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700 whitespace-pre-wrap">
              <div>{previewNote.contentMarkdown}</div>
              {previewNote.definitions.length > 0 && (
                <div className="border-t border-slate-200 pt-3">
                  <p className="font-semibold text-slate-900 mb-1">Key Definitions</p>
                  <ul className="list-disc pl-4 space-y-1">
                    {previewNote.definitions.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}
              {previewNote.formulas.length > 0 && (
                <div className="border-t border-slate-200 pt-3 font-mono">
                  <p className="font-sans font-semibold text-slate-900 mb-1">Formulas</p>
                  <ul className="list-disc pl-4 space-y-1">
                    {previewNote.formulas.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
