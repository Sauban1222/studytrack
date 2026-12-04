import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from './firebaseAdmin.ts';
import { generateOcrFromImage, generateStructuredJSON, Type } from './gemini.ts';
import { getPlatformSettings } from './platformSettings.ts';

const ADMIN_ACCOUNT_EMAIL = 'webdeveloper937@gmail.com';

export const aiRouter = Router();
aiRouter.use(requireAuth);
aiRouter.use(async (req: AuthRequest, res: Response, next: NextFunction) => {
  const isPrivileged =
    req.user?.role === 'admin' ||
    req.user?.role === 'super_admin' ||
    (req.user?.email || '').toLowerCase() === ADMIN_ACCOUNT_EMAIL;
  if (isPrivileged) {
    next();
    return;
  }
  const { settings } = await getPlatformSettings();
  if (settings.maintenanceMode) {
    res.status(503).json({ error: settings.maintenanceMessage });
    return;
  }
  if (req.path === '/generate-timetable' || req.path === '/reschedule-session') {
    if (!settings.enableTimetableGenerator) {
      res.status(403).json({ error: 'Smart Timetable generation is currently paused by an administrator.' });
      return;
    }
  } else if (req.path === '/generate-quiz') {
    if (!settings.enableQuizGenerator) {
      res.status(403).json({ error: 'Quiz Generator is currently paused by an administrator.' });
      return;
    }
  } else if (req.path === '/generate-notes' || req.path === '/test-prep') {
    if (!settings.enableNotesGenerator) {
      res.status(403).json({ error: 'AI Notes generation is currently paused by an administrator.' });
      return;
    }
  } else if (req.path === '/assistant') {
    if (!settings.enableAssistant) {
      res.status(403).json({ error: 'AI Study Assistant is currently paused by an administrator.' });
      return;
    }
  } else if (req.path === '/generate-exam-paper') {
    if (!settings.enableExamPaperBuilder) {
      res.status(403).json({ error: 'Exam Paper Builder is currently paused by an administrator.' });
      return;
    }
  }
  next();
});

const AnalyzeBookSchema = z.object({
  fileName: z.string().min(1).max(200),
  totalPages: z.number().int().min(1).max(10000),
  educationLevel: z.string().max(60).optional().default(''),
  subjectHint: z.string().max(100).optional().default(''),
  chunks: z.array(
    z.object({
      pageStart: z.number().int().min(1),
      pageEnd: z.number().int().min(1),
      text: z.string().max(35000),
    })
  ).min(1).max(20),
});

aiRouter.post('/analyze-book', async (req: AuthRequest, res) => {
  try {
    const parsed = AnalyzeBookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid book analysis payload.', details: parsed.error.flatten() });
      return;
    }

    const { fileName, totalPages, educationLevel, subjectHint, chunks } = parsed.data;
    const combinedExcerpt = chunks
      .map((c) => `[Pages ${c.pageStart}-${c.pageEnd}]\n${c.text}`)
      .join('\n\n---\n\n')
      .slice(0, 120000);

    const result = await generateStructuredJSON<{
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
    }>({
      systemInstruction:
        'You are an academic textbook structure analyzer. Extract only chapters, topics, definitions, formulas, key concepts, examples, figure/diagram references, and potential exam questions that are grounded in the supplied textbook passages. Never invent chapter names, formulas, definitions, or page numbers not supported by the text. If the text appears sparse, truncated, or unclear, set requiresReview=true.',
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/analyze-book' },
      prompt: `File name: ${fileName}\nTotal pages: ${totalPages}\nStudent education level: ${educationLevel || 'Not specified'}\nSubject hint: ${subjectHint || 'Detect from content'}\n\nTextbook excerpts:\n${combinedExcerpt}`,
      schema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subject: { type: Type.STRING },
          author: { type: Type.STRING },
          summary: { type: Type.STRING },
          requiresReview: { type: Type.BOOLEAN },
          chapters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                chapterNumber: { type: Type.INTEGER },
                title: { type: Type.STRING },
                pageRange: { type: Type.STRING },
                difficulty: { type: Type.STRING, enum: ['easy', 'medium', 'hard'] },
                estimatedMinutes: { type: Type.INTEGER },
                topics: { type: Type.ARRAY, items: { type: Type.STRING } },
                definitions: { type: Type.ARRAY, items: { type: Type.STRING } },
                formulas: { type: Type.ARRAY, items: { type: Type.STRING } },
                keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                examples: { type: Type.ARRAY, items: { type: Type.STRING } },
                diagramRefs: { type: Type.ARRAY, items: { type: Type.STRING } },
                potentialQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'chapterNumber', 'title', 'pageRange', 'difficulty', 'estimatedMinutes',
                'topics', 'definitions', 'formulas', 'keyConcepts', 'examples',
                'diagramRefs', 'potentialQuestions',
              ],
            },
          },
        },
        required: ['title', 'subject', 'author', 'summary', 'requiresReview', 'chapters'],
      },
    });

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to analyze book.';
    console.error('analyze-book error:', err);
    res.status(500).json({ error: message });
  }
});

