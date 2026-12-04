import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { exportExamPaperToMarkdown, exportExamPaperToPdf } from '../../services/pdfExport';
import {
  createManagedAccount,
  deleteBookAndSubcollections,
  deleteExamPaper,
  deleteManagedAccount,
  fetchBookChapters,
  subscribeAllActivityLogsAdmin,
  subscribeAllBooksAdmin,
  subscribeAllExamPapersAdmin,
  subscribeAllQuizzesAdmin,
  subscribeAllUsersAdmin,
  subscribeManagedAccounts,
  updateManagedAccount,
  updateUserAccountAdmin,
} from '../../services/studyDb';
import type {
  ActivityLog,
  Book,
  BookChapter,
  ExamPaper,
  ManagedAccount,
  Quiz,
  UserProfile,
} from '../../types/study';

type AdminTab = 'overview' | 'people' | 'books' | 'papers';

function formatTimestamp(ts: unknown): string {
  const sec = (ts as { seconds?: number } | undefined)?.seconds;
  if (!sec) return '—';
  return new Date(sec * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function generateAccessKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'SG-';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function AdminPage() {
  const { user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [managedAccounts, setManagedAccounts] = useState<ManagedAccount[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allBooks, setAllBooks] = useState<Book[]>([]);
  const [allPapers, setAllPapers] = useState<ExamPaper[]>([]);
  const [allQuizzes, setAllQuizzes] = useState<Quiz[]>([]);
  const [allLogs, setAllLogs] = useState<ActivityLog[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add / Edit Person form
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [accessKey, setAccessKey] = useState(() => generateAccessKey());
  const [role, setRole] = useState<'student' | 'instructor' | 'admin'>('student');
  const [educationLevel, setEducationLevel] = useState('Undergraduate');
  const [gradeOrClass, setGradeOrClass] = useState('');
  const [subjectsText, setSubjectsText] = useState('');
  const [status, setStatus] = useState<'active' | 'pending' | 'suspended'>('active');
  const [notes, setNotes] = useState('');
  const [savingPerson, setSavingPerson] = useState(false);

  // Admin Secret Vault Gate (token kept strictly in React memory)
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);
  const [vaultStatus, setVaultStatus] = useState<'loading' | 'needs_setup' | 'locked' | 'unlocked'>('loading');
  const [vaultSource, setVaultSource] = useState<'env' | 'claimed' | 'unconfigured'>('unconfigured');
  const [vaultEmail, setVaultEmail] = useState('');
  const [vaultPassword, setVaultPassword] = useState('');
  const [vaultConfirmPassword, setVaultConfirmPassword] = useState('');
  const [showVaultPassword, setShowVaultPassword] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultSubmitting, setVaultSubmitting] = useState(false);

  // Book chapter inspector
  const [inspectedBook, setInspectedBook] = useState<Book | null>(null);
  const [inspectedChapters, setInspectedChapters] = useState<BookChapter[]>([]);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [confirmDeleteBookId, setConfirmDeleteBookId] = useState<string | null>(null);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [confirmDeletePaperId, setConfirmDeletePaperId] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !isAdmin) return;
    let cancelled = false;
    const checkVaultStatus = async () => {
      setVaultStatus('loading');
      setVaultError(null);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/admin-auth/status', {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        if (!res.ok) {
          throw new Error('Unable to check admin login status.');
        }
        const data = (await res.json()) as {
          configured: boolean;
          source: 'env' | 'claimed' | 'unconfigured';
          authenticated: boolean;
        };
        if (cancelled) return;
        setVaultSource(data.source);
        if (!data.configured) {
          setAdminSessionToken(null);
          setVaultEmail((prev) => prev || user.email || 'webdeveloper937@gmail.com');
          setVaultStatus('needs_setup');
        } else {
          setVaultStatus((prev) => (prev === 'unlocked' ? 'unlocked' : 'locked'));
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
  }, [user, isAdmin]);

  useEffect(() => {
    if (!user || !isAdmin || vaultStatus !== 'unlocked' || !adminSessionToken) return;
    const unsubs = [
      subscribeManagedAccounts(setManagedAccounts),
      subscribeAllUsersAdmin(setAllUsers),
      subscribeAllBooksAdmin(setAllBooks),
      subscribeAllExamPapersAdmin(setAllPapers),
      subscribeAllQuizzesAdmin(setAllQuizzes),
      subscribeAllActivityLogsAdmin(setAllLogs),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user, isAdmin, vaultStatus, adminSessionToken]);

  const userById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    allUsers.forEach((u) => map.set(u.uid, u));
    return map;
  }, [allUsers]);

  const subjectChartData = useMemo(() => {
    const map = new Map<string, { subject: string; books: number; papers: number; quizzes: number }>();
    const touch = (subj: string) => {
      const key = subj.trim() || 'General';
      if (!map.has(key)) map.set(key, { subject: key, books: 0, papers: 0, quizzes: 0 });
      return map.get(key)!;
    };
    allBooks.forEach((b) => {
      touch(b.subject).books += 1;
    });
    allPapers.forEach((p) => {
      touch(p.subject).papers += 1;
    });
    allQuizzes.forEach((q) => {
      touch(q.subject).quizzes += 1;
    });
    return Array.from(map.values()).slice(0, 8);
  }, [allBooks, allPapers, allQuizzes]);

  const filteredBooks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return allBooks;
    return allBooks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.subject.toLowerCase().includes(q) ||
        (b.uploaderName || '').toLowerCase().includes(q) ||
        (b.uploaderEmail || '').toLowerCase().includes(q)
    );
  }, [allBooks, searchTerm]);

  const filteredAccounts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return managedAccounts;
    return managedAccounts.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.studentCode.toLowerCase().includes(q)
    );
  }, [managedAccounts, searchTerm]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return allUsers;
    return allUsers.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.educationLevel.toLowerCase().includes(q)
    );
  }, [allUsers, searchTerm]);

  const filteredPapers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return allPapers;
    return allPapers.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q)
    );
  }, [allPapers, searchTerm]);

  const resetPersonForm = () => {
    setEditingAccountId(null);
    setFullName('');
    setEmail('');
    setStudentCode('');
    setAccessKey(generateAccessKey());
    setRole('student');
    setEducationLevel('Undergraduate');
    setGradeOrClass('');
    setSubjectsText('');
    setStatus('active');
    setNotes('');
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !fullName.trim() || !email.trim()) return;
    setSavingPerson(true);
    setToast(null);
    try {
      const payload = {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        studentCode: studentCode.trim() || `STU-${Math.floor(1000 + Math.random() * 9000)}`,
        accessKey: accessKey.trim() || generateAccessKey(),
        role,
        educationLevel: educationLevel.trim(),
        gradeOrClass: gradeOrClass.trim(),
        subjects: subjectsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        status,
        notes: notes.trim(),
        lastSeenAt: new Date().toISOString().slice(0, 10),
      };

      if (editingAccountId) {
        await updateManagedAccount(editingAccountId, payload);
        setToast(`Updated login registry for ${payload.fullName}.`);
      } else {
        await createManagedAccount(user.uid, payload);
        setToast(`Added ${payload.fullName} (${payload.email}) to login directory.`);
      }
      resetPersonForm();
    } finally {
      setSavingPerson(false);
    }
  };

  const handleEditAccount = (acc: ManagedAccount) => {
    setEditingAccountId(acc.id);
    setFullName(acc.fullName);
    setEmail(acc.email);
    setStudentCode(acc.studentCode);
    setAccessKey(acc.accessKey);
    setRole(acc.role);
    setEducationLevel(acc.educationLevel);
    setGradeOrClass(acc.gradeOrClass);
    setSubjectsText(acc.subjects.join(', '));
    setStatus(acc.status);
    setNotes(acc.notes);
    setTab('people');
  };

  const handleCopyCredentials = async (acc: ManagedAccount) => {
    const text = `StudyGenius AI Account\nName: ${acc.fullName}\nEmail: ${acc.email}\nStudent ID: ${acc.studentCode}\nAccess Key: ${acc.accessKey}\nRole: ${acc.role}`;
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(acc.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleInspectBook = async (book: Book) => {
    setInspectedBook(book);
    setLoadingChapters(true);
    try {
      const chs = await fetchBookChapters(book.userId, book.id);
      setInspectedChapters(chs);
    } finally {
      setLoadingChapters(false);
    }
  };

  const handleDeleteBook = async (book: Book) => {
    await deleteBookAndSubcollections(book.userId, book.id);
    setConfirmDeleteBookId(null);
    if (inspectedBook?.id === book.id) {
      setInspectedBook(null);
      setInspectedChapters([]);
    }
    setToast(`Removed textbook "${book.title}".`);
  };

  const handleClaimVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setVaultError(null);
    if (vaultPassword.length < 8) {
      setVaultError('Secret password must be at least 8 characters.');
      return;
    }
    if (vaultPassword !== vaultConfirmPassword) {
      setVaultError('Passwords do not match.');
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
        }),
      });
      const data = (await res.json()) as { token?: string; source?: 'env' | 'claimed'; error?: string };
      if (!res.ok || !data.token) {
        if (res.status === 409) {
          setVaultStatus('locked');
        }
        setVaultError(data.error || 'Failed to save secret credentials.');
        return;
      }
      setAdminSessionToken(data.token);
      setVaultSource(data.source || 'claimed');
      setVaultStatus('unlocked');
      setVaultPassword('');
      setVaultConfirmPassword('');
      setToast('Secret admin email and password saved for this session.');
    } catch {
      setVaultError('Network error while saving secret admin credentials.');
    } finally {
      setVaultSubmitting(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setVaultError(null);
    setVaultSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin-auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          email: vaultEmail.trim(),
          password: vaultPassword,
        }),
      });
      const data = (await res.json()) as { token?: string; source?: 'env' | 'claimed'; error?: string };
      if (!res.ok || !data.token) {
        setVaultError(data.error || 'Invalid secret admin email or password.');
        return;
      }
      setAdminSessionToken(data.token);
      setVaultSource(data.source || 'claimed');
      setVaultStatus('unlocked');
      setVaultPassword('');
    } catch {
      setVaultError('Network error while verifying secret admin credentials.');
    } finally {
      setVaultSubmitting(false);
    }
  };

  const handleLockVault = () => {
    setAdminSessionToken(null);
    setManagedAccounts([]);
    setAllUsers([]);
    setAllBooks([]);
    setAllPapers([]);
    setAllQuizzes([]);
    setAllLogs([]);
    setInspectedBook(null);
    setInspectedChapters([]);
    setVaultEmail('');
    setVaultPassword('');
    setVaultError(null);
    setVaultStatus('locked');
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <ShieldAlert className="w-9 h-9 text-rose-600 mx-auto mb-3" />
        <h1 className="font-display text-xl font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600 mt-2">
          You are currently signed in as{' '}
          <span className="font-mono font-semibold text-slate-900">
            {user?.email || 'Guest'}
          </span>
          . Admin access is restricted to{' '}
          <span className="font-mono font-semibold text-indigo-700">
            webdeveloper937@gmail.com
          </span>
          .
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/auth?redirect=/app/admin');
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 cursor-pointer"
          >
            Switch Google Account
          </button>
          <button
            type="button"
            onClick={() => navigate('/app')}
            className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (vaultStatus === 'loading') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-md mx-auto mt-10">
        <Lock className="w-8 h-8 text-indigo-700 mx-auto mb-3 animate-pulse" />
        <p className="text-sm font-medium text-slate-700">Checking admin security status...</p>
      </div>
    );
  }

  if (vaultStatus === 'needs_setup') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto mt-8">
        <div className="flex items-center gap-2.5 text-indigo-700 mb-2">
          <KeyRound className="w-5 h-5" />
          <span className="text-xs font-semibold uppercase tracking-wide">First-Run Admin Setup</span>
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900">
          Set Secret Admin Email &amp; Password
        </h1>
        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
          Create the secret email and password required to unlock the Admin Dashboard. For permanent
          persistence across server restarts, also configure{' '}
          <span className="font-mono text-slate-800">ADMIN_SECRET_EMAIL</span> and{' '}
          <span className="font-mono text-slate-800">ADMIN_SECRET_PASSWORD</span> in Settings &rarr; Secrets.
        </p>

        {vaultError && (
          <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {vaultError}
          </div>
        )}

        <form onSubmit={handleClaimVault} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Secret Admin Email
            </label>
            <input
              type="email"
              required
              value={vaultEmail}
              onChange={(e) => setVaultEmail(e.target.value)}
              placeholder="webdeveloper937@gmail.com"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Secret Admin Password (min 8 chars)
            </label>
            <div className="relative">
              <input
                type={showVaultPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={vaultPassword}
                onChange={(e) => setVaultPassword(e.target.value)}
                placeholder="Choose a strong secret password"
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
              Confirm Secret Password
            </label>
            <input
              type={showVaultPassword ? 'text' : 'password'}
              required
              minLength={8}
              value={vaultConfirmPassword}
              onChange={(e) => setVaultConfirmPassword(e.target.value)}
              placeholder="Re-enter secret password"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={vaultSubmitting}
            className="w-full py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
          >
            {vaultSubmitting ? 'Saving...' : 'Save Secret Credentials & Unlock'}
          </button>
        </form>
      </div>
    );
  }

  if (vaultStatus !== 'unlocked') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md mx-auto mt-8">
        <div className="flex items-center gap-2.5 text-indigo-700 mb-2">
          <Lock className="w-5 h-5" />
          <span className="text-xs font-semibold uppercase tracking-wide">
            {vaultSource === 'env' ? 'Environment Secret Protection' : 'Admin Vault Locked'}
          </span>
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900">
          Admin Secret Sign-In
        </h1>
        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
          Enter your secret admin email and password to unlock student records, login credentials,
          uploaded books, and generated papers.
        </p>

        {vaultError && (
          <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {vaultError}
          </div>
        )}

        <form onSubmit={handleUnlockVault} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Secret Admin Email
            </label>
            <input
              type="email"
              required
              value={vaultEmail}
              onChange={(e) => setVaultEmail(e.target.value)}
              placeholder="Enter secret admin email"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Secret Admin Password
            </label>
            <div className="relative">
              <input
                type={showVaultPassword ? 'text' : 'password'}
                required
                value={vaultPassword}
                onChange={(e) => setVaultPassword(e.target.value)}
                placeholder="Enter secret admin password"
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

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={vaultSubmitting}
              className="flex-1 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
            >
              {vaultSubmitting ? 'Verifying...' : 'Unlock Admin Dashboard'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/app')}
              className="px-4 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Back
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-700 mb-1">Platform Administration</p>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Admin Control Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage person & login credentials, monitor all student-uploaded books, and review generated exam papers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5 bg-white border border-slate-200 p-1 rounded-xl">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'people', label: `Persons & Logins (${managedAccounts.length + allUsers.length})` },
                { id: 'books', label: `All Books (${allBooks.length})` },
                { id: 'papers', label: `Papers & Quizzes (${allPapers.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-indigo-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleLockVault}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Vault
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {toast}
        </div>
      )}

      {/* Search Bar for directory tabs */}
      {tab !== 'overview' && (
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by name, email, subject, or uploader..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          />
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>Signed-In Students</span>
                <Users className="w-4 h-4 text-indigo-700" />
              </div>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {allUsers.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {allUsers.reduce((s, u) => s + (u.loginCount ?? 1), 0)} total logins recorded
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>Login Roster Entries</span>
                <KeyRound className="w-4 h-4 text-indigo-700" />
              </div>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {managedAccounts.length}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {managedAccounts.filter((a) => a.status === 'active').length} active credentials
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>Uploaded Textbooks</span>
                <BookOpen className="w-4 h-4 text-indigo-700" />
              </div>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {allBooks.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {allBooks.reduce((s, b) => s + b.chapterCount, 0)} chapters indexed
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>Papers & Quizzes</span>
                <FileText className="w-4 h-4 text-indigo-700" />
              </div>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                {allPapers.length + allQuizzes.length}
              </p>
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {allPapers.length} papers · {allQuizzes.length} quizzes
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                Platform Content by Subject
              </h2>
              <p className="text-xs text-slate-500 mb-5">
                Books uploaded and AI assessments generated across all student accounts.
              </p>
              {subjectChartData.length === 0 ? (
                <p className="text-sm text-slate-500 py-12 text-center">
                  No books or assessments uploaded yet.
                </p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={subjectChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                      <Tooltip />
                      <Bar dataKey="books" name="Books" fill="#4338CA" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="papers" name="Exam Papers" fill="#0F172A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="quizzes" name="Quizzes" fill="#059669" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Recent Platform Activity
                </h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {allLogs.length} events
                </span>
              </div>
              {allLogs.length === 0 ? (
                <p className="text-sm text-slate-500">No activity recorded yet.</p>
              ) : (
                <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                  {allLogs.slice(0, 14).map((log) => {
                    const actor = userById.get(log.userId);
                    return (
                      <div
                        key={log.id}
                        className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5 last:border-0"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 truncate">
                            {log.title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {actor?.fullName || 'Student'} · {log.subject || log.activityType}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                          {formatTimestamp(log.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Latest Uploaded Books Preview */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Latest Student Book Uploads
                </h2>
                <p className="text-xs text-slate-500">
                  Every book uploaded by any student automatically appears here in real time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('books')}
                className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                View all books
              </button>
            </div>
            {allBooks.length === 0 ? (
              <p className="text-sm text-slate-500">No books uploaded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Book Title</th>
                      <th className="py-2.5 pr-4 font-semibold">Subject</th>
                      <th className="py-2.5 pr-4 font-semibold">Uploaded By</th>
                      <th className="py-2.5 pr-4 font-semibold">Chapters</th>
                      <th className="py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allBooks.slice(0, 5).map((b) => {
                      const owner = userById.get(b.userId);
                      return (
                        <tr key={b.id} className="border-b border-slate-100 last:border-0">
                          <td className="py-2.5 pr-4 font-medium text-slate-900">{b.title}</td>
                          <td className="py-2.5 pr-4 text-slate-600">{b.subject}</td>
                          <td className="py-2.5 pr-4 text-slate-600">
                            {b.uploaderName || owner?.fullName || 'Student'}{' '}
                            <span className="text-slate-400">
                              ({b.uploaderEmail || owner?.email || b.userId.slice(0, 8)})
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-700">
                            {b.chapterCount} ch · {b.totalPages}p
                          </td>
                          <td className="py-2.5 text-slate-600">{b.processingStatus}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PERSONS & LOGIN INFO */}
      {tab === 'people' && (
        <div className="space-y-6">
          {/* Add Person / Login Credential Form */}
          <form
            onSubmit={handleSavePerson}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  {editingAccountId ? 'Edit Person & Login Credentials' : 'Add Person & Login Info'}
                </h2>
              </div>
              {editingAccountId && (
                <button
                  type="button"
                  onClick={resetPersonForm}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Sara Ahmed"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Login Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="sara@institute.edu"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Student / Login ID
                </label>
                <input
                  type="text"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="STU-2026-01"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Access Key / Passcode
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={accessKey}
                    onChange={(e) => setAccessKey(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    title="Generate new key"
                    onClick={() => setAccessKey(generateAccessKey())}
                    className="px-2.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'student' | 'instructor' | 'admin')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="student">Student</option>
                  <option value="instructor">Instructor</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Education Level
                </label>
                <input
                  type="text"
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  placeholder="Undergraduate / Grade 12"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Class / Section
                </label>
                <input
                  type="text"
                  value={gradeOrClass}
                  onChange={(e) => setGradeOrClass(e.target.value)}
                  placeholder="Batch A / CS-2"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'pending' | 'suspended')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assigned Subjects (comma-separated)
                </label>
                <input
                  type="text"
                  value={subjectsText}
                  onChange={(e) => setSubjectsText(e.target.value)}
                  placeholder="Physics, Calculus, Computer Science"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Admin Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Batch enrollment note or login remarks"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPerson}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
              >
                {savingPerson
                  ? 'Saving...'
                  : editingAccountId
                    ? 'Update Person Record'
                    : 'Add Person to Registry'}
              </button>
            </div>
          </form>

          {/* Managed Accounts Directory Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900 mb-1">
              Provisioned Persons & Login Directory
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Person roster, login email, student ID, and access keys managed by administrators.
            </p>
            {filteredAccounts.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No managed persons added yet. Use the form above to register students or instructors.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Person</th>
                      <th className="py-2.5 pr-4 font-semibold">Student ID</th>
                      <th className="py-2.5 pr-4 font-semibold">Access Key</th>
                      <th className="py-2.5 pr-4 font-semibold">Role · Level</th>
                      <th className="py-2.5 pr-4 font-semibold">Status</th>
                      <th className="py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAccounts.map((acc) => {
                      const revealed = Boolean(revealedKeys[acc.id]);
                      return (
                        <tr key={acc.id} className="border-b border-slate-100 last:border-0">
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-slate-900">{acc.fullName}</p>
                            <p className="text-slate-500">{acc.email}</p>
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-700">
                            {acc.studentCode || '—'}
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-800">
                            <div className="inline-flex items-center gap-1.5">
                              <span>{revealed ? acc.accessKey : '••••••••••'}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedKeys((prev) => ({
                                    ...prev,
                                    [acc.id]: !prev[acc.id],
                                  }))
                                }
                                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                {revealed ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            {acc.role} · {acc.educationLevel || '—'}
                            {acc.gradeOrClass ? ` (${acc.gradeOrClass})` : ''}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`font-medium ${
                                acc.status === 'active'
                                  ? 'text-emerald-700'
                                  : acc.status === 'pending'
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                              }`}
                            >
                              {acc.status}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopyCredentials(acc)}
                                className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-700 cursor-pointer"
                              >
                                {copiedId === acc.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                Copy
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditAccount(acc)}
                                className="text-indigo-700 hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              {confirmDeleteAccountId === acc.id ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deleteManagedAccount(acc.id);
                                    setConfirmDeleteAccountId(null);
                                  }}
                                  className="text-rose-700 font-semibold cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAccountId(acc.id)}
                                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Live Signed-In User Accounts */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900 mb-1">
              Registered Platform Users & Login Activity
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Every authenticated student profile with recorded login count, last sign-in timestamp, and account status controls.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Student Name</th>
                    <th className="py-2.5 pr-4 font-semibold">Email</th>
                    <th className="py-2.5 pr-4 font-semibold">Level / Subjects</th>
                    <th className="py-2.5 pr-4 font-semibold">Logins</th>
                    <th className="py-2.5 pr-4 font-semibold">Last Login</th>
                    <th className="py-2.5 pr-4 font-semibold">Role / Status</th>
                    <th className="py-2.5 font-semibold text-right">Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const userStatus = u.accountStatus || 'active';
                    const userRole = u.role || 'student';
                    return (
                      <tr key={u.uid} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 pr-4 font-semibold text-slate-900">{u.fullName}</td>
                        <td className="py-3 pr-4 text-slate-600">{u.email}</td>
                        <td className="py-3 pr-4 text-slate-600">
                          {u.educationLevel} · {u.subjects.slice(0, 3).join(', ')}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-800">
                          {u.loginCount ?? 1}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-500">
                          {formatTimestamp(u.lastLoginAt)}
                        </td>
                        <td className="py-3 pr-4">
                          <span className="font-medium text-slate-800">{userRole}</span> ·{' '}
                          <span
                            className={
                              userStatus === 'active' ? 'text-emerald-700' : 'text-rose-700'
                            }
                          >
                            {userStatus}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              updateUserAccountAdmin(u.uid, {
                                role: userRole,
                                accountStatus: userStatus === 'active' ? 'suspended' : 'active',
                                loginCount: u.loginCount,
                                lastLoginAt: u.lastLoginAt,
                              })
                            }
                            className="inline-flex items-center gap-1 text-indigo-700 hover:underline cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {userStatus === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ALL BOOKS ACROSS ALL STUDENTS */}
      {tab === 'books' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900 mb-1">
              All Uploaded Textbooks ({filteredBooks.length})
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Centralized library synced automatically whenever any student uploads a book.
            </p>
            {filteredBooks.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No uploaded books found.</p>
            ) : (
              <div className="space-y-3">
                {filteredBooks.map((book) => {
                  const owner = userById.get(book.userId);
                  const active = inspectedBook?.id === book.id;
                  return (
                    <div
                      key={book.id}
                      className={`p-4 rounded-xl border transition-colors ${
                        active ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {book.title}
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {book.subject} · {book.totalPages} pages · {book.chapterCount} chapters
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Uploaded by:{' '}
                            <span className="font-medium text-slate-700">
                              {book.uploaderName || owner?.fullName || 'Student'}
                            </span>{' '}
                            ({book.uploaderEmail || owner?.email || book.userId}) ·{' '}
                            {formatTimestamp(book.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => navigate(`/app/exam-paper?bookId=${book.id}`)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            Build Paper
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInspectBook(book)}
                            className="px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
                          >
                            Inspect
                          </button>
                          {confirmDeleteBookId === book.id ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteBook(book)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-lg cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBookId(book.id)}
                              aria-label="Delete book"
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            {!inspectedBook ? (
              <div className="text-center py-10 text-sm text-slate-500">
                Select any uploaded book on the left to inspect its extracted chapters, topics, and formulas.
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-indigo-700">Textbook Inspector</p>
                  <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                    {inspectedBook.title}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    {inspectedBook.fileName} · {(inspectedBook.fileSizeBytes / 1024).toFixed(0)} KB · Status: {inspectedBook.processingStatus}
                  </p>
                </div>

                {inspectedBook.summary && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    {inspectedBook.summary}
                  </p>
                )}

                {loadingChapters ? (
                  <p className="text-xs text-slate-500">Loading extracted chapters...</p>
                ) : (
                  <div className="space-y-2.5 max-h-[28rem] overflow-y-auto pr-1">
                    {inspectedChapters.map((ch) => (
                      <div key={ch.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                        <p className="text-xs font-bold text-slate-900">
                          Ch {ch.chapterNumber}: {ch.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                          Pages {ch.pageRange || 'N/A'} · {ch.difficulty} · {ch.estimatedMinutes}m
                        </p>
                        {ch.topics.length > 0 && (
                          <p className="text-[11px] text-slate-700 mt-1.5">
                            Topics: {ch.topics.slice(0, 6).join(', ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: GENERATED PAPERS & QUIZ RECORDS */}
      {tab === 'papers' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900 mb-1">
              All Generated Exam Papers ({filteredPapers.length})
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Download any saved question paper or full answer key PDF created on the platform.
            </p>
            {filteredPapers.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No exam papers generated yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Paper Title</th>
                      <th className="py-2.5 pr-4 font-semibold">Author</th>
                      <th className="py-2.5 pr-4 font-semibold">Subject / Source</th>
                      <th className="py-2.5 pr-4 font-semibold">Composition</th>
                      <th className="py-2.5 font-semibold text-right">Download / Manage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPapers.map((p) => (
                      <tr key={p.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 pr-4 font-semibold text-slate-900">{p.title}</td>
                        <td className="py-3 pr-4 text-slate-600">{p.authorName || 'Student'}</td>
                        <td className="py-3 pr-4 text-slate-600">
                          {p.subject}
                          {p.bookTitle ? ` · ${p.bookTitle}` : ''}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-700">
                          {p.mcqs.length}M / {p.shortQuestions.length}S / {p.longQuestions.length}L · {p.totalMarks} marks
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => exportExamPaperToPdf(p, false)}
                              className="inline-flex items-center gap-1 text-indigo-700 hover:underline cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => exportExamPaperToPdf(p, true)}
                              className="text-slate-700 hover:underline cursor-pointer"
                            >
                              +Key PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => exportExamPaperToMarkdown(p, true)}
                              className="text-slate-500 hover:underline cursor-pointer"
                            >
                              .MD
                            </button>
                            {confirmDeletePaperId === p.id ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteExamPaper(p.id);
                                  setConfirmDeletePaperId(null);
                                }}
                                className="text-rose-700 font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePaperId(p.id)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900 mb-1">
              Student Quiz Assessments ({allQuizzes.length})
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Recent quiz attempts and weak-topic diagnostics recorded across student accounts.
            </p>
            {allQuizzes.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No quizzes recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Student</th>
                      <th className="py-2.5 pr-4 font-semibold">Subject / Chapter</th>
                      <th className="py-2.5 pr-4 font-semibold">Difficulty</th>
                      <th className="py-2.5 pr-4 font-semibold">Score</th>
                      <th className="py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allQuizzes.slice(0, 20).map((q) => {
                      const student = userById.get(q.userId);
                      return (
                        <tr key={q.id} className="border-b border-slate-100 last:border-0">
                          <td className="py-2.5 pr-4 font-medium text-slate-900">
                            {student?.fullName || q.userId.slice(0, 8)}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-600">
                            {q.subject} · {q.chapterTitle || q.bookTitle}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-600">{q.difficulty}</td>
                          <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-800">
                            {q.status === 'completed'
                              ? `${q.score}/${q.totalQuestions} (${Math.round(q.percentage)}%)`
                              : '—'}
                          </td>
                          <td className="py-2.5 text-slate-600">{q.status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
