import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Send } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useStudyData } from '../../hooks/useStudyData';
import { apiPost } from '../../lib/apiClient';
import { fetchBookChunks, saveAssistantMessage } from '../../services/studyDb';
import type { DocumentChunk } from '../../types/study';

const STARTER_PROMPTS = [
  'Explain the main concepts in this book clearly.',
  'Summarize the core topics and takeaways.',
  'Give worked examples based on the passages.',
  'Explain the formulas and what each variable means.',
  'Create 4 practice questions from this material.',
  'Compare two major concepts covered in this book.',
];

function scoreChunkRelevance(chunk: DocumentChunk, question: string): number {
  const words = question
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3);
  const text = chunk.content.toLowerCase();
  return words.reduce((acc, w) => (text.includes(w) ? acc + 1 : acc), 0);
}

export default function AssistantPage() {
  const { user } = useAuth();
  const { books, assistantMessages } = useStudyData();

  const [bookId, setBookId] = useState('');
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookId && books.length > 0) setBookId(books[0].id);
  }, [books, bookId]);

  useEffect(() => {
    if (!user || !bookId) {
      setChunks([]);
      return;
    }
    fetchBookChunks(user.uid, bookId).then(setChunks);
  }, [user, bookId]);

  const selectedBook = books.find((b) => b.id === bookId);

  const bookMessages = useMemo(
    () =>
      bookId
        ? assistantMessages.filter((m) => m.bookId === bookId)
        : assistantMessages,
    [assistantMessages, bookId]
  );

  const handleSend = async (promptOverride?: string) => {
    const qText = (promptOverride ?? question).trim();
    if (!qText || !user || !selectedBook) return;

    setError(null);
    setSending(true);
    if (!promptOverride) setQuestion('');

    try {
      await saveAssistantMessage(user.uid, {
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        role: 'user',
        content: qText,
        citations: [],
        generalKnowledgeNote: '',
      });

      const ranked = [...chunks]
        .sort((a, b) => scoreChunkRelevance(b, qText) - scoreChunkRelevance(a, qText))
        .slice(0, 5)
        .map((c) => ({
          pageStart: c.pageStart,
          pageEnd: c.pageEnd,
          chapterTitle: c.chapterTitle || selectedBook.title,
          content: c.content.slice(0, 6000),
        }));

      const recentHistory = bookMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 1500),
      }));

      const res = await apiPost<
        Record<string, unknown>,
        { answer: string; citations: string[]; generalKnowledgeNote: string }
      >('/api/ai/assistant', {
        question: qText,
        bookTitle: selectedBook.title,
        passages: ranked,
        history: recentHistory,
      });

      await saveAssistantMessage(user.uid, {
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        role: 'assistant',
        content: res.answer,
        citations: res.citations,
        generalKnowledgeNote: res.generalKnowledgeNote || '',
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to answer question.');
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSend();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Textbook-Grounded Study Assistant
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Ask questions anchored in your uploaded books. Verified page references and general
            academic supplements are explicitly separated.
          </p>
        </div>

        <div className="w-full sm:w-72">
          <label className="block text-xs font-medium text-slate-700 mb-1">Active Textbook</label>
          <select
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            <option value="">Select a book</option>
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} ({b.subject})
              </option>
            ))}
          </select>
        </div>
      </div>

      {!selectedBook ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-sm">Upload a textbook in My Library to start asking book-grounded questions.</p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[540px]">
          {/* Quick Starters */}
          <div className="p-4 border-b border-slate-200 flex flex-wrap gap-2">
            {STARTER_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={sending}
                onClick={() => handleSend(p)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:border-indigo-300 hover:text-indigo-800 cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>

          {/* Conversation History */}
          <div className="flex-1 p-6 space-y-5 overflow-y-auto max-h-[460px]">
            {bookMessages.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">
                Ask any question about &ldquo;{selectedBook.title}&rdquo;. Passages are retrieved
                across {chunks.length} indexed chunk{chunks.length === 1 ? '' : 's'}.
              </p>
            ) : (
              bookMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-2xl rounded-xl p-4 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-indigo-700 text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {msg.role === 'assistant' && msg.citations.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200 text-xs text-indigo-800">
                        <span className="font-semibold">Textbook References: </span>
                        {msg.citations.join(' · ')}
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.generalKnowledgeNote && (
                      <div className="mt-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">
                          General Knowledge Supplement:{' '}
                        </span>
                        {msg.generalKnowledgeNote}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {error && <p className="px-6 pb-2 text-xs text-rose-700">{error}</p>}

          {/* Input Bar */}
          <form
            onSubmit={handleFormSubmit}
            className="p-4 border-t border-slate-200 flex items-center gap-3"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={sending}
              placeholder={`Ask about ${selectedBook.title}...`}
              className="flex-1 px-4 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="submit"
              disabled={sending || !question.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              {sending ? 'Thinking...' : 'Ask'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
