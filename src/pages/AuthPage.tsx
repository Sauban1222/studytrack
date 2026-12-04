import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

type AuthTab = 'student' | 'admin';

export default function AuthPage() {
  const {
    user,
    profile,
    adminSessionToken,
    setAdminSessionToken,
    profileLoading,
    signInWithGoogle,
    authError,
  } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const redirectParam = searchParams.get('redirect');
  const safeRedirect = redirectParam && redirectParam.startsWith('/app') ? redirectParam : '/app';
  const wantsAdmin = safeRedirect.startsWith('/app/admin') || searchParams.get('mode') === 'admin';

  const [activeTab, setActiveTab] = useState<AuthTab>(wantsAdmin ? 'admin' : 'student');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminSecurityKey, setAdminSecurityKey] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [credentialsConfigured, setCredentialsConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    if (wantsAdmin) {
      setActiveTab('admin');
    }
  }, [wantsAdmin]);

  useEffect(() => {
    let cancelled = false;
    const loadVaultStatus = async () => {
      try {
        const headers: Record<string, string> = {};
        if (user) {
          headers.Authorization = `Bearer ${await user.getIdToken()}`;
        }
        if (adminSessionToken) {
          headers['X-Admin-Session'] = adminSessionToken;
        }
        const res = await fetch('/api/admin-auth/status', { headers });
        if (!res.ok) return;
        const data = (await res.json()) as {
          credentialsConfigured: boolean;
          authenticated: boolean;
        };
        if (cancelled) return;
        setCredentialsConfigured(data.credentialsConfigured);
        if (data.authenticated && adminSessionToken && activeTab === 'admin') {
          navigate('/app/admin', { replace: true });
        }
      } catch {
        // Non-fatal fallback
      }
    };
    void loadVaultStatus();
    return () => {
      cancelled = true;
    };
  }, [user, adminSessionToken, activeTab, navigate]);

  useEffect(() => {
    if (!user || profileLoading) return;
    if (activeTab === 'admin' || safeRedirect.startsWith('/app/admin')) {
      return;
    }

    if (profile?.onboardingCompleted) {
      navigate(safeRedirect, { replace: true });
    } else {
      navigate('/onboarding', { replace: true });
    }
  }, [user, profile, profileLoading, activeTab, safeRedirect, navigate]);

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

  const handleAdminSecretLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setAdminSubmitting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (user) {
        headers.Authorization = `Bearer ${await user.getIdToken()}`;
      }
      const res = await fetch('/api/admin-auth/login', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: adminEmail.trim(),
          password: adminPassword,
          securityKey: adminSecurityKey.trim(),
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        source?: 'env' | 'claimed';
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAdminError(data.error || 'Invalid admin email, password, or security key.');
        return;
      }

      setAdminSessionToken(data.token);
      setAdminPassword('');
      setAdminSecurityKey('');
      navigate('/app/admin', { replace: true });
    } catch {
      setAdminError('Unable to reach authentication server. Please try again.');
    } finally {
      setAdminSubmitting(false);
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
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
          <button
            type="button"
            onClick={() => {
              setActiveTab('student');
              setAdminError(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              activeTab === 'student'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Student Account
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              activeTab === 'admin'
                ? 'bg-white text-indigo-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Admin Dashboard
          </button>
        </div>

        {activeTab === 'student' ? (
          <>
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
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 text-indigo-700 mb-2">
              <Lock className="w-4 h-4" />
              <p className="text-xs font-semibold uppercase tracking-wide">
                Admin Access
              </p>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
              Admin Dashboard Sign-In
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              Enter your administrator email, password, and security key to continue.
            </p>

            {adminError && (
              <div className="mb-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {adminError}
              </div>
            )}

            {credentialsConfigured === false ? (
              <button
                type="button"
                onClick={() => navigate('/app/admin')}
                className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                Open Admin Portal
              </button>
            ) : (
              <form onSubmit={handleAdminSecretLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="Enter email"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Password
                  </label>
                  <div className="relative">
                    <input
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-3 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((s) => !s)}
                      aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Security Key
                  </label>
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={adminSecurityKey}
                    onChange={(e) => setAdminSecurityKey(e.target.value)}
                    placeholder="Enter security key"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={adminSubmitting}
                  className="w-full py-3 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {adminSubmitting ? 'Verifying...' : 'Open Admin Dashboard'}
                </button>
              </form>
            )}
          </>
        )}

        <div className="mt-6 pt-5 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <span>
            Verified session protection ensures only authorized accounts can view or manage books,
            schedules, and admin credentials.
          </span>
        </div>
      </div>

      <div className="text-center text-xs text-slate-500">
        StudyGenius AI · Your Books. Your Schedule. Your Success.
      </div>
    </div>
  );
}
