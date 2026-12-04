import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './useAuth';
import { DB_CHANGED_EVENT, getDbProvider } from '../services/dbClient';
import { markStudentNotificationRead } from '../services/rbacApi';
import {
  DEFAULT_PLATFORM_SETTINGS,
  fetchPlatformSettings,
  fetchStudentBundle,
  subscribeActivityLogs,
  subscribeAssistantMessages,
  subscribeAvailability,
  subscribeExamPapers,
  subscribeExaminations,
  subscribeNotes,
  subscribeQuizzes,
  subscribeRevisionTasks,
  subscribeStudySessions,
  subscribeTimetables,
  subscribeUserBooks,
} from '../services/studyDb';
import type {
  ActivityLog,
  AssistantMessage,
  AvailabilityProfile,
  Book,
  ExamPaper,
  Examination,
  Flashcard,
  Note,
  PlatformNotification,
  PlatformSettings,
  Quiz,
  RevisionTask,
  StudySession,
  Timetable,
} from '../types/study';

interface StudyDataContextValue {
  books: Book[];
  availability: AvailabilityProfile | null;
  examinations: Examination[];
  timetables: Timetable[];
  studySessions: StudySession[];
  quizzes: Quiz[];
  notes: Note[];
  examPapers: ExamPaper[];
  revisionTasks: RevisionTask[];
  flashcards: Flashcard[];
  notifications: PlatformNotification[];
  unreadNotificationsCount: number;
  markNotificationRead: (id: string) => Promise<void>;
  assistantMessages: AssistantMessage[];
  activityLogs: ActivityLog[];
  platformSettings: PlatformSettings;
  dataReady: boolean;
}

const StudyDataContext = createContext<StudyDataContextValue | null>(null);

export function StudyDataProvider({ children }: { children: React.ReactNode }) {
  const { user, mustChangePassword } = useAuth();
  const [books, setBooks] = useState<Book[]>([]);
  const [availability, setAvailability] = useState<AvailabilityProfile | null>(null);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [timetables, setTimetables] = useState<Timetable[]>([]);
  const [studySessions, setStudySessions] = useState<StudySession[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [examPapers, setExamPapers] = useState<ExamPaper[]>([]);
  const [revisionTasks, setRevisionTasks] = useState<RevisionTask[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [notifications, setNotifications] = useState<PlatformNotification[]>([]);
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [dataReady, setDataReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const loadSettings = async () => {
      const res = await fetchPlatformSettings();
      if (!cancelled) setPlatformSettings(res.settings);
    };
    void loadSettings();
    const onChange = () => {
      void loadSettings();
    };
    window.addEventListener(DB_CHANGED_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(DB_CHANGED_EVENT, onChange);
    };
  }, []);

  useEffect(() => {
    if (!user || mustChangePassword) {
      setBooks([]);
      setAvailability(null);
      setExaminations([]);
      setTimetables([]);
      setStudySessions([]);
      setQuizzes([]);
      setNotes([]);
      setExamPapers([]);
      setRevisionTasks([]);
      setFlashcards([]);
      setNotifications([]);
      setAssistantMessages([]);
      setActivityLogs([]);
      setDataReady(false);
      return;
    }

    let cancelled = false;
    let unsubs: Array<() => void> = [];
    let changeHandler: (() => void) | null = null;
    const uid = user.uid;

    const startSync = async () => {
      const provider = await getDbProvider();
      if (cancelled) return;

      if (provider === 'supabase') {
        const loadFromSupabase = async () => {
          try {
            const bundle = await fetchStudentBundle();
            if (cancelled) return;
            setBooks(bundle.books);
            setAvailability(bundle.availability);
            setExaminations(bundle.examinations);
            setTimetables(bundle.timetables);
            setStudySessions(bundle.studySessions);
            setQuizzes(bundle.quizzes);
            setNotes(bundle.notes);
            setExamPapers(bundle.examPapers);
            setRevisionTasks(bundle.revisionTasks);
            setFlashcards(bundle.flashcards || []);
            setNotifications(bundle.notifications || []);
            setAssistantMessages(bundle.assistantMessages);
            setActivityLogs(bundle.activityLogs);
            setDataReady(true);
          } catch {
            if (!cancelled) setDataReady(true);
          }
        };

        await loadFromSupabase();
        changeHandler = () => {
          void loadFromSupabase();
        };
        window.addEventListener(DB_CHANGED_EVENT, changeHandler);
        return;
      }

      unsubs = [
        subscribeUserBooks(uid, (rows) => {
          setBooks(rows);
          setDataReady(true);
        }),
        subscribeAvailability(uid, setAvailability),
        subscribeExaminations(uid, setExaminations),
        subscribeTimetables(uid, setTimetables),
        subscribeStudySessions(uid, setStudySessions),
        subscribeQuizzes(uid, setQuizzes),
        subscribeNotes(uid, setNotes),
        subscribeExamPapers(uid, setExamPapers),
        subscribeRevisionTasks(uid, setRevisionTasks),
        subscribeAssistantMessages(uid, setAssistantMessages),
        subscribeActivityLogs(uid, setActivityLogs),
      ];
    };

    void startSync();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
      if (changeHandler) window.removeEventListener(DB_CHANGED_EVENT, changeHandler);
    };
  }, [user, mustChangePassword]);

  const unreadNotificationsCount = useMemo(() => {
    if (!user) return 0;
    return notifications.filter((n) => !n.readBy.includes(user.uid)).length;
  }, [notifications, user]);

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!user) return;
      setNotifications((prev) =>
        prev.map((n) => (n.id === id && !n.readBy.includes(user.uid) ? { ...n, readBy: [...n.readBy, user.uid] } : n))
      );
      await markStudentNotificationRead(id).catch(() => {});
    },
    [user]
  );

  return (
    <StudyDataContext.Provider
      value={{
        books,
        availability,
        examinations,
        timetables,
        studySessions,
        quizzes,
        notes,
        examPapers,
        revisionTasks,
        flashcards,
        notifications,
        unreadNotificationsCount,
        markNotificationRead,
        assistantMessages,
        activityLogs,
        platformSettings,
        dataReady,
      }}
    >
      {children}
    </StudyDataContext.Provider>
  );
}

export function useStudyData(): StudyDataContextValue {
  const ctx = useContext(StudyDataContext);
  if (!ctx) {
    throw new Error('useStudyData must be used inside StudyDataProvider');
  }
  return ctx;
}
