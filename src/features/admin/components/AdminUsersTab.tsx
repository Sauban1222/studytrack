import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileUp,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { downloadCsvFile, formatAdminTimestamp, generateAccessKey, parseRosterCsv } from '../adminUtils';
import {
  bulkCreateManagedAccounts,
  bulkDeleteManagedAccounts,
  bulkUpdateManagedAccountsStatus,
  createManagedAccount,
  deleteManagedAccount,
  deleteUserAdmin,
  updateManagedAccount,
  updateUserAccountAdmin,
} from '../../../services/studyDb';
import type {
  ActivityLog,
  Book,
  ExamPaper,
  Examination,
  ManagedAccount,
  Note,
  Quiz,
  StudySession,
  UserProfile,
} from '../../../types/study';

interface AdminUsersTabProps {
  users: UserProfile[];
  managedAccounts: ManagedAccount[];
  books: Book[];
  examPapers: ExamPaper[];
  quizzes: Quiz[];
  notes: Note[];
  examinations: Examination[];
  studySessions: StudySession[];
  activityLogs: ActivityLog[];
  searchTerm: string;
  adminActorUid: string;
  adminSessionToken: string | null;
  canWriteFirestore: boolean;
  onToast: (msg: string) => void;
}

export default function AdminUsersTab({
  users,
  managedAccounts,
  books,
  examPapers,
  quizzes,
  notes,
  examinations,
  studySessions,
  activityLogs,
  searchTerm,
  adminActorUid,
  adminSessionToken,
  canWriteFirestore,
  onToast,
}: AdminUsersTabProps) {
  const [subTab, setSubTab] = useState<'students' | 'roster'>('students');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'admin'>('all');

  // Student Edit Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [uName, setUName] = useState('');
  const [uLevel, setULevel] = useState('');
  const [uClass, setUClass] = useState('');
  const [uHours, setUHours] = useState(3);
  const [uSubjects, setUSubjects] = useState('');
  const [uRole, setURole] = useState<'student' | 'admin'>('student');
  const [uStatus, setUStatus] = useState<'active' | 'suspended'>('active');
  const [uOnboarded, setUOnboarded] = useState(true);
  const [savingUser, setSavingUser] = useState(false);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  // Student 360 Inspector Drawer
  const [inspectedUser, setInspectedUser] = useState<UserProfile | null>(null);

  // Managed Accounts Form + Selection + CSV Import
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
  const [notesText, setNotesText] = useState('');
  const [savingPerson, setSavingPerson] = useState(false);

  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [selectedAccountIds, setSelectedAccountIds] = useState<Record<string, boolean>>({});
  const [showImportModal, setShowImportModal] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      const st = u.accountStatus || 'active';
      const rl = u.role || 'student';
      if (statusFilter === 'active' && st !== 'active') return false;
      if (statusFilter === 'suspended' && st !== 'suspended') return false;
      if (statusFilter === 'admin' && rl !== 'admin') return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.educationLevel.toLowerCase().includes(q) ||
        u.subjects.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [users, searchTerm, statusFilter]);

  const filteredAccounts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return managedAccounts;
    return managedAccounts.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.studentCode.toLowerCase().includes(q) ||
        a.educationLevel.toLowerCase().includes(q)
    );
  }, [managedAccounts, searchTerm]);

  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setUName(u.fullName);
    setULevel(u.educationLevel);
    setUClass(u.gradeOrClass);
    setUHours(u.dailyStudyTargetHours || 3);
    setUSubjects(u.subjects.join(', '));
    setURole(u.role || 'student');
    setUStatus(u.accountStatus || 'active');
    setUOnboarded(Boolean(u.onboardingCompleted));
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!canWriteFirestore) {
      onToast('Connect your administrator Google account first to update records.');
      return;
    }
    setSavingUser(true);
    try {
      await updateUserAccountAdmin(
        editingUser.uid,
        {
          fullName: uName.trim() || editingUser.fullName,
          educationLevel: uLevel.trim(),
          gradeOrClass: uClass.trim(),
          dailyStudyTargetHours: Math.min(16, Math.max(0.5, Number(uHours) || 3)),
          subjects: uSubjects.split(',').map((s) => s.trim()).filter(Boolean),
          role: uRole,
          accountStatus: uStatus,
          onboardingCompleted: uOnboarded,
          loginCount: editingUser.loginCount,
          lastLoginAt: editingUser.lastLoginAt,
        },
        adminSessionToken
      );
      onToast(`Updated profile and permissions for ${uName.trim()}.`);
      setEditingUser(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update user.');
    } finally {
      setSavingUser(false);
    }
  };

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
    setNotesText('');
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) return;
    if (!canWriteFirestore) {
      onToast('Connect your administrator Google account first.');
      return;
    }
    setSavingPerson(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        studentCode: studentCode.trim() || `STU-${Math.floor(1000 + Math.random() * 9000)}`,
        accessKey: accessKey.trim() || generateAccessKey(),
        role,
        educationLevel: educationLevel.trim(),
        gradeOrClass: gradeOrClass.trim(),
        subjects: subjectsText.split(',').map((s) => s.trim()).filter(Boolean),
        status,
        notes: notesText.trim(),
        lastSeenAt: new Date().toISOString().slice(0, 10),
      };
      if (editingAccountId) {
        await updateManagedAccount(editingAccountId, payload, adminSessionToken);
        onToast(`Updated credential record for ${payload.fullName}.`);
      } else {
        await createManagedAccount(adminActorUid, payload, adminSessionToken);
        onToast(`Added ${payload.fullName} to provisioned directory.`);
      }
      resetPersonForm();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save person.');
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
    setNotesText(acc.notes);
    setSubTab('roster');
  };

  const handleBulkCsvImport = async () => {
    const parsed = parseRosterCsv(csvText);
    if (parsed.length === 0) {
      onToast('No valid CSV rows found. Format: Full Name, Email, Student ID, Role, Level, Class, Status');
      return;
    }
    setImportingCsv(true);
    try {
      const count = await bulkCreateManagedAccounts(parsed, adminSessionToken);
      onToast(`Imported ${count} account(s) into login directory.`);
      setCsvText('');
      setShowImportModal(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Bulk CSV import failed.');
    } finally {
      setImportingCsv(false);
    }
  };

  const selectedIds = Object.entries(selectedAccountIds)
    .filter(([, checked]) => checked)
    .map(([id]) => id);

  const exportUsersCsv = () => {
    downloadCsvFile(
      'studygenius-students.csv',
      ['UID', 'Full Name', 'Email', 'Role', 'Status', 'Education Level', 'Class', 'Daily Target (h)', 'Logins', 'Subjects'],
      filteredUsers.map((u) => [
        u.uid,
        u.fullName,
        u.email,
        u.role || 'student',
        u.accountStatus || 'active',
        u.educationLevel,
        u.gradeOrClass,
        u.dailyStudyTargetHours,
        u.loginCount ?? 1,
        u.subjects.join('; '),
      ])
    );
  };

  const exportRosterCsv = () => {
    downloadCsvFile(
      'studygenius-roster.csv',
      ['Full Name', 'Email', 'Student Code', 'Role', 'Education Level', 'Class', 'Status', 'Access Key', 'Subjects'],
      filteredAccounts.map((a) => [
        a.fullName,
        a.email,
        a.studentCode,
        a.role,
        a.educationLevel,
        a.gradeOrClass,
        a.status,
        a.accessKey,
        a.subjects.join('; '),
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation & Export Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-slate-200 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('students')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subTab === 'students' ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Registered Students ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('roster')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subTab === 'roster' ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Managed Login Roster ({managedAccounts.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'students' ? (
            <>
              <div className="inline-flex bg-white border border-slate-200 p-1 rounded-lg text-xs">
                {(['all', 'active', 'suspended', 'admin'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`px-2.5 py-1 rounded font-medium capitalize cursor-pointer ${
                      statusFilter === f ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={exportUsersCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" />
                Bulk CSV Import
              </button>
              <button
                type="button"
                onClick={exportRosterCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </>
          )}
        </div>
      </div>

      {/* VIEW 1: REGISTERED STUDENTS + STUDENT 360 INSPECTOR */}
      {subTab === 'students' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className={`${inspectedUser ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white border border-slate-200 rounded-xl p-6`}>
            <div className="mb-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Registered Platform Users ({filteredUsers.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect student activity, adjust roles or study targets, suspend workspace access, or remove records.
              </p>
            </div>

            {filteredUsers.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No matching users found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Student</th>
                      <th className="py-2.5 pr-4 font-semibold">Level · Target</th>
                      <th className="py-2.5 pr-4 font-semibold">Books / Quizzes</th>
                      <th className="py-2.5 pr-4 font-semibold">Logins · Seen</th>
                      <th className="py-2.5 pr-4 font-semibold">Role / Status</th>
                      <th className="py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => {
                      const uBooks = books.filter((b) => b.userId === u.uid).length;
                      const uQuizzes = quizzes.filter((q) => q.userId === u.uid).length;
                      const isSuspended = u.accountStatus === 'suspended';
                      const isInspected = inspectedUser?.uid === u.uid;
                      return (
                        <tr
                          key={u.uid}
                          className={`border-b border-slate-100 last:border-0 hover:bg-slate-50/70 ${
                            isInspected ? 'bg-indigo-50/40' : ''
                          }`}
                        >
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-slate-900">{u.fullName}</p>
                            <p className="text-slate-500">{u.email}</p>
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            {u.educationLevel || '—'} ·{' '}
                            <span className="font-mono tabular-nums">{u.dailyStudyTargetHours}h/d</span>
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums text-slate-700">
                            {uBooks} books · {uQuizzes} quizzes
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums text-slate-500">
                            {u.loginCount ?? 1} · {formatAdminTimestamp(u.lastLoginAt)}
                          </td>
                          <td className="py-3 pr-4">
                            <span className="font-medium text-slate-800">{u.role || 'student'}</span> ·{' '}
                            <span className={isSuspended ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-medium'}>
                              {u.accountStatus || 'active'}
                            </span>
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setInspectedUser(isInspected ? null : u)}
                                className="text-indigo-700 font-medium hover:underline cursor-pointer"
                              >
                                {isInspected ? 'Close 360°' : 'Inspect 360°'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                className="text-slate-600 hover:text-slate-900 cursor-pointer"
                                title="Edit User"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateUserAccountAdmin(
                                    u.uid,
                                    {
                                      role: u.role || 'student',
                                      accountStatus: isSuspended ? 'active' : 'suspended',
                                      loginCount: u.loginCount,
                                      lastLoginAt: u.lastLoginAt,
                                    },
                                    adminSessionToken
                                  );
                                  onToast(
                                    `${isSuspended ? 'Restored' : 'Suspended'} access for ${u.fullName}.`
                                  );
                                }}
                                className={`font-medium cursor-pointer ${
                                  isSuspended ? 'text-emerald-700 hover:underline' : 'text-amber-700 hover:underline'
                                }`}
                              >
                                {isSuspended ? 'Activate' : 'Suspend'}
                              </button>
                              {confirmDeleteUid === u.uid ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await deleteUserAdmin(u.uid, adminSessionToken);
                                      setConfirmDeleteUid(null);
                                      if (inspectedUser?.uid === u.uid) setInspectedUser(null);
                                      onToast(`Deleted user record ${u.fullName}.`);
                                    } catch (err) {
                                      onToast(err instanceof Error ? err.message : 'Unable to delete user.');
                                      setConfirmDeleteUid(null);
                                    }
                                  }}
                                  className="text-rose-700 font-semibold cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUid(u.uid)}
                                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="Delete User & Data"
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

          {/* Student 360° Inspector */}
          {inspectedUser && (
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-semibold text-indigo-700">Student 360° Inspector</p>
                  <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                    {inspectedUser.fullName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {inspectedUser.email} · {inspectedUser.educationLevel || 'Academic'}
                    {inspectedUser.gradeOrClass ? ` (${inspectedUser.gradeOrClass})` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedUser(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {(() => {
                const sBooks = books.filter((b) => b.userId === inspectedUser.uid);
                const sQuizzes = quizzes.filter((q) => q.userId === inspectedUser.uid);
                const sPapers = examPapers.filter((p) => p.userId === inspectedUser.uid);
                const sNotes = notes.filter((n) => n.userId === inspectedUser.uid);
                const sExams = examinations.filter((e) => e.userId === inspectedUser.uid);
                const sSessions = studySessions.filter((s) => s.userId === inspectedUser.uid && s.sessionType !== 'break');
                const sLogs = activityLogs.filter((l) => l.userId === inspectedUser.uid);
                const doneQuizzes = sQuizzes.filter((q) => q.status === 'completed');
                const avgQ =
                  doneQuizzes.length > 0
                    ? Math.round(doneQuizzes.reduce((acc, q) => acc + q.percentage, 0) / doneQuizzes.length)
                    : 0;

                return (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="text-slate-500">Textbooks</p>
                        <p className="font-mono text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {sBooks.length}
                        </p>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="text-slate-500">Quiz Average</p>
                        <p className="font-mono text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {doneQuizzes.length ? `${avgQ}%` : '—'}
                        </p>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="text-slate-500">Sessions Done</p>
                        <p className="font-mono text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {sSessions.filter((s) => s.status === 'completed').length}/{sSessions.length}
                        </p>
                      </div>
                    </div>

                    <div className="text-slate-600 space-y-1">
                      <p>
                        <span className="font-semibold text-slate-800">Subjects:</span>{' '}
                        {inspectedUser.subjects.length ? inspectedUser.subjects.join(', ') : 'None listed'}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-800">Saved Artifacts:</span>{' '}
                        <span className="font-mono tabular-nums">
                          {sPapers.length} exam papers · {sNotes.length} notes · {sExams.length} exams
                        </span>
                      </p>
                    </div>

                    {sBooks.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-800 mb-1.5">Uploaded Books</p>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {sBooks.map((b) => (
                            <div
                              key={b.id}
                              className="flex items-center justify-between p-2 rounded-lg border border-slate-200"
                            >
                              <span className="truncate font-medium text-slate-800">{b.title}</span>
                              <span className="font-mono text-slate-500 shrink-0 ml-2">
                                {b.completedChaptersCount}/{b.chapterCount} ch
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {sLogs.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-800 mb-1.5">Recent Student Activity</p>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {sLogs.slice(0, 8).map((l) => (
                            <div
                              key={l.id}
                              className="flex items-center justify-between gap-2 text-[11px] border-b border-slate-100 pb-1 last:border-0"
                            >
                              <span className="truncate text-slate-700">{l.title}</span>
                              <span className="font-mono text-slate-400 shrink-0">
                                {formatAdminTimestamp(l.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: MANAGED LOGIN ROSTER */}
      {subTab === 'roster' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSavePerson}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  {editingAccountId ? 'Edit Person & Login Credentials' : 'Provision Person & Login Key'}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Login Email *</label>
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Student / Login ID</label>
                <input
                  type="text"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="STU-2026-01"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Access Key</label>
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Education Level</label>
                <input
                  type="text"
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class / Section</label>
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
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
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

          {/* Provisioned Directory with Bulk Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Provisioned Persons Directory ({filteredAccounts.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Manage student codes, access keys, and bulk enrollment statuses.
                </p>
              </div>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-slate-600 tabular-nums">
                    {selectedIds.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await bulkUpdateManagedAccountsStatus(selectedIds, 'active', adminSessionToken);
                      setSelectedAccountIds({});
                      onToast(`Activated ${selectedIds.length} roster entries.`);
                    }}
                    className="px-2.5 py-1 text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-50 cursor-pointer"
                  >
                    Activate
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await bulkUpdateManagedAccountsStatus(selectedIds, 'suspended', adminSessionToken);
                      setSelectedAccountIds({});
                      onToast(`Suspended ${selectedIds.length} roster entries.`);
                    }}
                    className="px-2.5 py-1 text-amber-700 border border-amber-200 rounded-lg hover:bg-amber-50 cursor-pointer"
                  >
                    Suspend
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await bulkDeleteManagedAccounts(selectedIds, adminSessionToken);
                      setSelectedAccountIds({});
                      onToast(`Removed ${selectedIds.length} roster entries.`);
                    }}
                    className="px-2.5 py-1 text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 cursor-pointer"
                  >
                    Delete Selected
                  </button>
                </div>
              )}
            </div>

            {filteredAccounts.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                No managed persons added yet. Use the form above or Bulk CSV Import.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-3 w-6">
                        <input
                          type="checkbox"
                          aria-label="Select all accounts"
                          checked={
                            filteredAccounts.length > 0 &&
                            filteredAccounts.every((a) => selectedAccountIds[a.id])
                          }
                          onChange={(e) => {
                            const next: Record<string, boolean> = {};
                            if (e.target.checked) {
                              filteredAccounts.forEach((a) => (next[a.id] = true));
                            }
                            setSelectedAccountIds(next);
                          }}
                        />
                      </th>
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
                          <td className="py-3 pr-3">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedAccountIds[acc.id])}
                              onChange={(e) =>
                                setSelectedAccountIds((prev) => ({
                                  ...prev,
                                  [acc.id]: e.target.checked,
                                }))
                              }
                            />
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-slate-900">{acc.fullName}</p>
                            <p className="text-slate-500">{acc.email}</p>
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-700">{acc.studentCode || '—'}</td>
                          <td className="py-3 pr-4 font-mono text-slate-800">
                            <div className="inline-flex items-center gap-1.5">
                              <span>{revealed ? acc.accessKey : '••••••••••'}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedKeys((prev) => ({ ...prev, [acc.id]: !prev[acc.id] }))
                                }
                                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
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
                                onClick={async () => {
                                  const text = `StudyGenius AI Account\nName: ${acc.fullName}\nEmail: ${acc.email}\nStudent ID: ${acc.studentCode}\nAccess Key: ${acc.accessKey}\nRole: ${acc.role}`;
                                  await navigator.clipboard.writeText(text).catch(() => {});
                                  setCopiedId(acc.id);
                                  setTimeout(() => setCopiedId(null), 1800);
                                }}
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
                                    await deleteManagedAccount(acc.id, adminSessionToken);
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
        </div>
      )}

      {/* Modal: Edit Student Profile */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUserEdit}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-indigo-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Edit User Profile &amp; Permissions
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Education Level</label>
                <input
                  type="text"
                  value={uLevel}
                  onChange={(e) => setULevel(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Grade / Class</label>
                <input
                  type="text"
                  value={uClass}
                  onChange={(e) => setUClass(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Daily Study Target (Hours)</label>
                <input
                  type="number"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={uHours}
                  onChange={(e) => setUHours(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as 'student' | 'admin')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="student">Student</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Account Status</label>
                <select
                  value={uStatus}
                  onChange={(e) => setUStatus(e.target.value as 'active' | 'suspended')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-medium text-slate-700 mb-1">Subjects (comma-separated)</label>
              <input
                type="text"
                value={uSubjects}
                onChange={(e) => setUSubjects(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={uOnboarded}
                onChange={(e) => setUOnboarded(e.target.checked)}
              />
              Onboarding completed (allow direct workspace access)
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {savingUser ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Bulk CSV Import */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Bulk CSV Roster Import
              </h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Paste CSV rows or select a <span className="font-mono">.csv</span> file. Columns:{' '}
              <span className="font-mono text-slate-800">
                Full Name, Email, Student ID, Role, Level, Class, Status, Subjects (;-separated)
              </span>
            </p>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setCsvText(await file.text());
                }
              }}
              className="block text-xs text-slate-600"
            />
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'Full Name,Email,Student ID,Role,Level,Class,Status,Subjects\nAyesha Khan,ayesha@school.edu,STU-1042,student,High School,Grade 12,active,Physics;Mathematics'}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importingCsv || !csvText.trim()}
                onClick={handleBulkCsvImport}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
              >
                {importingCsv ? 'Importing...' : 'Import Roster'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
