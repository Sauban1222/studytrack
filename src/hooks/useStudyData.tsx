import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import {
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
  Note,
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
  assistantMessages: AssistantMessage[];
  activityLogs: ActivityLog[];
  dataReady: boolean;
}

const StudyDataContext = createContext<StudyDataContextValue | null>(null);

export function StudyDataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [books, setBooks] = useState<Book[]>([]);
  const [availability, setAvailability] = useState<AvailabilityProfile | null>(null);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [timetables, setTimetables] = useState<Timetable[]>([]);
  const [studySessions, setStudySessions] = useState<StudySession[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [examPapers, setExamPapers] = useState<ExamPaper[]>([]);
  const [revisionTasks, setRevisionTasks] = useState<RevisionTask[]>([]);
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [dataReady, setDataReady] = useState(false);

  useEffect(() => {
    if (!user) {
      setBooks([]);
      setAvailability(null);
      setExaminations([]);
      setTimetables([]);
      setStudySessions([]);
      setQuizzes([]);
      setNotes([]);
      setExamPapers([]);
      setRevisionTasks([]);
      setAssistantMessages([]);
      setActivityLogs([]);
      setDataReady(false);
      return;
    }

    const uid = user.uid;
    const unsubs = [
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

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user]);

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
        assistantMessages,
        activityLogs,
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
