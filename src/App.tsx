import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { StudyDataProvider } from './hooks/useStudyData';
import WorkspaceLayout from './layouts/WorkspaceLayout';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import LandingPage from './pages/LandingPage';
import OnboardingPage from './pages/OnboardingPage';
import LibraryPage from './features/library/LibraryPage';
import AvailabilityPage from './features/availability/AvailabilityPage';
import ExaminationsPage from './features/examinations/ExaminationsPage';
import TimetablePage from './features/timetable/TimetablePage';
import TestPrepPage from './features/test-preparation/TestPrepPage';
import QuizzesPage from './features/quizzes/QuizzesPage';
import NotesPage from './features/notes/NotesPage';
import RevisionPage from './features/revision/RevisionPage';
import AssistantPage from './features/assistant/AssistantPage';
import AnalyticsPage from './features/analytics/AnalyticsPage';
import ExamPaperPage from './features/exam-paper/ExamPaperPage';
import AdminPage from './features/admin/AdminPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, profileLoading, profile, isAdmin, adminSessionToken } = useAuth();
  const location = useLocation();

  if (loading || profileLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    const target = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/auth?redirect=${target}`} replace />;
  }

  const isAdminRoute = location.pathname.startsWith('/app/admin');
  if (!profile?.onboardingCompleted && location.pathname !== '/onboarding' && !(isAdminRoute && (isAdmin || adminSessionToken))) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

function AuthOnlyRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <StudyDataProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/app/admin" element={<AdminPage />} />
              <Route
                path="/onboarding"
                element={
                  <AuthOnlyRoute>
                    <OnboardingPage />
                  </AuthOnlyRoute>
                }
              />
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <WorkspaceLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="library" element={<LibraryPage />} />
                <Route path="availability" element={<AvailabilityPage />} />
                <Route path="examinations" element={<ExaminationsPage />} />
                <Route path="timetable" element={<TimetablePage />} />
                <Route path="test-prep" element={<TestPrepPage />} />
                <Route path="exam-paper" element={<ExamPaperPage />} />
                <Route path="quizzes" element={<QuizzesPage />} />
                <Route path="notes" element={<NotesPage />} />
                <Route path="revision" element={<RevisionPage />} />
                <Route path="assistant" element={<AssistantPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </StudyDataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