const OcrPageSchema = z.object({
  base64Image: z.string().min(10).max(8_000_000),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  pageNumber: z.number().int().min(1).max(10000),
});

aiRouter.post('/ocr-page', async (req: AuthRequest, res) => {
  try {
    const parsed = OcrPageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid OCR request payload.' });
      return;
    }
    const text = await generateOcrFromImage({
      ...parsed.data,
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/ocr-page' },
    });
    res.json({ text });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'OCR failed.';
    console.error('ocr-page error:', err);
    res.status(500).json({ error: message });
  }
});

const TimeSlotSchema = z.object({
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
});

const TimetableRequestSchema = z.object({
  weekStartDate: z.string().min(8).max(20),
  availability: z.object({
    weeklySlots: z.record(z.string(), z.array(TimeSlotSchema)),
    preferredStudyDurationMin: z.number().int().min(15).max(240),
    breakDurationMin: z.number().int().min(5).max(60),
    maxDailyStudyHours: z.number().min(1).max(16),
    preferredStudyTime: z.string(),
    weeklyHolidays: z.array(z.string()),
  }),
  chapters: z.array(
    z.object({
      id: z.string(),
      bookId: z.string(),
      bookTitle: z.string(),
      subject: z.string(),
      title: z.string(),
      difficulty: z.string(),
      estimatedMinutes: z.number().int(),
      completed: z.boolean(),
      topics: z.array(z.string()),
    })
  ),
  examinations: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      subject: z.string(),
      examDate: z.string(),
      priority: z.string(),
      includedChapterIds: z.array(z.string()),
      includedChapterTitles: z.array(z.string()),
    })
  ),
  quizPerformanceSummary: z.array(
    z.object({
      subject: z.string(),
      averagePercentage: z.number(),
    })
  ),
});

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function validateGeneratedSlots(
  sessions: Array<{
    dayOfWeek: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    sessionType: string;
  }>,
  weeklySlots: Record<string, Array<{ start: string; end: string }>>,
  weeklyHolidays: string[],
  maxDailyStudyHours: number
): { valid: boolean; filteredSessions: typeof sessions; warnings: string[] } {
  const warnings: string[] = [];
  const validSessions: typeof sessions = [];
  const perDayOccupied: Record<string, Array<{ s: number; e: number }>> = {};
  const perDayStudyMins: Record<string, number> = {};

  for (const sess of sessions) {
    if (weeklyHolidays.includes(sess.dayOfWeek)) {
      warnings.push(`Skipped ${sess.dayOfWeek} slot because it is marked as a weekly holiday.`);
      continue;
    }
    const dayAvail = weeklySlots[sess.dayOfWeek] || [];
    if (!dayAvail.length) {
      warnings.push(`Skipped ${sess.dayOfWeek} slot (${sess.startTime}-${sess.endTime}) outside availability.`);
      continue;
    }
    if (!/^\d{2}:\d{2}$/.test(sess.startTime) || !/^\d{2}:\d{2}$/.test(sess.endTime)) {
      continue;
    }
    const sMin = toMinutes(sess.startTime);
    const eMin = toMinutes(sess.endTime);
    if (eMin <= sMin) continue;

    const fitsInAvail = dayAvail.some(
      (slot) => sMin >= toMinutes(slot.start) && eMin <= toMinutes(slot.end)
    );
    if (!fitsInAvail) {
      warnings.push(`Removed ${sess.dayOfWeek} ${sess.startTime}-${sess.endTime} as it fell outside available windows.`);
      continue;
    }

    const occupied = perDayOccupied[sess.dayOfWeek] || [];
    const overlaps = occupied.some((o) => sMin < o.e && eMin > o.s);
    if (overlaps) {
      warnings.push(`Removed overlapping session on ${sess.dayOfWeek} at ${sess.startTime}.`);
      continue;
    }

    const duration = eMin - sMin;
    if (sess.sessionType !== 'break') {
      const currentStudy = perDayStudyMins[sess.dayOfWeek] || 0;
      if (currentStudy + duration > maxDailyStudyHours * 60 + 5) {
        warnings.push(`Trimmed ${sess.dayOfWeek} session to respect max daily limit of ${maxDailyStudyHours}h.`);
        continue;
      }
      perDayStudyMins[sess.dayOfWeek] = currentStudy + duration;
    }

    occupied.push({ s: sMin, e: eMin });
    perDayOccupied[sess.dayOfWeek] = occupied;
    validSessions.push({ ...sess, durationMinutes: duration });
  }

  return {
    valid: validSessions.length > 0,
    filteredSessions: validSessions,
    warnings,
  };
}

