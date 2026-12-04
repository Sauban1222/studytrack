import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { isMissingSchemaError } from './authService.ts';
import { requireAuth, type AuthRequest } from './firebaseAdmin.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';

export interface NotificationRecord {
  id: string;
  targetRole: 'all' | 'student' | 'admin';
  targetUserId: string;
  title: string;
  message: string;
  tone: 'info' | 'warning' | 'critical';
  createdBy: string;
  readBy: string[];
  createdAt: string;
}

const memoryNotifications: NotificationRecord[] = [];
const memoryFlashcards = new Map<string, Array<Record<string, unknown>>>();

export function addMemoryNotification(n: NotificationRecord): void {
  memoryNotifications.unshift(n);
  if (memoryNotifications.length > 200) memoryNotifications.length = 200;
}

export function getMemoryNotifications(): NotificationRecord[] {
  return [...memoryNotifications];
}

export function deleteMemoryNotification(id: string): void {
  const idx = memoryNotifications.findIndex((n) => n.id === id);
  if (idx !== -1) memoryNotifications.splice(idx, 1);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapNotificationRow(r: any): NotificationRecord {
  const tone = r.tone === 'warning' || r.tone === 'critical' ? r.tone : 'info';
  const targetRole =
    r.target_role === 'all' || r.target_role === 'admin' ? r.target_role : 'student';
  return {
    id: String(r.id),
    targetRole,
    targetUserId: String(r.target_user_id ?? ''),
    title: String(r.title ?? ''),
    message: String(r.message ?? ''),
    tone,
    createdBy: String(r.created_by ?? ''),
    readBy: Array.isArray(r.read_by) ? r.read_by.map(String) : [],
    createdAt: String(r.created_at ?? new Date().toISOString()),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapFlashcardRow(r: any) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    bookId: String(r.book_id ?? ''),
    bookTitle: String(r.book_title ?? ''),
    chapterId: String(r.chapter_id ?? ''),
    chapterTitle: String(r.chapter_title ?? ''),
    subject: String(r.subject ?? 'General'),
    front: String(r.front ?? ''),
    back: String(r.back ?? ''),
    difficulty: (r.difficulty === 'easy' || r.difficulty === 'hard' ? r.difficulty : 'medium') as
      | 'easy'
      | 'medium'
      | 'hard',
    mastery: Number(r.mastery ?? 1),
    nextReviewDate: String(r.next_review_date ?? ''),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const studentExtrasRouter = Router();

studentExtrasRouter.get('/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  const role = req.user!.role;

  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const { data, error } = await sb
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        if (!isMissingSchemaError(error)) throw error;
      } else {
        const items = (data || [])
          .map(mapNotificationRow)
          .filter(
            (n) =>
              n.targetRole === 'all' ||
              (n.targetUserId && n.targetUserId === uid) ||
              (!n.targetUserId && (n.targetRole === role || (role !== 'student' && n.targetRole === 'admin')))
          );
        res.json({ notifications: items });
        return;
      }
    } catch (err) {
      console.error('student notifications query error:', err);
    }
  }

  const items = memoryNotifications.filter(
    (n) =>
      n.targetRole === 'all' ||
      (n.targetUserId && n.targetUserId === uid) ||
      (!n.targetUserId && n.targetRole === role)
  );
  res.json({ notifications: items });
});

