import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarClock,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  LayoutDashboard,
  Lock,
  Menu,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { DB_CHANGED_EVENT, getDbProvider, type AdminBundle, type DbProvider } from '../../services/dbClient';
import {
  DEFAULT_PLATFORM_SETTINGS,
  fetchAdminBundle,
  fetchPlatformSettings,
  subscribeAllActivityLogsAdmin,
  subscribeAllBooksAdmin,
  subscribeAllExamPapersAdmin,
  subscribeAllQuizzesAdmin,
  subscribeAllUsersAdmin,
  subscribeManagedAccounts,
} from '../../services/studyDb';
import AdminOverviewTab from './components/AdminOverviewTab';
import AdminUsersTab from './components/AdminUsersTab';
import AdminLibraryTab from './components/AdminLibraryTab';
import AdminContentTab from './components/AdminContentTab';
import AdminSchedulesTab from './components/AdminSchedulesTab';
import AdminGovernanceTab from './components/AdminGovernanceTab';
import type {
  ActivityLog,
  AssistantMessage,
  Book,
  ExamPaper,
  Examination,
  ManagedAccount,
  Note,
  PlatformSettings,
  Quiz,
  RevisionTask,
  StudySession,
  Timetable,
  UserProfile,
} from '../../types/study';

type AdminTab = 'overview' | 'users' | 'library' | 'content' | 'schedules' | 'governance';

const TAB_CONFIG: Array<{
  id: AdminTab;
  label: string;
  section: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Executive Overview', section: 'Command Center', icon: LayoutDashboard },
  { id: 'users', label: 'Users & Login Roster', section: 'Directory', icon: Users },
  { id: 'library', label: 'Library & Textbooks', section: 'Curriculum', icon: BookOpen },
  { id: 'content', label: 'Assessments & Notes', section: 'Curriculum', icon: FileText },
  { id: 'schedules', label: 'Schedules & Revisions', section: 'Operations', icon: CalendarClock },
  { id: 'governance', label: 'Governance & Logs', section: 'Platform Control', icon: SlidersHorizontal },
];

