import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export default function AuthPage() {
  const { user, profile, profileLoading, signInWithGoogle, authError } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    if (!user || profileLoading) return;
    const redirectParam = searchParams.get('redirect');
    const safeRedirect = redirectParam && redirectParam.startsWith('/app') ? redirectParam : '/app';
    if (profile?.onboardingCompleted) {
      navigate(safeRedirect, { replace: true });
    } else {
      navigate('/onboarding', { replace: true });
    }
  }, [user, profile, profileLoading, navigate, searchParams]);

  const handleGoogleLogin = async () => {
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch {
      // authError state is populated inside AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between p-6">
      <div className="max-w-6xl w-full mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to StudyGenius AI
        </Link>
      </div>

      <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-xl p-8">
        <p className="text-xs font-medium text-indigo-700 mb-2">Student Account</p>
        <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
          Sign in to your study workspace
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Continue with your verified Google account to persist your uploaded textbooks, weekly
          availability, timetables, quizzes, and revision progress.
        </p>

        {authError && (
          <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {authError}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={submitting}
          className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
          {submitting ? 'Signing in...' : 'Continue with Google'}
        </button>

        <div className="mt-6 pt-5 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <span>
            Verified session protection ensures only your account can view or modify your books,
            schedules, and quiz history.
          </span>
        </div>
      </div>

      <div className="text-center text-xs text-slate-500">
        StudyGenius AI · Your Books. Your Schedule. Your Success.
      </div>
    </div>
  );
}