aiRouter.post('/generate-timetable', async (req: AuthRequest, res) => {
  try {
    const parsed = TimetableRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid timetable generation payload.', details: parsed.error.flatten() });
      return;
    }

    const { weekStartDate, availability, chapters, examinations, quizPerformanceSummary } = parsed.data;
    const pendingChapters = chapters.filter((c) => !c.completed);

    let totalAvailMinutes = 0;
    for (const [day, slots] of Object.entries(availability.weeklySlots)) {
      if (availability.weeklyHolidays.includes(day)) continue;
      for (const slot of slots) {
        const diff = toMinutes(slot.end) - toMinutes(slot.start);
        if (diff > 0) totalAvailMinutes += diff;
      }
    }

    if (totalAvailMinutes < 30) {
      res.json({
        title: `Weekly Study Plan (${weekStartDate})`,
        feasible: false,
        conflictExplanation:
          'You currently have fewer than 30 minutes of available study time configured this week (excluding holidays). Please add available periods on the Availability page.',
        recommendations: [
          'Open Availability Management and add at least 3-5 study windows this week.',
          'Check that your weekly holidays do not block all days.',
        ],
        sessions: [],
      });
      return;
    }

    const totalRequiredMinutes = pendingChapters.reduce((acc, ch) => acc + ch.estimatedMinutes, 0);

    const result = await generateStructuredJSON<{
      title: string;
      feasible: boolean;
      conflictExplanation: string;
      recommendations: string[];
      sessions: Array<{
        dayOfWeek: string;
        dateOffsetDays: number;
        startTime: string;
        endTime: string;
        durationMinutes: number;
        sessionType: 'study' | 'break' | 'revision' | 'practice';
        subject: string;
        bookId: string;
        bookTitle: string;
        chapterId: string;
        chapterTitle: string;
        topic: string;
        priority: 'high' | 'medium' | 'low';
        notes: string;
      }>;
    }>({
      systemInstruction: `You are an expert academic study planner. Build a realistic, non-overlapping weekly study timetable strictly inside the student's available time slots.
RULES:
1. NEVER schedule outside the student's exact HH:MM availability windows for each day.
2. NEVER schedule on weeklyHolidays.
3. NEVER overlap two sessions on the same day.
4. Respect maxDailyStudyHours per day (excluding breaks).
5. Insert short break sessions (breakDurationMin) between long study blocks.
6. Prioritize upcoming examinations (earliest examDate and highest priority first) and weaker quiz subjects.
7. Include revision and practice sessions alongside chapter study.
8. HONEST FEASIBILITY CHECK: Total available weekly minutes is ${totalAvailMinutes} mins while estimated pending chapter effort is ${totalRequiredMinutes} mins. If the upcoming exam workload cannot reasonably fit before exam dates or within available hours, set feasible=false, clearly explain the exact shortfall in conflictExplanation, and still schedule the highest-priority sessions that DO fit within availability.`,
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/generate-timetable' },
      prompt: JSON.stringify({
        weekStartDate,
        availability,
        totalAvailableWeeklyMinutes: totalAvailMinutes,
        totalPendingChapterMinutes: totalRequiredMinutes,
        pendingChapters,
        examinations,
        quizPerformanceSummary,
      }),
      schema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          feasible: { type: Type.BOOLEAN },
          conflictExplanation: { type: Type.STRING },
          recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          sessions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                dayOfWeek: { type: Type.STRING },
                dateOffsetDays: { type: Type.INTEGER },
                startTime: { type: Type.STRING },
                endTime: { type: Type.STRING },
                durationMinutes: { type: Type.INTEGER },
                sessionType: { type: Type.STRING, enum: ['study', 'break', 'revision', 'practice'] },
                subject: { type: Type.STRING },
                bookId: { type: Type.STRING },
                bookTitle: { type: Type.STRING },
                chapterId: { type: Type.STRING },
                chapterTitle: { type: Type.STRING },
                topic: { type: Type.STRING },
                priority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
                notes: { type: Type.STRING },
              },
              required: [
                'dayOfWeek', 'dateOffsetDays', 'startTime', 'endTime', 'durationMinutes',
                'sessionType', 'subject', 'bookId', 'bookTitle', 'chapterId',
                'chapterTitle', 'topic', 'priority', 'notes',
              ],
            },
          },
        },
        required: ['title', 'feasible', 'conflictExplanation', 'recommendations', 'sessions'],
      },
    });

    const validation = validateGeneratedSlots(
      result.sessions,
      availability.weeklySlots,
      availability.weeklyHolidays,
      availability.maxDailyStudyHours
    );

    const startDateObj = new Date(`${weekStartDate}T00:00:00`);
    const dayIndexMap: Record<string, number> = {
      Monday: 0,
      Tuesday: 1,
      Wednesday: 2,
      Thursday: 3,
      Friday: 4,
      Saturday: 5,
      Sunday: 6,
    };

    const normalizedSessions = validation.filteredSessions.map((s) => {
      const idx = dayIndexMap[s.dayOfWeek] ?? 0;
      const d = new Date(startDateObj);
      d.setDate(startDateObj.getDate() + idx);
      const isoDate = d.toISOString().slice(0, 10);
      return {
        ...s,
        date: isoDate,
      };
    });

    res.json({
      title: result.title,
      feasible: result.feasible && totalAvailMinutes >= Math.min(totalRequiredMinutes, 60),
      conflictExplanation: [result.conflictExplanation, ...validation.warnings].filter(Boolean).join(' '),
      recommendations: result.recommendations,
      sessions: normalizedSessions,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate timetable.';
    console.error('generate-timetable error:', err);
    res.status(500).json({ error: message });
  }
});

