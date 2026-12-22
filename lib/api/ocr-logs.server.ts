import { createAdminClient } from '@/lib/api/auth-guard';
import type { Json } from '@/types/supabase';

export type OcrLogEventType = 'scan' | 'test_connection';
export type OcrLogStatus = 'success' | 'timeout' | 'error';

export interface RecordOcrLogInput {
  userId?: string | null;
  eventType: OcrLogEventType;
  status: OcrLogStatus;
  mode?: 'default' | 'accurate' | null;
  modelUsed: string;
  httpStatus?: number | null;
  upstreamStatus?: number | null;
  durationMs: number;
  imageCount?: number | null;
  totalBytes?: number | null;
  itemCount?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  meta?: Record<string, Json | undefined>;
}

function sanitizeLogMessage(message: string | null | undefined): string | null {
  if (!message) return null;
  const cleaned = message
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/AQ\.[0-9A-Za-z._-]{10,}/g, '[REDACTED_KEY]')
    .replace(/(x-goog-api-key|api[_-]?key)["']?\s*[:=]\s*["']?[^\s"',}]+/gi, '$1=[REDACTED]')
    .trim();
  return cleaned.length > 500 ? `${cleaned.slice(0, 497)}...` : cleaned;
}

function cleanMeta(meta?: Record<string, Json | undefined>): Record<string, Json> {
  if (!meta) return {};
  const result: Record<string, Json> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

/**
 * Mencatat log diagnostik OCR ke console server (Vercel Runtime Logs) dan tabel `public.ocr_scan_logs`.
 * Fail-soft: kegagalan penulisan log tidak pernah mengganggu respons API utama.
 * Tidak pernah menyimpan API Key atau data gambar base64.
 */
export async function recordOcrLog(input: RecordOcrLogInput): Promise<void> {
  const safeErrorMessage = sanitizeLogMessage(input.errorMessage);
  const safeMeta = cleanMeta(input.meta);
  const durationMs = Math.max(0, Math.round(input.durationMs || 0));

  const structuredPayload = {
    tag: 'ocr-log',
    eventType: input.eventType,
    status: input.status,
    mode: input.mode ?? null,
    modelUsed: input.modelUsed,
    httpStatus: input.httpStatus ?? null,
    upstreamStatus: input.upstreamStatus ?? null,
    durationMs,
    imageCount: input.imageCount ?? null,
    totalBytes: input.totalBytes ?? null,
    itemCount: input.itemCount ?? null,
    errorCode: input.errorCode ?? null,
    errorMessage: safeErrorMessage,
    meta: safeMeta,
  };

  if (input.status === 'success') {
    console.info('[ocr-log]', JSON.stringify(structuredPayload));
  } else if (input.status === 'timeout') {
    console.warn('[ocr-log]', JSON.stringify(structuredPayload));
  } else {
    console.error('[ocr-log]', JSON.stringify(structuredPayload));
  }

  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from('ocr_scan_logs').insert({
      user_id: input.userId ?? null,
      event_type: input.eventType,
      status: input.status,
      mode: input.mode ?? null,
      model_used: input.modelUsed,
      http_status: input.httpStatus ?? null,
      upstream_status: input.upstreamStatus ?? null,
      duration_ms: durationMs,
      image_count: input.imageCount ?? null,
      total_bytes: input.totalBytes ?? null,
      item_count: input.itemCount ?? null,
      error_code: input.errorCode ?? null,
      error_message: safeErrorMessage,
      meta: safeMeta,
    });
    if (error) {
      console.error('[ocr-log] Gagal menyimpan log ke database:', error.message);
    }
  } catch (err) {
    console.error('[ocr-log] Exception saat menyimpan log ke database:', err);
  }
}
