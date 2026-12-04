export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  educationLevel: string;
  gradeOrClass: string;
  subjects: string[];
  preferredLanguage: string;
  dailyStudyTargetHours: number;
  learningPreferences: string;
  onboardingCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type BookProcessingStatus = 'processing' | 'ready' | 'needs_review' | 'failed';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export interface Book {
  id: string;
  userId: string;
  title: string;
  subject: string;
  author: string;
  educationLevel: string;
  totalPages: number;
  fileName: string;
  fileSizeBytes: number;
  processingStatus: BookProcessingStatus;
  requiresReview: boolean;
  summary: string;
  chapterCount: number;
  completedChaptersCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookChapter {
  id: string;
  userId: string;
  bookId: string;
  chapterNumber: number;
  title: string;
  pageRange: string;
  difficulty: DifficultyLevel;
  estimatedMinutes: number;
  completed: boolean;
  confidenceLevel: number;
  topics: string[];
  definitions: string[];
  formulas: string[];
  keyConcepts: string[];
  examples: string[];
  diagramRefs: string[];
  potentialQuestions: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentChunk {
  id: string;
  userId: string;
  bookId: string;
  chunkIndex: number;
  pageStart: number;
  pageEnd: number;
  chapterTitle: string;
  content: string;
  createdAt?: unknown;
}

export interface TimeWindow {
  start: string;
  end: string;
}

export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export interface AvailabilityProfile {
  userId: string;
  weeklySlots: Record<DayOfWeek, TimeWindow[]>;
  schoolHoursStart: string;
  schoolHoursEnd: string;
  sleepStart: string;
  sleepEnd: string;
  preferredStudyDurationMin: number;
  breakDurationMin: number;
  maxDailyStudyHours: number;
  preferredStudyTime: 'morning' | 'afternoon' | 'evening' | 'night' | 'flexible';
  weeklyHolidays: DayOfWeek[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Examination {
  id: string;
  userId: string;
  title: string;
  subject: string;
  examDate: string;
  bookId: string;
  bookTitle: string;
  includedChapterIds: string[];
  includedChapterTitles: string[];
  priority: 'high' | 'medium' | 'low';
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Timetable {
  id: string;
  userId: string;
  title: string;
  weekStartDate: string;
  feasible: boolean;
  conflictExplanation: string;
  recommendations: string[];
  totalPlannedMinutes: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SessionType = 'study' | 'break' | 'revision' | 'practice';
export type SessionStatus = 'planned' | 'completed' | 'missed' | 'skipped' | 'rescheduled';

export interface StudySession {
  id: string;
  userId: string;
  timetableId: string;
  dayOfWeek: DayOfWeek | string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  sessionType: SessionType;
  subject: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  topic: string;
  priority: 'high' | 'medium' | 'low';
  status: SessionStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuizQuestion {
  id: string;
  type: 'mcq' | 'true_false' | 'short_answer';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  difficulty: DifficultyLevel;
  topicReference: string;
}

export interface QuizAnswer {
  questionId: string;
  userAnswer: string;
  isCorrect: boolean;
}

export interface Quiz {
  id: string;
  userId: string;
  subject: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  topic: string;
  difficulty: DifficultyLevel;
  questionCount: number;
  timedMinutes: number;
  questions: QuizQuestion[];
  answers: QuizAnswer[];
  score: number;
  totalQuestions: number;
  percentage: number;
  weakTopics: string[];
  recommendations: string[];
  status: 'ready' | 'completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NoteType =
  | 'short'
  | 'detailed'
  | 'summary'
  | 'definitions'
  | 'formulas'
  | 'questions'
  | 'last_minute'
  | 'test_prep';

export interface Note {
  id: string;
  userId: string;
  noteType: NoteType;
  subject: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  title: string;
  learningLevel: string;
  language: string;
  examFocused: boolean;
  contentMarkdown: string;
  definitions: string[];
  formulas: string[];
  importantQuestions: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RevisionTask {
  id: string;
  userId: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  subject: string;
  stage: number;
  intervalDays: number;
  dueDate: string;
  difficulty: DifficultyLevel;
  lastQuizScore: number;
  confidence: number;
  status: 'pending' | 'completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AssistantMessage {
  id: string;
  userId: string;
  bookId: string;
  bookTitle: string;
  role: 'user' | 'assistant';
  content: string;
  citations: string[];
  generalKnowledgeNote: string;
  createdAt?: unknown;
}

export type ActivityType =
  | 'book_uploaded'
  | 'session_completed'
  | 'quiz_completed'
  | 'note_generated'
  | 'revision_completed'
  | 'exam_added'
  | 'timetable_generated';

export interface ActivityLog {
  id: string;
  userId: string;
  activityType: ActivityType;
  title: string;
  subject: string;
  minutesSpent: number;
  createdAt?: unknown;
}