const RescheduleSchema = z.object({
  missedSession: z.object({
    id: z.string(),
    subject: z.string(),
    bookTitle: z.string(),
    chapterTitle: z.string(),
    topic: z.string(),
    durationMinutes: z.number().int(),
    priority: z.string(),
  }),
  weeklySlots: z.record(z.string(), z.array(TimeSlotSchema)),
  weeklyHolidays: z.array(z.string()),
  existingSessions: z.array(
    z.object({
      dayOfWeek: z.string(),
      startTime: z.string(),
      endTime: z.string(),
      status: z.string(),
    })
  ),
  examinations: z.array(
    z.object({
      title: z.string(),
      subject: z.string(),
      examDate: z.string(),
      priority: z.string(),
    })
  ),
});

aiRouter.post('/reschedule-session', async (req: AuthRequest, res) => {
  try {
    const parsed = RescheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reschedule request.' });
      return;
    }

    const { missedSession, weeklySlots, weeklyHolidays, existingSessions, examinations } = parsed.data;
    const result = await generateStructuredJSON<{
      dayOfWeek: string;
      startTime: string;
      endTime: string;
      rationale: string;
      feasible: boolean;
    }>({
      systemInstruction:
        'Find the earliest conflict-free time slot inside the student weeklySlots (excluding weeklyHolidays and already-occupied existingSessions) to reschedule the missed study session. Respect exam priorities.',
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/reschedule-session' },
      prompt: JSON.stringify({
        missedSession,
        weeklySlots,
        weeklyHolidays,
        occupiedSessions: existingSessions.filter((s) => s.status !== 'missed' && s.status !== 'skipped'),
        examinations,
      }),
      schema: {
        type: Type.OBJECT,
        properties: {
          dayOfWeek: { type: Type.STRING },
          startTime: { type: Type.STRING },
          endTime: { type: Type.STRING },
          rationale: { type: Type.STRING },
          feasible: { type: Type.BOOLEAN },
        },
        required: ['dayOfWeek', 'startTime', 'endTime', 'rationale', 'feasible'],
      },
    });

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to reschedule session.';
    console.error('reschedule-session error:', err);
    res.status(500).json({ error: message });
  }
});

