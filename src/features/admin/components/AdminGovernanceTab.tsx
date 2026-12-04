import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Megaphone,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { downloadCsvFile, downloadJsonFile, formatAdminTimestamp } from '../adminUtils';
import { pruneActivityLogsAdmin, savePlatformSettingsAdmin } from '../../../services/studyDb';
import type { AdminBundle } from '../../../services/dbClient';
import type { ActivityLog, AnnouncementTone, PlatformSettings, UserProfile } from '../../../types/study';

interface AdminGovernanceTabProps {
  platformSettings: PlatformSettings;
  settingsPersistedInDb: boolean;
  activityLogs: ActivityLog[];
  users: UserProfile[];
  fullBundleForExport: AdminBundle | null;
  searchTerm: string;
  adminSessionToken: string | null;
  onSettingsSaved: (settings: PlatformSettings, persistedInDb: boolean) => void;
  onToast: (msg: string) => void;
}

export default function AdminGovernanceTab({
  platformSettings,
  settingsPersistedInDb,
  activityLogs,
  users,
  fullBundleForExport,
  searchTerm,
  adminSessionToken,
  onSettingsSaved,
  onToast,
}: AdminGovernanceTabProps) {
  const [draft, setDraft] = useState<PlatformSettings>(platformSettings);
  const [saving, setSaving] = useState(false);

  const [logTypeFilter, setLogTypeFilter] = useState('all');
  const [confirmPrune, setConfirmPrune] = useState<'older_than_30d' | 'all' | null>(null);
  const [pruning, setPruning] = useState(false);

  const userById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const activityTypes = useMemo(() => {
    return Array.from(new Set(activityLogs.map((l) => l.activityType))).sort();
  }, [activityLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activityLogs.filter((l) => {
      if (logTypeFilter !== 'all' && l.activityType !== logTypeFilter) return false;
      if (!q) return true;
      const actor = userById.get(l.userId);
      return (
        l.title.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.activityType.toLowerCase().includes(q) ||
        (actor?.fullName || '').toLowerCase().includes(q) ||
        (actor?.email || '').toLowerCase().includes(q)
      );
    });
  }, [activityLogs, logTypeFilter, searchTerm, userById]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await savePlatformSettingsAdmin(draft, adminSessionToken);
      setDraft(res.settings);
      onSettingsSaved(res.settings, res.persistedInDb);
      onToast(
        res.persistedInDb
          ? 'Platform governance controls saved to database.'
          : 'Governance controls applied in active server runtime.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save platform controls.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportSnapshot = () => {
    if (!fullBundleForExport) return;
    const sanitizedAccounts = fullBundleForExport.managedAccounts.map(({ accessKey: _k, ...rest }) => rest);
    downloadJsonFile(`studygenius-platform-snapshot-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      platformSettings: draft,
      users: fullBundleForExport.users,
      managedRoster: sanitizedAccounts,
      books: fullBundleForExport.books,
      examPapers: fullBundleForExport.examPapers,
      quizzes: fullBundleForExport.quizzes,
      notes: fullBundleForExport.notes,
      examinations: fullBundleForExport.examinations,
      timetables: fullBundleForExport.timetables,
      studySessions: fullBundleForExport.studySessions,
      revisionTasks: fullBundleForExport.revisionTasks,
      activityLogs: fullBundleForExport.activityLogs,
    });
    onToast('Exported platform JSON snapshot.');
  };

  const handleExportLogsCsv = () => {
    downloadCsvFile(
      `studygenius-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Timestamp', 'Student', 'Email', 'Activity Type', 'Title', 'Subject', 'Minutes'],
      filteredLogs.map((l) => {
        const actor = userById.get(l.userId);
        return [
          formatAdminTimestamp(l.createdAt),
          actor?.fullName || 'Student',
          actor?.email || l.userId,
          l.activityType,
          l.title,
          l.subject,
          l.minutesSpent,
        ];
      })
    );
    onToast(`Exported ${filteredLogs.length} audit log records to CSV.`);
  };

  const handlePruneLogs = async (mode: 'older_than_30d' | 'all') => {
    setPruning(true);
    try {
      await pruneActivityLogsAdmin(mode, adminSessionToken);
      setConfirmPrune(null);
      onToast(
        mode === 'all'
          ? 'Cleared all platform activity logs.'
          : 'Pruned activity logs older than 30 days.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to prune activity logs.');
    } finally {
      setPruning(false);
    }
  };

  return (
    <div className="space-y-6">
      {!settingsPersistedInDb && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Runtime Governance Storage Active</p>
            <p className="text-amber-800 mt-0.5">
              Changes take effect immediately across the active server. To persist governance switches across server restarts, apply the <code className="font-mono">platform_settings</code> table definition from <code className="font-mono">supabase/schema.sql</code> in your Supabase SQL Editor.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Broadcast Announcement */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-indigo-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Global Student Broadcast
              </h2>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.announcementEnabled}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, announcementEnabled: e.target.checked }))
                }
                className="rounded border-slate-300 text-indigo-700"
              />
              Show Banner
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Announcement Title
              </label>
              <input
                type="text"
                maxLength={140}
                value={draft.announcementTitle}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, announcementTitle: e.target.value }))
                }
                placeholder="Midterm Prep Week Notice"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tone</label>
              <select
                value={draft.announcementTone}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    announcementTone: e.target.value as AnnouncementTone,
                  }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="info">Information</option>
                <option value="warning">Advisory</option>
                <option value="critical">Urgent Alert</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Message Shown Across Student Workspaces
            </label>
            <textarea
              rows={3}
              maxLength={600}
              value={draft.announcementMessage}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, announcementMessage: e.target.value }))
              }
              placeholder="Share exam schedules, library deadlines, or study reminders with all signed-in students."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Live Preview */}
          {draft.announcementMessage.trim() && (
            <div
              className={`rounded-lg border px-4 py-3 text-xs ${
                draft.announcementTone === 'critical'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : draft.announcementTone === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-950'
              }`}
            >
              <p className="font-semibold">
                {draft.announcementTitle.trim() || 'Platform Announcement'}
                {!draft.announcementEnabled && ' (Preview — Banner Off)'}
              </p>
              <p className="mt-0.5 opacity-90">{draft.announcementMessage}</p>
            </div>
          )}
        </section>

        {/* Access & AI Feature Switches */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-indigo-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Platform Access &amp; AI Module Controls
            </h2>
          </div>

          <div className="space-y-3 border-b border-slate-100 pb-4">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-900">Maintenance Mode</p>
                <p className="text-[11px] text-slate-500">
                  Pauses student workspace views and blocks non-admin AI generation requests.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.maintenanceMode}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, maintenanceMode: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300 text-rose-600"
              />
            </label>

            {draft.maintenanceMode && (
              <input
                type="text"
                maxLength={400}
                value={draft.maintenanceMessage}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, maintenanceMessage: e.target.value }))
                }
                placeholder="Maintenance notice displayed to students..."
                className="w-full px-3 py-2 text-xs border border-rose-200 bg-rose-50/40 rounded-lg"
              />
            )}

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-900">Allow New Student Sign-Ups</p>
                <p className="text-[11px] text-slate-500">
                  Controls whether new student accounts can complete registration &amp; onboarding.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.allowNewRegistrations}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, allowNewRegistrations: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300 text-indigo-700"
              />
            </label>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-900">Max Textbook Upload Size</p>
                <p className="text-[11px] text-slate-500">
                  Enforced on PDF, TXT, and Markdown uploads in Student Library.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={draft.maxUploadSizeMb}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      maxUploadSizeMb: Math.min(100, Math.max(5, Number(e.target.value) || 50)),
                    }))
                  }
                  className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg text-right"
                />
                <span className="text-xs text-slate-500 font-mono">MB</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              { key: 'enableExamPaperBuilder' as const, label: 'Exam Paper Builder' },
              { key: 'enableAssistant' as const, label: 'AI Study Assistant' },
              { key: 'enableQuizGenerator' as const, label: 'Quiz Generator' },
              { key: 'enableNotesGenerator' as const, label: 'AI Notes & Test Prep' },
              { key: 'enableTimetableGenerator' as const, label: 'Smart Timetable AI' },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between px-3 py-2 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50"
              >
                <span className="font-medium text-slate-800">{item.label}</span>
                <input
                  type="checkbox"
                  checked={draft[item.key]}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-indigo-700"
                />
              </label>
            ))}
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving Controls...' : 'Save Governance Settings'}
            </button>
          </div>
        </section>
      </form>

      {/* Data Governance & Export Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Platform Backup &amp; Compliance Export
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Download a clean, redacted JSON backup of platform profiles, textbooks, assessments, schedules, and logs.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportSnapshot}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Full Snapshot (JSON)
          </button>
          <button
            type="button"
            onClick={handleExportLogsCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Logs (CSV)
          </button>
        </div>
      </section>

      {/* Audit Log Explorer */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Platform Activity &amp; Audit Logs ({filteredLogs.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological record of student sign-ins, uploads, quizzes, notes, and schedules.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={logTypeFilter}
              onChange={(e) => setLogTypeFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Event Types</option>
              {activityTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            {confirmPrune ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-rose-50 border border-rose-200 rounded-lg">
                <span className="font-semibold text-rose-900">
                  {confirmPrune === 'all' ? 'Clear all logs?' : 'Prune >30 days?'}
                </span>
                <button
                  type="button"
                  disabled={pruning}
                  onClick={() => void handlePruneLogs(confirmPrune)}
                  className="font-semibold text-rose-700 hover:underline cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPrune(null)}
                  className="text-slate-600 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmPrune('older_than_30d')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Prune &gt; 30 Days
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPrune('all')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Logs
                </button>
              </>
            )}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No audit log entries match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[30rem] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Event Type</th>
                  <th className="py-3 px-4 font-semibold">Summary</th>
                  <th className="py-3 px-4 font-semibold">Subject</th>
                  <th className="py-3 px-4 font-semibold text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((log) => {
                  const actor = userById.get(log.userId);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatAdminTimestamp(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{actor?.fullName || 'Student'}</p>
                        <p className="text-[11px] text-slate-500">{actor?.email || log.userId}</p>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-indigo-700">
                        {log.activityType}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{log.title}</td>
                      <td className="py-2.5 px-4 text-slate-600">{log.subject || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {log.minutesSpent > 0 ? `${log.minutesSpent}m` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
