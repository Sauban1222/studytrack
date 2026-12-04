import React, { useEffect, useState } from 'react';
import { Calendar, GraduationCap, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import {
  createExamination,
  deleteExamination,
  fetchBookChapters,
} from '../../services/studyDb';
import type { BookChapter } from '../../types/study';

export default function ExaminationsPage() {
  const { user } = useAuth();
  const { books, examinations } = useStudyData();

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [examDate, setExamDate] = useState('');
  const [bookId, setBookId] = useState('');
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('high');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !bookId) {
      setChapters([]);
      setSelectedChapterIds([]);
      return;
    }
    const chosenBook = books.find((b) => b.id === bookId);
    if (chosenBook && !subject) {
      setSubject(chosenBook.subject);
    }
    fetchBookChapters(user.uid, bookId).then((list) => {
      setChapters(list);
      setSelectedChapterIds([]);
    });
  }, [user, bookId, books]);

  const toggleChapter = (id: string) => {
    setSelectedChapterIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    if (!title.trim() || !subject.trim() || !examDate) {
      setError('Examination title, subject, and date are required.');
      return;
    }

    const chosenBook = books.find((b) => b.id === bookId);
    const chosenChapters = chapters.filter((c) => selectedChapterIds.includes(c.id));

    setSaving(true);
    try {
      await createExamination(user.uid, {
        title: title.trim(),
        subject: subject.trim(),
        examDate,
        bookId: chosenBook?.id || '',
        bookTitle: chosenBook?.title || '',
        includedChapterIds: chosenChapters.map((c) => c.id),
        includedChapterTitles: chosenChapters.map(
          (c) => `Chapter ${c.chapterNumber}: ${c.title}`
        ),
        priority,
        notes: notes.trim(),
      });
      setTitle('');
      setNotes('');
      setSelectedChapterIds([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save examination.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Examination Management
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Link upcoming tests and final exams to your uploaded books and specific chapters so your
          timetable prioritizes urgent material.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Add Examination Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-slate-900">
            Add Upcoming Examination
          </h2>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Examination Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Physics Midterm Test"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Subject
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Physics"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Examination Date
              </label>
              <input
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Textbook
              </label>
              <select
                value={bookId}
                onChange={(e) => setBookId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select book (optional)</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'high' | 'medium' | 'low')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
            </div>
          </div>

          {chapters.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Included Chapters ({selectedChapterIds.length} selected)
              </label>
              <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {chapters.map((ch) => (
                  <label
                    key={ch.id}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedChapterIds.includes(ch.id)}
                      onChange={() => toggleChapter(ch.id)}
                      className="rounded border-slate-300 text-indigo-700"
                    />
                    <span className="truncate">
                      Chapter {ch.chapterNumber}: {ch.title}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Exam Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Format, allowed formula sheet, key focus areas..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Adding...' : 'Add Examination'}
          </button>
        </form>

        {/* Examinations List */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Scheduled Examinations ({examinations.length})
            </h2>
            <GraduationCap className="w-4 h-4 text-slate-400" />
          </div>

          {examinations.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No upcoming examinations yet. Add an examination on the left to prioritize its
              chapters in your study timetable.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {examinations.map((exam) => {
                const daysLeft = Math.ceil(
                  (new Date(`${exam.examDate}T00:00:00`).getTime() - Date.now()) / 86_400_000
                );
                return (
                  <div key={exam.id} className="py-4 flex items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-medium text-indigo-700">{exam.subject}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3.5 h-3.5" />
                          {exam.examDate} ({daysLeft >= 0 ? `${daysLeft}d remaining` : 'Past'})
                        </span>
                        <span>·</span>
                        <span
                          className={
                            exam.priority === 'high'
                              ? 'text-rose-700 font-medium'
                              : exam.priority === 'medium'
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-600'
                          }
                        >
                          {exam.priority} priority
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">{exam.title}</h3>
                      {exam.bookTitle && (
                        <p className="text-xs text-slate-600">Book: {exam.bookTitle}</p>
                      )}
                      {exam.includedChapterTitles.length > 0 && (
                        <p className="text-xs text-slate-600">
                          Chapters: {exam.includedChapterTitles.join(' · ')}
                        </p>
                      )}
                      {exam.notes && (
                        <p className="text-xs text-slate-500 italic">{exam.notes}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => deleteExamination(exam.id)}
                      className="p-2 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer shrink-0"
                      title="Delete examination"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