const TestPrepSchema = z.object({
  subject: z.string().min(1).max(100),
  bookTitle: z.string().min(1).max(200),
  chapterTitle: z.string().min(1).max(200),
  testDate: z.string().max(30),
  prepLevel: z.string().max(60),
  chapterDetails: z.object({
    topics: z.array(z.string()),
    definitions: z.array(z.string()),
    formulas: z.array(z.string()),
    keyConcepts: z.array(z.string()),
  }),
  passages: z.array(z.string()).max(10),
});

aiRouter.post('/test-prep', async (req: AuthRequest, res) => {
  try {
    const parsed = TestPrepSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid test prep request.' });
      return;
    }

    const { subject, bookTitle, chapterTitle, testDate, prepLevel, chapterDetails, passages } = parsed.data;
    const result = await generateStructuredJSON<{
      importantTopics: string[];
      importantDefinitions: Array<{ term: string; definition: string; source: 'textbook' | 'supplementary' }>;
      formulaSheet: Array<{ formula: string; explanation: string; variables: string; source: 'textbook' | 'supplementary' }>;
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
    }>({
      systemInstruction:
        'You are an exam preparation specialist. Ground every definition, formula, and topic in the supplied textbook chapter data and passages first. Label each definition/formula as "textbook" if present in the supplied material or "supplementary" if added for clarity. Never fabricate page numbers.',
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/test-prep' },
      prompt: JSON.stringify({
        subject,
        bookTitle,
        chapterTitle,
        testDate,
        prepLevel,
        chapterDetails,
        textbookPassages: passages.join('\n\n').slice(0, 45000),
      }),
      schema: {
        type: Type.OBJECT,
        properties: {
          importantTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
          importantDefinitions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
                source: { type: Type.STRING, enum: ['textbook', 'supplementary'] },
              },
              required: ['term', 'definition', 'source'],
            },
          },
          formulaSheet: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                formula: { type: Type.STRING },
                explanation: { type: Type.STRING },
                variables: { type: Type.STRING },
                source: { type: Type.STRING, enum: ['textbook', 'supplementary'] },
              },
              required: ['formula', 'explanation', 'variables', 'source'],
            },
          },
          importantQuestions: {
            type: Type.OBJECT,
            properties: {
              short: { type: Type.ARRAY, items: { type: Type.STRING } },
              long: { type: Type.ARRAY, items: { type: Type.STRING } },
              conceptual: { type: Type.ARRAY, items: { type: Type.STRING } },
              numerical: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['short', 'long', 'conceptual', 'numerical'],
          },
          quickRevisionMarkdown: { type: Type.STRING },
          mockTest: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                type: { type: Type.STRING, enum: ['mcq', 'short'] },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                answer: { type: Type.STRING },
                marks: { type: Type.INTEGER },
              },
              required: ['question', 'type', 'options', 'answer', 'marks'],
            },
          },
          supplementaryNotice: { type: Type.STRING },
        },
        required: [
          'importantTopics', 'importantDefinitions', 'formulaSheet',
          'importantQuestions', 'quickRevisionMarkdown', 'mockTest', 'supplementaryNotice',
        ],
      },
    });

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate test preparation guide.';
    console.error('test-prep error:', err);
    res.status(500).json({ error: message });
  }
});

const QuizSchema = z.object({
  subject: z.string().min(1).max(100),
  bookTitle: z.string().min(1).max(200),
  chapterTitle: z.string().min(1).max(200),
  topic: z.string().max(200).optional().default(''),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  questionCount: z.number().int().min(1).max(25),
  questionTypes: z.array(z.enum(['mcq', 'true_false', 'short_answer'])).min(1),
  passages: z.array(z.string()).max(10),
  chapterTopics: z.array(z.string()).max(40),
});