export default function AdminPage() {
  const {
    user,
    isAdmin,
    authError,
    signInWithGoogle,
    switchGoogleAccount,
    adminSessionToken,
    setAdminSessionToken,
  } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Full platform datasets
  const [managedAccounts, setManagedAccounts] = useState<ManagedAccount[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allBooks, setAllBooks] = useState<Book[]>([]);
  const [allPapers, setAllPapers] = useState<ExamPaper[]>([]);
  const [allQuizzes, setAllQuizzes] = useState<Quiz[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [allExaminations, setAllExaminations] = useState<Examination[]>([]);
  const [allTimetables, setAllTimetables] = useState<Timetable[]>([]);
  const [allSessions, setAllSessions] = useState<StudySession[]>([]);
  const [allRevisionTasks, setAllRevisionTasks] = useState<RevisionTask[]>([]);
  const [allAssistantMessages, setAllAssistantMessages] = useState<AssistantMessage[]>([]);
  const [allLogs, setAllLogs] = useState<ActivityLog[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [settingsPersistedInDb, setSettingsPersistedInDb] = useState(true);
  const [fullBundle, setFullBundle] = useState<AdminBundle | null>(null);

  const [preselectedBook, setPreselectedBook] = useState<Book | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Admin Secret Vault Gate (token kept strictly in AuthContext React memory)
  const [dbProvider, setDbProvider] = useState<DbProvider | 'loading'>('loading');
  const [vaultStatus, setVaultStatus] = useState<'loading' | 'needs_setup' | 'locked' | 'unlocked'>('loading');
  const [vaultEmail, setVaultEmail] = useState('');
  const [vaultPassword, setVaultPassword] = useState('');
  const [vaultSecurityKey, setVaultSecurityKey] = useState('');
  const [vaultConfirmPassword, setVaultConfirmPassword] = useState('');
  const [showVaultPassword, setShowVaultPassword] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultSubmitting, setVaultSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const checkVaultStatus = async () => {
      if (!adminSessionToken) {
        setVaultStatus('loading');
      }
      setVaultError(null);
      try {
        const headers: Record<string, string> = {};
        if (user) {
          headers.Authorization = `Bearer ${await user.getIdToken()}`;
        }
        if (adminSessionToken) {
          headers['X-Admin-Session'] = adminSessionToken;
        }
        const res = await fetch('/api/admin-auth/status', { headers });
        if (!res.ok) {
          throw new Error('Unable to check admin login status.');
        }
        const data = (await res.json()) as {
          credentialsConfigured: boolean;
          authenticated: boolean;
        };
        if (cancelled) return;
        if (!data.credentialsConfigured) {
          setAdminSessionToken(null);
          setVaultStatus('needs_setup');
        } else if (data.authenticated && adminSessionToken) {
          setVaultStatus('unlocked');
        } else {
          if (adminSessionToken) {
            setAdminSessionToken(null);
          }
          setVaultStatus('locked');
        }
      } catch (err) {
        if (!cancelled) {
          setVaultError(err instanceof Error ? err.message : 'Unable to reach admin verification service.');
          setVaultStatus('locked');
        }
      }
    };
    void checkVaultStatus();
    return () => {
      cancelled = true;
    };
  }, [user, adminSessionToken, setAdminSessionToken]);

  useEffect(() => {
    let cancelled = false;
    void getDbProvider().then((provider) => {
      if (!cancelled) setDbProvider(provider);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadSupabaseBundle = useCallback(async () => {
    if (!adminSessionToken) return;
    setRefreshing(true);
    try {
      const bundle = await fetchAdminBundle(adminSessionToken);
      setFullBundle(bundle);
      setManagedAccounts(bundle.managedAccounts);
      setAllUsers(bundle.users);
      setAllBooks(bundle.books);
      setAllPapers(bundle.examPapers);
      setAllQuizzes(bundle.quizzes);
      setAllNotes(bundle.notes);
      setAllExaminations(bundle.examinations);
      setAllTimetables(bundle.timetables);
      setAllSessions(bundle.studySessions);
      setAllRevisionTasks(bundle.revisionTasks);
      setAllAssistantMessages(bundle.assistantMessages);
      setAllLogs(bundle.activityLogs);
      setPlatformSettings(bundle.platformSettings || DEFAULT_PLATFORM_SETTINGS);
      setSettingsPersistedInDb(bundle.settingsPersistedInDb ?? true);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to load database records.');
    } finally {
      setRefreshing(false);
    }
  }, [adminSessionToken]);

  useEffect(() => {
    if (vaultStatus !== 'unlocked' || !adminSessionToken || dbProvider === 'loading') return;

    if (dbProvider === 'supabase') {
      void loadSupabaseBundle();
      const onDbChanged = () => {
        void loadSupabaseBundle();
      };
      window.addEventListener(DB_CHANGED_EVENT, onDbChanged);
      return () => {
        window.removeEventListener(DB_CHANGED_EVENT, onDbChanged);
      };
    }

    // Firestore fallback mode
    void fetchPlatformSettings().then((res) => {
      setPlatformSettings(res.settings);
      setSettingsPersistedInDb(res.persistedInDb);
    });

    if (!user || !isAdmin) return;
    const unsubs = [
      subscribeManagedAccounts(setManagedAccounts),
      subscribeAllUsersAdmin(setAllUsers),
      subscribeAllBooksAdmin(setAllBooks),
      subscribeAllExamPapersAdmin(setAllPapers),
      subscribeAllQuizzesAdmin(setAllQuizzes),
      subscribeAllActivityLogsAdmin(setAllLogs),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user, isAdmin, vaultStatus, adminSessionToken, dbProvider, loadSupabaseBundle]);

  const handleClaimVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) {
      setVaultError('Connect your authorized administrator Google account first to initialize credentials.');
      return;
    }
    setVaultError(null);
    if (vaultPassword.length < 8) {
      setVaultError('Secret password must be at least 8 characters.');
      return;
    }
    if (vaultPassword !== vaultConfirmPassword) {
      setVaultError('Passwords do not match.');
      return;
    }
    if (vaultSecurityKey.trim().length < 6) {
      setVaultError('Security key must be at least 6 characters.');
      return;
    }

    setVaultSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin-auth/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          email: vaultEmail.trim(),
          password: vaultPassword,
          securityKey: vaultSecurityKey.trim(),
        }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        if (res.status === 409) {
          setVaultStatus('locked');
        }
        setVaultError(data.error || 'Failed to save secret credentials.');
        return;
      }
      setAdminSessionToken(data.token);
      setVaultStatus('unlocked');
      setVaultPassword('');
      setVaultConfirmPassword('');
      setVaultSecurityKey('');
      setToast('Admin credentials verified and control center unlocked.');
    } catch {
      setVaultError('Network error while saving admin credentials.');
    } finally {
      setVaultSubmitting(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    if (vaultSecurityKey.trim().length < 6) {
      setVaultError('Security key must be at least 6 characters.');
      return;
    }
    setVaultSubmitting(true);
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
          email: vaultEmail.trim(),
          password: vaultPassword,
          securityKey: vaultSecurityKey.trim(),
        }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setVaultError(data.error || 'Invalid admin email, password, or security key.');
        return;
      }
      setAdminSessionToken(data.token);
      setVaultStatus('unlocked');
      setVaultPassword('');
      setVaultSecurityKey('');
    } catch {
      setVaultError('Network error while verifying admin credentials.');
    } finally {
      setVaultSubmitting(false);
    }
  };

  const handleLockVault = () => {
    setAdminSessionToken(null);
    setFullBundle(null);
    setManagedAccounts([]);
    setAllUsers([]);
    setAllBooks([]);
    setAllPapers([]);
    setAllQuizzes([]);
    setAllNotes([]);
    setAllExaminations([]);
    setAllTimetables([]);
    setAllSessions([]);
    setAllRevisionTasks([]);
    setAllAssistantMessages([]);
    setAllLogs([]);
    setPreselectedBook(null);
    setVaultEmail('');
    setVaultPassword('');
    setVaultSecurityKey('');
    setVaultError(null);
    setVaultStatus('locked');
  };

  const tabCounts: Record<AdminTab, number | null> = {
    overview: null,
    users: allUsers.length + managedAccounts.length,
    library: allBooks.length,
    content: allPapers.length + allQuizzes.length + allNotes.length,
    schedules: allExaminations.length + allSessions.length + allRevisionTasks.length,
    governance: allLogs.length,
  };

  const currentTabMeta = TAB_CONFIG.find((t) => t.id === tab) || TAB_CONFIG[0];

  // Gate Header + Centered Card for Locked / Needs Setup / Loading states
  if (vaultStatus !== 'unlocked') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm">
            <Link to="/" className="font-display text-base font-bold tracking-tight text-slate-900">
              StudyGenius AI
            </Link>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="font-semibold text-indigo-800">Admin Control Center</span>
          </div>
          <div className="flex items-center gap-2.5">
            {user && (
              <Link
                to="/app"
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Student Workspace
              </Link>
            )}
            <Link
              to="/"
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Home
            </Link>
          </div>
        </header>

        <main className="flex-1 px-6 py-10">
          {vaultStatus === 'loading' && (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-md mx-auto mt-8">
              <Lock className="w-8 h-8 text-indigo-700 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">Verifying admin session...</p>
            </div>
          )}

          {vaultStatus === 'needs_setup' && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto mt-6">
              <div className="flex items-center gap-2 text-indigo-700 mb-2">
                <KeyRound className="w-4 h-4" />
                <span className="text-xs font-semibold uppercase tracking-wide">
                  First-Run Admin Setup
                </span>
              </div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                Set Admin Email, Password &amp; Security Key
              </h1>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Configure the email, password, and security key required to unlock the Admin Control Center.
              </p>

              {vaultError && (
                <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {vaultError}
                </div>
              )}

              {!isAdmin ? (
                <div className="mt-5 space-y-3">
                  <p className="text-xs text-slate-600">
                    Connect your authorized administrator Google account to initialize admin credentials.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="w-full py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
                  >
                    Connect Administrator Account
                  </button>
                </div>
              ) : (
                <form onSubmit={handleClaimVault} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Admin Email
                    </label>
                    <input
                      type="email"
                      required
                      value={vaultEmail}
                      onChange={(e) => setVaultEmail(e.target.value)}
                      placeholder="Enter email"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Admin Password (min 8 chars)
                    </label>
                    <div className="relative">
                      <input
                        type={showVaultPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={vaultPassword}
                        onChange={(e) => setVaultPassword(e.target.value)}
                        placeholder="Choose admin password"
                        className="w-full pl-3 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowVaultPassword((s) => !s)}
                        aria-label={showVaultPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showVaultPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Confirm Admin Password
                    </label>
                    <input
                      type={showVaultPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={vaultConfirmPassword}
                      onChange={(e) => setVaultConfirmPassword(e.target.value)}
                      placeholder="Re-enter admin password"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Security Key (min 6 chars)
                    </label>
                    <input
                      type={showVaultPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={vaultSecurityKey}
                      onChange={(e) => setVaultSecurityKey(e.target.value)}
                      placeholder="Enter security key"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={vaultSubmitting}
                    className="w-full py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
                  >
                    {vaultSubmitting ? 'Saving...' : 'Save Credentials & Open Dashboard'}
                  </button>
                </form>
              )}
            </div>
          )}

          {vaultStatus === 'locked' && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto mt-6">
              <div className="flex items-center gap-2 text-indigo-700 mb-2">
                <Lock className="w-4 h-4" />
                <span className="text-xs font-semibold uppercase tracking-wide">Admin Access</span>
              </div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                Admin Dashboard Login
              </h1>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Enter your administrator email, password, and security key to continue.
              </p>

              {vaultError && (
                <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {vaultError}
                </div>
              )}

              <form onSubmit={handleUnlockVault} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    value={vaultEmail}
                    onChange={(e) => setVaultEmail(e.target.value)}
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
                      type={showVaultPassword ? 'text' : 'password'}
                      required
                      value={vaultPassword}
                      onChange={(e) => setVaultPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-3 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowVaultPassword((s) => !s)}
                      aria-label={showVaultPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showVaultPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Security Key
                  </label>
                  <input
                    type={showVaultPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={vaultSecurityKey}
                    onChange={(e) => setVaultSecurityKey(e.target.value)}
                    placeholder="Enter security key"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={vaultSubmitting}
                    className="flex-1 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
                  >
                    {vaultSubmitting ? 'Verifying...' : 'Open Admin Dashboard'}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(user ? '/app' : '/')}
                    className="px-4 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>
    );
  }

  const renderSidebarLinks = (closeMobile?: boolean) => (
    <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
      <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        Control Modules
      </p>
      {TAB_CONFIG.map((item) => {
        const Icon = item.icon;
        const active = tab === item.id;
        const count = tabCounts[item.id];
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              if (closeMobile) setMobileNavOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              active
                ? 'bg-indigo-50 text-indigo-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {count !== null && (
              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0">
        <div className="px-5 py-4 border-b border-slate-200">
          <Link
            to="/"
            className="font-display text-base font-bold tracking-tight text-slate-900 block"
          >
            StudyGenius AI
          </Link>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 mt-0.5">
            Admin Control Center
          </p>
        </div>

        {renderSidebarLinks(false)}

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-[11px] text-slate-500">
            <p className="font-medium text-slate-700">
              Storage: {dbProvider === 'supabase' ? 'Supabase PostgreSQL' : 'Cloud Firestore'}
            </p>
            <p className="mt-0.5 font-mono tabular-nums">
              {allUsers.length} users · {allBooks.length} books
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/app"
              className="text-center px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Student App
            </Link>
            <Link
              to="/"
              className="text-center px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Public Home
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="font-display text-base font-bold text-slate-900">StudyGenius AI</p>
                <p className="text-[11px] font-semibold text-indigo-700">Admin Control</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close admin navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks(true)}
            <div className="p-4 border-t border-slate-200 flex items-center gap-2">
              <Link
                to="/app"
                className="flex-1 text-center px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                Student App
              </Link>
              <button
                type="button"
                onClick={handleLockVault}
                className="px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg cursor-pointer"
              >
                Lock
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Executive Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
              aria-label="Open admin navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span>StudyGenius AI</span>
              <span aria-hidden="true">/</span>
              <span>Admin</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentTabMeta.label}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-56 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter across all modules..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {dbProvider === 'supabase' && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void loadSupabaseBundle()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}

            <button
              type="button"
              onClick={handleLockVault}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-indigo-700" />
              Lock Vault
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {dbProvider === 'firestore' && (!user || !isAdmin) && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Administrator account sync required</p>
                  <p className="text-amber-800 mt-0.5">
                    {user
                      ? `Signed in as ${user.email}. Switch to your authorized administrator Google account to sync student records.`
                      : 'Connect your authorized administrator Google account to sync student records.'}
                  </p>
                  {authError && <p className="text-rose-700 font-medium mt-1">{authError}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void (user ? switchGoogleAccount() : signInWithGoogle())}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 shrink-0 cursor-pointer"
              >
                {user ? 'Switch Admin Google Account' : 'Connect Admin Account'}
              </button>
            </div>
          )}

          {toast && (
            <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center justify-between gap-4">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-emerald-700 hover:underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {tab === 'overview' && (
            <AdminOverviewTab
              users={allUsers}
              managedAccounts={managedAccounts}
              books={allBooks}
              examPapers={allPapers}
              quizzes={allQuizzes}
              notes={allNotes}
              examinations={allExaminations}
              studySessions={allSessions}
              revisionTasks={allRevisionTasks}
              activityLogs={allLogs}
              platformSettings={platformSettings}
              onNavigateTab={setTab}
              onSelectBook={(book) => setPreselectedBook(book)}
            />
          )}

          {tab === 'users' && (
            <AdminUsersTab
              users={allUsers}
              managedAccounts={managedAccounts}
              books={allBooks}
              examPapers={allPapers}
              quizzes={allQuizzes}
              notes={allNotes}
              examinations={allExaminations}
              studySessions={allSessions}
              activityLogs={allLogs}
              searchTerm={searchTerm}
              adminActorUid={user?.uid || 'admin-vault'}
              adminSessionToken={adminSessionToken}
              canWriteFirestore={dbProvider === 'supabase' || Boolean(user && isAdmin)}
              onToast={setToast}
            />
          )}

          {tab === 'library' && (
            <AdminLibraryTab
              books={allBooks}
              users={allUsers}
              searchTerm={searchTerm}
              initialBook={preselectedBook}
              adminSessionToken={adminSessionToken}
              onToast={setToast}
            />
          )}

          {tab === 'content' && (
            <AdminContentTab
              papers={allPapers}
              quizzes={allQuizzes}
              notes={allNotes}
              users={allUsers}
              searchTerm={searchTerm}
              adminSessionToken={adminSessionToken}
              onToast={setToast}
            />
          )}

          {tab === 'schedules' && (
            <AdminSchedulesTab
              examinations={allExaminations}
              timetables={allTimetables}
              studySessions={allSessions}
              revisionTasks={allRevisionTasks}
              assistantMessages={allAssistantMessages}
              users={allUsers}
              searchTerm={searchTerm}
              adminSessionToken={adminSessionToken}
              onToast={setToast}
            />
          )}

          {tab === 'governance' && (
            <AdminGovernanceTab
              platformSettings={platformSettings}
              settingsPersistedInDb={settingsPersistedInDb}
              activityLogs={allLogs}
              users={allUsers}
              fullBundleForExport={fullBundle}
              searchTerm={searchTerm}
              adminSessionToken={adminSessionToken}
              onSettingsSaved={(updated, persisted) => {
                setPlatformSettings(updated);
                setSettingsPersistedInDb(persisted);
              }}
              onToast={setToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