studentExtrasRouter.post('/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  const uid = req.user!.uid;

  const mem = memoryNotifications.find((n) => n.id === id);
  if (mem && !mem.readBy.includes(uid)) {
    mem.readBy.push(uid);
  }

  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const { data } = await sb.from('notifications').select('read_by').eq('id', id).maybeSingle();
      if (data) {
        const current = Array.isArray(data.read_by) ? data.read_by.map(String) : [];
        if (!current.includes(uid)) {
          current.push(uid);
          await sb.from('notifications').update({ read_by: current }).eq('id', id);
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  res.json({ ok: true });
});

const FlashcardSchema = z.object({
  bookId: z.string().max(128).optional().default(''),
  bookTitle: z.string().max(200).optional().default(''),
  chapterId: z.string().max(128).optional().default(''),
  chapterTitle: z.string().max(200).optional().default(''),
  subject: z.string().max(100).optional().default('General'),
  front: z.string().trim().min(1).max(600),
  back: z.string().trim().min(1).max(1500),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
  mastery: z.number().int().min(1).max(5).optional().default(1),
  nextReviewDate: z.string().max(20).optional().default(''),
});

studentExtrasRouter.get('/flashcards', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const { data, error } = await sb
        .from('flashcards')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false });
      if (!error) {
        res.json({ flashcards: (data || []).map(mapFlashcardRow) });
        return;
      }
    } catch {
      // Fallback
    }
  }
  res.json({ flashcards: memoryFlashcards.get(uid) || [] });
});

studentExtrasRouter.post('/flashcards', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = FlashcardSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid flashcard payload.' });
    return;
  }
  const uid = req.user!.uid;
  const id = `fc_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const nowIso = new Date().toISOString();
  const nextReviewDate = parsed.data.nextReviewDate || nowIso.slice(0, 10);

  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const { error } = await sb.from('flashcards').insert({
        id,
        user_id: uid,
        book_id: parsed.data.bookId,
        book_title: parsed.data.bookTitle,
        chapter_id: parsed.data.chapterId,
        chapter_title: parsed.data.chapterTitle,
        subject: parsed.data.subject,
        front: parsed.data.front,
        back: parsed.data.back,
        difficulty: parsed.data.difficulty,
        mastery: parsed.data.mastery,
        next_review_date: nextReviewDate,
        created_at: nowIso,
        updated_at: nowIso,
      });
      if (!error) {
        res.status(201).json({ id });
        return;
      }
      if (!isMissingSchemaError(error)) throw error;
    } catch (err) {
      console.error('flashcard insert error:', err);
      res.status(500).json({ error: 'Failed to create flashcard.' });
      return;
    }
  }

  const list = memoryFlashcards.get(uid) || [];
  list.unshift({
    id,
    userId: uid,
    ...parsed.data,
    nextReviewDate,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  memoryFlashcards.set(uid, list);
  res.status(201).json({ id });
});

studentExtrasRouter.patch('/flashcards/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  const schema = z.object({
    mastery: z.number().int().min(1).max(5).optional(),
    nextReviewDate: z.string().max(20).optional(),
    front: z.string().trim().min(1).max(600).optional(),
    back: z.string().trim().min(1).max(1500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid flashcard update.' });
    return;
  }
  const uid = req.user!.uid;
  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const upd: Record<string, unknown> = { updated_at: nowIso };
      if (parsed.data.mastery !== undefined) upd.mastery = parsed.data.mastery;
      if (parsed.data.nextReviewDate !== undefined) upd.next_review_date = parsed.data.nextReviewDate;
      if (parsed.data.front !== undefined) upd.front = parsed.data.front;
      if (parsed.data.back !== undefined) upd.back = parsed.data.back;
      const { error } = await sb
        .from('flashcards')
        .update(upd)
        .eq('id', id)
        .eq('user_id', uid);
      if (!error) {
        res.json({ ok: true });
        return;
      }
    } catch {
      // Fallback
    }
  }

  const list = memoryFlashcards.get(uid) || [];
  const item = list.find((f) => f.id === id);
  if (item) Object.assign(item, parsed.data, { updatedAt: nowIso });
  res.json({ ok: true });
});

studentExtrasRouter.delete('/flashcards/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  const uid = req.user!.uid;

  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      await sb.from('flashcards').delete().eq('id', id).eq('user_id', uid);
    } catch {
      // Fallback
    }
  }

  const list = memoryFlashcards.get(uid) || [];
  memoryFlashcards.set(
    uid,
    list.filter((f) => f.id !== id)
  );
  res.json({ ok: true });
});