aiRouter.post('/generate-quiz', async (req: AuthRequest, res) => {
  try {
    const parsed = QuizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quiz generation request.' });
      return;
    }

    const { subject, bookTitle, chapterTitle, topic, difficulty, questionCount, questionTypes, passages, chapterTopics } = parsed.data;
    const result = await generateStructuredJSON<{
      questions: Array<{
        id: string;
        type: 'mcq' | 'true_false' | 'short_answer';
        question: string;
        options: string[];
        correctAnswer: string;
        explanation: string;
        difficulty: 'easy' | 'medium' | 'hard';
        topicReference: string;
      }>;
    }>({
      systemInstruction:
        'Generate an exam-grade quiz strictly based on the provided textbook chapter passages and topics. For mcq questions provide exactly 4 options. For true_false provide ["True", "False"]. For short_answer provide an empty options array and a concise model answer in correctAnswer.',
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/generate-quiz' },
      prompt: JSON.stringify({
        subject,
        bookTitle,
        chapterTitle,
        focusTopic: topic || 'All chapter topics',
        difficulty,
        questionCount,
        allowedTypes: questionTypes,
        chapterTopics,
        passages: passages.join('\n\n').slice(0, 45000),
      }),
      schema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                type: { type: Type.STRING, enum: ['mcq', 'true_false', 'short_answer'] },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctAnswer: { type: Type.STRING },
                explanation: { type: Type.STRING },
                difficulty: { type: Type.STRING, enum: ['easy', 'medium', 'hard'] },
                topicReference: { type: Type.STRING },
              },
              required: [
                'id', 'type', 'question', 'options', 'correctAnswer',
                'explanation', 'difficulty', 'topicReference',
              ],
            },
          },
        },
        required: ['questions'],
      },
    });

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate quiz.';
    console.error('generate-quiz error:', err);
    res.status(500).json({ error: message });
  }
});

const NotesSchema = z.object({
  noteType: z.enum(['short', 'detailed', 'summary', 'definitions', 'formulas', 'questions', 'last_minute']),
  subject: z.string().min(1).max(100),
  bookTitle: z.string().min(1).max(200),
  chapterTitle: z.string().min(1).max(200),
  learningLevel: z.string().min(1).max(60),
  language: z.string().min(1).max(40),
  examFocused: z.boolean(),
  passages: z.array(z.string()).max(10),
  chapterData: z.object({
    topics: z.array(z.string()),
    definitions: z.array(z.string()),
    formulas: z.array(z.string()),
  }),
});

aiRouter.post('/generate-notes', async (req: AuthRequest, res) => {
  try {
    const parsed = NotesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notes generation payload.' });
      return;
    }

    const { noteType, subject, bookTitle, chapterTitle, learningLevel, language, examFocused, passages, chapterData } = parsed.data;
    const result = await generateStructuredJSON<{
      title: string;
      contentMarkdown: string;
      definitions: string[];
      formulas: string[];
      importantQuestions: string[];
    }>({
      systemInstruction:
        'Generate structured, high-clarity academic study notes grounded in the supplied textbook material. Format contentMarkdown with clean headings and bullet points suitable for both reading and PDF export.',
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/generate-notes' },
      prompt: JSON.stringify({
        noteType,
        subject,
        bookTitle,
        chapterTitle,
        learningLevel,
        language,
        examFocused,
        chapterData,
        passages: passages.join('\n\n').slice(0, 45000),
      }),
      schema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          contentMarkdown: { type: Type.STRING },
          definitions: { type: Type.ARRAY, items: { type: Type.STRING } },
          formulas: { type: Type.ARRAY, items: { type: Type.STRING } },
          importantQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['title', 'contentMarkdown', 'definitions', 'formulas', 'importantQuestions'],
      },
    });

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate notes.';
    console.error('generate-notes error:', err);
    res.status(500).json({ error: message });
  }
});

const AssistantSchema = z.object({
  question: z.string().min(1).max(2000),
  bookTitle: z.string().min(1).max(200),
  passages: z.array(
    z.object({
      pageStart: z.number().int(),
      pageEnd: z.number().int(),
      chapterTitle: z.string(),
      content: z.string(),
    })
  ).max(8),
  history: z.array(
    z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string(),
    })
  ).max(10),
});

aiRouter.post('/assistant', async (req: AuthRequest, res) => {
  try {
    const parsed = AssistantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid assistant request.' });
      return;
    }

    const { question, bookTitle, passages, history } = parsed.data;
    const result = await generateStructuredJSON<{
      answer: string;
      citations: string[];
      generalKnowledgeNote: string;
    }>({
      systemInstruction:
        'You are the StudyGenius AI Academic Assistant. Answer the student question primarily using the supplied textbook passages. ONLY cite page numbers and chapters that explicitly appear in the supplied passages (e.g., "Pages 12-15 · Chapter 2"). If any part of your explanation draws on general academic knowledge beyond the supplied passages, explicitly place a concise note in generalKnowledgeNote explaining what came from general knowledge.',
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/assistant' },
      prompt: JSON.stringify({
        bookTitle,
        retrievedPassages: passages,
        recentHistory: history,
        studentQuestion: question,
      }),
      schema: {
        type: Type.OBJECT,
        properties: {
          answer: { type: Type.STRING },
          citations: { type: Type.ARRAY, items: { type: Type.STRING } },
          generalKnowledgeNote: { type: Type.STRING },
        },
        required: ['answer', 'citations', 'generalKnowledgeNote'],
      },
    });

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Assistant request failed.';
    console.error('assistant error:', err);
    res.status(500).json({ error: message });
  }
});

