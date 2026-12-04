import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';

export type AnnouncementTone = 'info' | 'warning' | 'critical';

export interface PlatformSettings {
  announcementEnabled: boolean;
  announcementTitle: string;
  announcementMessage: string;
  announcementTone: AnnouncementTone;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowNewRegistrations: boolean;
  enableExamPaperBuilder: boolean;
  enableAssistant: boolean;
  enableQuizGenerator: boolean;
  enableNotesGenerator: boolean;
  enableTimetableGenerator: boolean;
  maxUploadSizeMb: number;
  maxDailyAiRequests: number;
  updatedAt?: string;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  announcementEnabled: false,
  announcementTitle: '',
  announcementMessage: '',
  announcementTone: 'info',
  maintenanceMode: false,
  maintenanceMessage: 'Scheduled platform maintenance is underway. Student workspaces will resume shortly.',
  allowNewRegistrations: false,
  enableExamPaperBuilder: true,
  enableAssistant: true,
  enableQuizGenerator: true,
  enableNotesGenerator: true,
  enableTimetableGenerator: true,
  maxUploadSizeMb: 50,
  maxDailyAiRequests: 60,
};

let memorySettings: PlatformSettings = { ...DEFAULT_PLATFORM_SETTINGS };

function isMissingSettingsTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('could not find') ||
    msg.includes('does not exist')
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapSettingsRow(row: any): PlatformSettings {
  const tone = row.announcement_tone;
  return {
    announcementEnabled: Boolean(row.announcement_enabled),
    announcementTitle: String(row.announcement_title ?? ''),
    announcementMessage: String(row.announcement_message ?? ''),
    announcementTone: tone === 'warning' || tone === 'critical' ? tone : 'info',
    maintenanceMode: Boolean(row.maintenance_mode),
    maintenanceMessage:
      String(row.maintenance_message ?? '') || DEFAULT_PLATFORM_SETTINGS.maintenanceMessage,
    allowNewRegistrations: false,
    enableExamPaperBuilder: row.enable_exam_paper_builder !== false,
    enableAssistant: row.enable_assistant !== false,
    enableQuizGenerator: row.enable_quiz_generator !== false,
    enableNotesGenerator: row.enable_notes_generator !== false,
    enableTimetableGenerator: row.enable_timetable_generator !== false,
    maxUploadSizeMb: Math.min(100, Math.max(5, Number(row.max_upload_size_mb ?? 50))),
    maxDailyAiRequests: Math.min(500, Math.max(5, Number(row.max_daily_ai_requests ?? 60))),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export async function getPlatformSettings(): Promise<{
  settings: PlatformSettings;
  persistedInDb: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { settings: { ...memorySettings }, persistedInDb: false };
  }

  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from('platform_settings')
      .select('*')
      .eq('id', 'global')
      .maybeSingle();

    if (error) {
      if (isMissingSettingsTableError(error)) {
        return { settings: { ...memorySettings }, persistedInDb: false };
      }
      throw error;
    }

    if (!data) {
      return { settings: { ...memorySettings }, persistedInDb: true };
    }

    const mapped = mapSettingsRow(data);
    memorySettings = mapped;
    return { settings: mapped, persistedInDb: true };
  } catch (err) {
    console.error('getPlatformSettings fallback to memory:', err);
    return { settings: { ...memorySettings }, persistedInDb: false };
  }
}

export async function savePlatformSettings(
  next: Partial<PlatformSettings>
): Promise<{ settings: PlatformSettings; persistedInDb: boolean }> {
  const normalized: PlatformSettings = {
    announcementEnabled: Boolean(next.announcementEnabled ?? memorySettings.announcementEnabled),
    announcementTitle: String(next.announcementTitle ?? memorySettings.announcementTitle).trim().slice(0, 140),
    announcementMessage: String(next.announcementMessage ?? memorySettings.announcementMessage).trim().slice(0, 600),
    announcementTone:
      next.announcementTone === 'warning' || next.announcementTone === 'critical'
        ? next.announcementTone
        : 'info',
    maintenanceMode: Boolean(next.maintenanceMode ?? memorySettings.maintenanceMode),
    maintenanceMessage:
      String(next.maintenanceMessage ?? memorySettings.maintenanceMessage).trim().slice(0, 400) ||
      DEFAULT_PLATFORM_SETTINGS.maintenanceMessage,
    allowNewRegistrations: false,
    enableExamPaperBuilder: Boolean(next.enableExamPaperBuilder ?? memorySettings.enableExamPaperBuilder),
    enableAssistant: Boolean(next.enableAssistant ?? memorySettings.enableAssistant),
    enableQuizGenerator: Boolean(next.enableQuizGenerator ?? memorySettings.enableQuizGenerator),
    enableNotesGenerator: Boolean(next.enableNotesGenerator ?? memorySettings.enableNotesGenerator),
    enableTimetableGenerator: Boolean(next.enableTimetableGenerator ?? memorySettings.enableTimetableGenerator),
    maxUploadSizeMb: Math.min(100, Math.max(5, Math.round(Number(next.maxUploadSizeMb ?? memorySettings.maxUploadSizeMb) || 50))),
    maxDailyAiRequests: Math.min(500, Math.max(5, Math.round(Number(next.maxDailyAiRequests ?? memorySettings.maxDailyAiRequests) || 60))),
    updatedAt: new Date().toISOString(),
  };

  memorySettings = normalized;

  if (!isSupabaseConfigured()) {
    return { settings: normalized, persistedInDb: false };
  }

  try {
    const sb = getSupabaseAdmin();
    const basePayload = {
      id: 'global',
      announcement_enabled: normalized.announcementEnabled,
      announcement_title: normalized.announcementTitle,
      announcement_message: normalized.announcementMessage,
      announcement_tone: normalized.announcementTone,
      maintenance_mode: normalized.maintenanceMode,
      maintenance_message: normalized.maintenanceMessage,
      allow_new_registrations: false,
      enable_exam_paper_builder: normalized.enableExamPaperBuilder,
      enable_assistant: normalized.enableAssistant,
      enable_quiz_generator: normalized.enableQuizGenerator,
      enable_notes_generator: normalized.enableNotesGenerator,
      enable_timetable_generator: normalized.enableTimetableGenerator,
      max_upload_size_mb: normalized.maxUploadSizeMb,
      updated_at: normalized.updatedAt,
    };

    const { error } = await sb.from('platform_settings').upsert(
      { ...basePayload, max_daily_ai_requests: normalized.maxDailyAiRequests },
      { onConflict: 'id' }
    );

    if (error) {
      // Fallback if max_daily_ai_requests column hasn't been migrated yet
      if (isMissingSettingsTableError(error)) {
        const retry = await sb.from('platform_settings').upsert(basePayload, { onConflict: 'id' });
        if (!retry.error) {
          return { settings: normalized, persistedInDb: true };
        }
        return { settings: normalized, persistedInDb: false };
      }
      throw error;
    }

    return { settings: normalized, persistedInDb: true };
  } catch (err) {
    console.error('savePlatformSettings fallback to memory:', err);
    return { settings: normalized, persistedInDb: false };
  }
}
