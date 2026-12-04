# StudyGenius AI

**Your Books. Your Schedule. Your Success.**

StudyGenius AI is a textbook-grounded personalized study planning and examination preparation platform powered by React, TypeScript, Tailwind CSS, Express, Firebase Authentication & Firestore, PDF.js, jsPDF, and the Google Gemini API.

## Core Modules

- **Public Landing Page**: Editorial overview, workflow preview tabs (Book Extraction, Smart Timetable, Quiz Generator), and interactive FAQ.
- **Authentication & Academic Onboarding**: Verified Google sign-in and profile setup (education level, subjects, daily study target, preferred language, learning preferences).
- **Student Dashboard**: Live KPI metrics, today's study schedule, next study session control, weekly study hours chart, subject progress, upcoming examinations, revision reminders, and AI recommendations.
- **My Digital Library**: Client-side PDF text extraction via `pdfjs-dist` with automatic multimodal OCR fallback for scanned pages, Gemini chapter/topic/formula extraction, search inside book passages, and inline chapter editing.
- **Availability Management**: Visual weekly editor supporting multiple study periods per day, school hours, sleep schedule, break length, max daily hours, and weekly holidays.
- **Examination Management**: Link exam dates and priorities directly to uploaded books and chapters.
- **AI Smart Timetable Generator & Rescheduling**: Generates validated, non-overlapping weekly study schedules strictly inside student availability windows, flags impossible workloads honestly, and proposes conflict-free rescheduling for missed sessions.
- **AI Test Preparation Center**: Produces textbook-grounded important topics, definitions, formula sheets, short/long/conceptual/numerical questions, quick revision guides, and mock tests.
- **AI Quiz Generator**: Timed or untimed MCQ, True/False, and Short Answer quizzes with score analytics, weak-topic detection, and adaptive revision scheduling.
- **AI Notes & PDF Export**: Generate, edit, search, print, and export structured academic PDFs via `jsPDF`.
- **Smart Spaced-Repetition Revision**: Adaptive 1, 3, 7, 14, 28, and 45-day review cadence calibrated by difficulty, quiz score, and confidence.
- **Textbook-Grounded Study Assistant**: Retrieves relevant textbook passages and separates verified citations from general knowledge supplements.
- **Learning Analytics**: Real-time charts for weekly activity, subject progress vs. quiz scores, study time distribution, and exam readiness.

## Environment Variables

See `.env.example` for server-side configuration:
- `GEMINI_API_KEY` — Google Gemini API key (server-only, never exposed to browser).
- `APP_URL` — Application base URL.

## Scripts

- `npm run dev` — Start Express + Vite development server on port 3000.
- `npm run build` — Build production frontend bundle (`dist/`).
- `npm run start` — Start production Express server serving `dist/` and `/api/ai/*`.
- `npm run lint` — TypeScript typecheck (`tsc --noEmit`).