const AnalyticsRecSchema = z.object({
  totalStudyHours: z.number(),
  completedSessions: z.number().int(),
  missedSessions: z.number().int(),
  completedChapters: z.number().int(),
  remainingChapters: z.number().int(),
  averageQuizScore: z.number(),
  subjectBreakdown: z.array(
    z.object({
      subject: z.string(),
      quizAverage: z.number(),
      chaptersCompleted: z.number(),
      chaptersTotal: z.number(),
    })
  ),
  upcomingExams: z.array(
    z.object({
      title: z.string(),
      subject: z.string(),
      examDate: z.string(),
      priority: z.string(),
    })
  ),
});

aiRouter.post('/analytics-recommendations', async (req: AuthRequest, res) => {
  try {
    const parsed = AnalyticsRecSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid analytics summary payload.' });
      return;
    }

    const result = await generateStructuredJSON<{
      recommendations: Array<{
        title: string;
        reason: string;
        actionLabel: string;
        targetRoute: string;
      }>;
    }>({
      systemInstruction:
        'Provide 3 to 4 concrete, actionable study recommendations grounded strictly in the student metrics provided. targetRoute must be one of: "/student/study-planner", "/student/quizzes", "/student/test-preparation", "/student/revision", "/student/library", "/student/examinations".',
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/analytics-recommendations' },
      prompt: JSON.stringify(parsed.data),
      schema: {
        type: Type.OBJECT,
        properties: {
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                reason: { type: Type.STRING },
                actionLabel: { type: Type.STRING },
                targetRoute: { type: Type.STRING },
              },
              required: ['title', 'reason', 'actionLabel', 'targetRoute'],
            },
          },
        },
        required: ['recommendations'],
      },
    });

    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate recommendations.';
    console.error('analytics-recommendations error:', err);
    res.status(500).json({ error: message });
  }
});

const ExamPaperSchema = z.object({
  title: z.string().max(200).optional().default(''),
  institution: z.string().max(160).optional().default(''),
  subject: z.string().min(1).max(100),
  bookTitle: z.string().max(200).optional().default(''),
  chapterTitles: z.array(z.string().max(200)).max(40).optional().default([]),
  customPrompt: z.string().max(1500).optional().default(''),
  difficulty: z.enum(['easy', 'balanced', 'hard']).default('balanced'),
  durationMinutes: z.number().int().min(5).max(360).default(90),
  mcqCount: z.number().int().min(0).max(40).default(10),
  mcqMarks: z.number().int().min(1).max(10).default(1),
  shortCount: z.number().int().min(0).max(30).default(5),
  shortMarks: z.number().int().min(1).max(20).default(3),
  longCount: z.number().int().min(0).max(20).default(3),
  longMarks: z.number().int().min(1).max(30).default(10),
  passages: z.array(z.string()).max(15).optional().default([]),
  chapterData: z
    .object({
      topics: z.array(z.string()).max(80).default([]),
      definitions: z.array(z.string()).max(80).default([]),
      formulas: z.array(z.string()).max(80).default([]),
      potentialQuestions: z.array(z.string()).max(60).default([]),
    })
    .optional()
    .default({ topics: [], definitions: [], formulas: [], potentialQuestions: [] }),
});

