import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

type LoginPortalTab = 'student' | 'admin';

export default function LoginPage() {
  const {
    user,
    role,
    mustChangePassword,
    signInWithCredentials,
    signInWithGoogle,
    authError,
    clearAuthError,
  } = useAuth();

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectParam = searchParams.get('redirect') || '';
  const initialPortal: LoginPortalTab =
    searchParams.get('mode') === 'admin' ||
    redirectParam.startsWith('/admin') ||
    redirectParam.startsWith('/super-admin')
      ? 'admin'
      : 'student';

  const [portal, setPortal] = useState<LoginPortalTab>(initialPortal);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [securityKey, setSecurityKey] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Password Reset Request Modal state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetConfirmation, setResetConfirmation] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    if (mustChangePassword) {
      navigate('/change-password', { replace: true });
      return;
    }
    if (role === 'super_admin') {
      const target =
        redirectParam.startsWith('/super-admin') || redirectParam.startsWith('/admin')
          ? redirectParam
          : '/super-admin/dashboard';
      navigate(target, { replace: true });
      return;
    }
    if (role === 'admin') {
      const target = redirectParam.startsWith('/admin') ? redirectParam : '/admin/dashboard';
      navigate(target, { replace: true });
      return;
    }
    const target = redirectParam.startsWith('/student') ? redirectParam : '/student/dashboard';
    navigate(target, { replace: true });
  }, [user, role, mustChangePassword, redirectParam, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      const res = await signInWithCredentials({
        identifier: identifier.trim(),
        password,
        securityKey: portal === 'admin' ? securityKey.trim() : undefined,
        portal,
      });
      setPassword('');
      setSecurityKey('');
      if (res.mustChangePassword) {
        navigate('/change-password', { replace: true });
      } else if (res.user.role === 'super_admin') {
        navigate('/super-admin/dashboard', { replace: true });
      } else if (res.user.role === 'admin') {
        navigate('/admin/dashboard', { replace: true });
      } else {
        navigate('/student/dashboard', { replace: true });
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setLocalError(null);
    clearAuthError();
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch {
      // authError populated in AuthContext
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetSubmitting(true);
    setResetConfirmation(null);
    try {
      const res = await fetch('/api/auth/request-password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: resetIdentifier.trim(),
          reason: resetReason.trim(),
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      setResetConfirmation(
        data.message ||
          'If an active account matches those details, your administrator has been notified.'
      );
      setResetReason('');
    } catch {
      setResetConfirmation('Unable to submit request right now. Please contact your administrator.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between p-6">
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to StudyGenius AI
        </Link>
        <span className="text-xs font-mono text-slate-500">Institutional Access Portal</span>
      </div>

      <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-xl p-8">
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
          <button
            type="button"
            onClick={() => {
              setPortal('student');
              setLocalError(null);
              clearAuthError();
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              portal === 'student'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Student Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              setPortal('admin');
              setLocalError(null);
              clearAuthError();
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              portal === 'admin'
                ? 'bg-white text-indigo-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Admin &amp; Super Admin
          </button>
        </div>

        <div className="flex items-center gap-2 text-indigo-700 mb-2">
          {portal === 'student' ? <UserCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          <p className="text-xs font-semibold uppercase tracking-wide">
            {portal === 'student' ? 'Student Sign-In' : 'Administrative Access'}
          </p>
        </div>

        <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
          {portal === 'student'
            ? 'Sign in to your study workspace'
            : 'Administrator Console Sign-In'}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          {portal === 'student'
            ? 'Enter the username and password issued by your administrator. You will be prompted to set a personal password on first sign-in.'
            : 'Authenticate with your administrator credentials and security key to manage students, textbooks, AI quotas, and governance.'}
        </p>

        {displayError && (
          <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {displayError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {portal === 'student' ? 'Username or Email' : 'Admin Email or Username'}
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={portal === 'student' ? 'ali.khan2026' : 'admin@institution.edu'}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700">Password</label>
              {portal === 'student' && (
                <button
                  type="button"
                  onClick={() => {
                    setResetModalOpen(true);
                    setResetConfirmation(null);
                    setResetIdentifier(identifier);
                  }}
                  className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {portal === 'admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Security Key <span className="text-slate-400 font-normal">(Super Admin vault key)</span>
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={securityKey}
                onChange={(e) => setSecurityKey(e.target.value)}
                placeholder="Enter security key if required"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? 'Signing in...' : portal === 'student' ? 'Sign In to Workspace' : 'Sign In to Admin Portal'}
          </button>
        </form>

        {portal === 'admin' && (
          <div className="mt-4 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handleGoogleAdminLogin}
              disabled={googleLoading}
              className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-indigo-700" />
              {googleLoading ? 'Verifying Google account...' : 'Super Admin Google Sign-In'}
            </button>
          </div>
        )}

        <div className="mt-6 pt-5 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <span>
            Public student registration is disabled. Student credentials and temporary passwords are
            issued exclusively by authorized institutional administrators.
          </span>
        </div>
      </div>

      {/* Password Recovery Modal */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Request Password Reset
              </h2>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Submit your username or registered email below. Your institution administrator will issue a
              new temporary password.
            </p>

            {resetConfirmation ? (
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{resetConfirmation}</span>
              </div>
            ) : (
              <form onSubmit={handleRequestReset} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username or Email
                  </label>
                  <input
                    type="text"
                    required
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    placeholder="ali.khan2026"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Note for Administrator (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={resetReason}
                    onChange={(e) => setResetReason(e.target.value)}
                    placeholder="Forgot temporary password or locked out"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetModalOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetSubmitting}
                    className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
                  >
                    {resetSubmitting ? 'Sending...' : 'Submit Request'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <div className="text-center text-xs text-slate-500">
        StudyGenius AI · Your Books. Your Schedule. Your Success.
      </div>
    </div>
  );
}
