import crypto from 'node:crypto';
import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { isMissingSchemaError } from './authService.ts';
import { getPlatformSettings } from './platformSettings.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.ts';

export const MODEL_NAME = 'gemini-4-hydrogen';

export interface AiUsageLogEntry {
  id: string;
  userId: string;
  userRole: string;
  endpoint: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: 'success' | 'error' | 'rate_limited';
  errorMessage: string;
  createdAt: string;
}

const memoryAiUsageLogs: AiUsageLogEntry[] = [];

export function getMemoryAiUsageLogs(): AiUsageLogEntry[] {
  return [...memoryAiUsageLogs];
}

async function recordAiUsage(entry: AiUsageLogEntry): Promise<void> {
  memoryAiUsageLogs.unshift(entry);
  if (memoryAiUsageLogs.length > 300) {
    memoryAiUsageLogs.length = 300;
  }

  if (!isSupabaseConfigured()) return;
  try {
    const sb = getSupabaseAdmin();
    const { error } = await sb.from('ai_usage_logs').insert({
      id: entry.id,
      user_id: entry.userId,
      user_role: entry.userRole,
      endpoint: entry.endpoint,
      model: entry.model,
      prompt_tokens: entry.promptTokens,
      completion_tokens: entry.completionTokens,
      total_tokens: entry.totalTokens,
      latency_ms: entry.latencyMs,
      status: entry.status,
      error_message: entry.errorMessage,
      created_at: entry.createdAt,
    });
    if (error && !isMissingSchemaError(error)) {
      console.error('recordAiUsage error:', error.message);
    }
  } catch (err) {
    console.error('recordAiUsage failed:', err);
  }
}

export async function checkStudentDailyAiQuota(userId: string, userRole: string): Promise<void> {
  if (userRole === 'admin' || userRole === 'super_admin') return;
  const { settings } = await getPlatformSettings();
  const dailyLimit = settings.maxDailyAiRequests || 60;
  const startOfDayIso = new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z';

  if (isSupabaseConfigured()) {
    try {
      const sb = getSupabaseAdmin();
      const { count, error } = await sb
        .from('ai_usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', startOfDayIso);
      if (!error && typeof count === 'number' && count >= dailyLimit) {
        throw new Error(
          `Daily AI request limit (${dailyLimit}) reached for today. Please try again tomorrow or ask your administrator.`
        );
      }
      return;
    } catch (err) {
      if (err instanceof Error && err.message.includes('Daily AI request limit')) {
        throw err;
      }
    }
  }

  const todayPrefix = startOfDayIso.slice(0, 10);
  const localCount = memoryAiUsageLogs.filter(
    (l) => l.userId === userId && l.createdAt.startsWith(todayPrefix)
  ).length;
  if (localCount >= dailyLimit) {
    throw new Error(
      `Daily AI request limit (${dailyLimit}) reached for today. Please try again tomorrow.`
    );
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateStructuredJSON<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: Schema;
  telemetry?: { userId: string; userRole: string; endpoint: string };
}): Promise<T> {
  if (params.telemetry) {
    await checkStudentDailyAiQuota(params.telemetry.userId, params.telemetry.userRole);
  }
  const startedAt = Date.now();
  const ai = getGeminiClient();

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: params.prompt,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.schema,
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Gemini returned an empty response.');
    }

    const usage = response.usageMetadata;
    if (params.telemetry) {
      void recordAiUsage({
        id: `ai_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        userId: params.telemetry.userId,
        userRole: params.telemetry.userRole,
        endpoint: params.telemetry.endpoint,
        model: MODEL_NAME,
        promptTokens: Number(usage?.promptTokenCount ?? 0),
        completionTokens: Number(usage?.candidatesTokenCount ?? 0),
        totalTokens: Number(usage?.totalTokenCount ?? 0),
        latencyMs: Date.now() - startedAt,
        status: 'success',
        errorMessage: '',
        createdAt: new Date().toISOString(),
      });
    }

    return JSON.parse(rawText) as T;
  } catch (err) {
    if (params.telemetry) {
      void recordAiUsage({
        id: `ai_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        userId: params.telemetry.userId,
        userRole: params.telemetry.userRole,
        endpoint: params.telemetry.endpoint,
        model: MODEL_NAME,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startedAt,
        status: 'error',
        errorMessage: (err instanceof Error ? err.message : 'AI failure').slice(0, 300),
        createdAt: new Date().toISOString(),
      });
    }
    throw err;
  }
}

export async function generateOcrFromImage(params: {
  base64Image: string;
  mimeType: string;
  pageNumber: number;
  telemetry?: { userId: string; userRole: string; endpoint: string };
}): Promise<string> {
  if (params.telemetry) {
    await checkStudentDailyAiQuota(params.telemetry.userId, params.telemetry.userRole);
  }
  const startedAt = Date.now();
  const ai = getGeminiClient();
  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Image,
            },
          },
          {
            text: `Transcribe all readable text, headings, definitions, and formulas from page ${params.pageNumber} of this textbook accurately. Do not invent missing words. Preserve heading hierarchy with plain text.`,
          },
        ],
      },
    });
    const usage = response.usageMetadata;
    if (params.telemetry) {
      void recordAiUsage({
        id: `ai_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        userId: params.telemetry.userId,
        userRole: params.telemetry.userRole,
        endpoint: params.telemetry.endpoint,
        model: MODEL_NAME,
        promptTokens: Number(usage?.promptTokenCount ?? 0),
        completionTokens: Number(usage?.candidatesTokenCount ?? 0),
        totalTokens: Number(usage?.totalTokenCount ?? 0),
        latencyMs: Date.now() - startedAt,
        status: 'success',
        errorMessage: '',
        createdAt: new Date().toISOString(),
      });
    }
    return (response.text ?? '').trim();
  } catch (err) {
    if (params.telemetry) {
      void recordAiUsage({
        id: `ai_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        userId: params.telemetry.userId,
        userRole: params.telemetry.userRole,
        endpoint: params.telemetry.endpoint,
        model: MODEL_NAME,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startedAt,
        status: 'error',
        errorMessage: (err instanceof Error ? err.message : 'OCR failure').slice(0, 300),
        createdAt: new Date().toISOString(),
      });
    }
    throw err;
  }
}

export { Type };