aiRouter.post('/generate-exam-paper', async (req: AuthRequest, res) => {
  try {
    const parsed = ExamPaperSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid exam paper request payload.', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    if (data.mcqCount + data.shortCount + data.longCount < 1 && !data.customPrompt.trim()) {
      res.status(400).json({ error: 'Select at least one MCQ, short question, or long question (or provide custom instructions).' });
      return;
    }

    const result = await generateStructuredJSON<{
      title: string;
      instructions: string;
      mcqs: Array<{
        number: number;
        question: string;
        options: string[];
        correctAnswer: string;
        explanation: string;
        marks: number;
      }>;
      shortQuestions: Array<{
        number: number;
        question: string;
        modelAnswer: string;
        markingPoints: string;
        marks: number;
      }>;
      longQuestions: Array<{
        number: number;
        question: string;
        modelAnswer: string;
        markingRubric: string;
        marks: number;
      }>;
    }>({
      systemInstruction: `You are an expert board and university examination setter. Create a formal, balanced, unambiguous examination paper strictly grounded in the provided textbook material and student instructions.
REQUIREMENTS:
1. Follow the requested counts and marks unless the student's customPrompt explicitly asks for a different breakdown.
2. Every MCQ must have exactly 4 distinct options ("options" array length = 4) and "correctAnswer" must match one of the options verbatim.
3. Short questions should test concise definitions, derivations, conceptual reasoning, or brief calculations with clear markingPoints.
4. Long questions should test structured problem solving, essays, proofs, or multi-part analysis with a clear markingRubric and thorough modelAnswer.
5. Do not fabricate page numbers or textbook quotes not present in the supplied passages.`,
      telemetry: { userId: req.user!.uid, userRole: req.user!.role, endpoint: '/api/ai/generate-exam-paper' },
      prompt: JSON.stringify({
        requestedTitle: data.title || `${data.subject} Examination Paper`,
        institution: data.institution || 'StudyGenius Academic Assessment',
        subject: data.subject,
        bookTitle: data.bookTitle || 'Curriculum Syllabus',
        chapterTitles: data.chapterTitles,
        customPrompt: data.customPrompt,
        difficulty: data.difficulty,
        durationMinutes: data.durationMinutes,
        sectionTargets: {
          sectionA_MCQs: { count: data.mcqCount, marksEach: data.mcqMarks },
          sectionB_ShortQuestions: { count: data.shortCount, marksEach: data.shortMarks },
          sectionC_LongQuestions: { count: data.longCount, marksEach: data.longMarks },
        },
        chapterData: data.chapterData,
        textbookPassages: data.passages.join('\n\n').slice(0, 55000),
      }),
      schema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          instructions: { type: Type.STRING },
          mcqs: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctAnswer: { type: Type.STRING },
                explanation: { type: Type.STRING },
                marks: { type: Type.INTEGER },
              },
              required: ['number', 'question', 'options', 'correctAnswer', 'explanation', 'marks'],
            },
          },
          shortQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                question: { type: Type.STRING },
                modelAnswer: { type: Type.STRING },
                markingPoints: { type: Type.STRING },
                marks: { type: Type.INTEGER },
              },
              required: ['number', 'question', 'modelAnswer', 'markingPoints', 'marks'],
            },
          },
          longQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                question: { type: Type.STRING },
                modelAnswer: { type: Type.STRING },
                markingRubric: { type: Type.STRING },
                marks: { type: Type.INTEGER },
              },
              required: ['number', 'question', 'modelAnswer', 'markingRubric', 'marks'],
            },
          },
        },
        required: ['title', 'instructions', 'mcqs', 'shortQuestions', 'longQuestions'],
      },
    });

    const mcqs = (result.mcqs || []).slice(0, 40).map((q, idx) => ({
      number: q.number || idx + 1,
      question: q.question,
      options: (q.options || []).slice(0, 4),
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      marks: Math.max(1, Math.min(10, Math.round(q.marks || data.mcqMarks))),
    }));

    const shortQuestions = (result.shortQuestions || []).slice(0, 30).map((q, idx) => ({
      number: q.number || idx + 1,
      question: q.question,
      modelAnswer: q.modelAnswer,
      markingPoints: q.markingPoints,
      marks: Math.max(1, Math.min(20, Math.round(q.marks || data.shortMarks))),
    }));

    const longQuestions = (result.longQuestions || []).slice(0, 20).map((q, idx) => ({
      number: q.number || idx + 1,
      question: q.question,
      modelAnswer: q.modelAnswer,
      markingRubric: q.markingRubric,
      marks: Math.max(1, Math.min(30, Math.round(q.marks || data.longMarks))),
    }));

    const totalMarks =
      mcqs.reduce((s, q) => s + q.marks, 0) +
      shortQuestions.reduce((s, q) => s + q.marks, 0) +
      longQuestions.reduce((s, q) => s + q.marks, 0);

    res.json({
      title: result.title || data.title || `${data.subject} Examination Paper`,
      instructions:
        result.instructions ||
        'Attempt all sections carefully. Write clear, legible answers and show full derivations where required.',
      totalMarks: Math.max(1, totalMarks),
      mcqs,
      shortQuestions,
      longQuestions,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate exam paper.';
    console.error('generate-exam-paper error:', err);
    res.status(500).json({ error: message });
  }
});

