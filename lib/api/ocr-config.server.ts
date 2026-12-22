import { createAdminClient } from '@/lib/api/auth-guard';
import { OCR_ACCURATE_MODEL, OCR_DEFAULT_MODEL } from '@/lib/utils/ocr-invoice';

export const OCR_CONFIG_KEYS = {
  apiKey: 'gemini_api_key',
  modelDefault: 'gemini_ocr_model_default',
  modelAccurate: 'gemini_ocr_model_accurate',
} as const;

export type OcrConfigSource = 'env' | 'db' | 'none';
export type OcrModelSource = 'env' | 'db' | 'default';

export interface ResolvedOcrConfig {
  apiKey: string | null;
  apiKeySource: OcrConfigSource;
  modelDefault: string;
  modelDefaultSource: OcrModelSource;
  modelAccurate: string;
  modelAccurateSource: OcrModelSource;
}

export function maskApiKey(apiKey: string | null | undefined): string | null {
  if (!apiKey) return null;
  const trimmed = apiKey.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 4) {
    return '••••';
  }
  return `••••${trimmed.slice(-4)}`;
}

/**
 * Resolusi konfigurasi Gemini OCR dengan prioritas Environment Variable -> DB `system_config` -> nilai default.
 * Mengikuti pola resmi `app/api/_handlers/pos/ota.ts`.
 */
export async function resolveOcrConfig(): Promise<ResolvedOcrConfig> {
  const envApiKey = process.env.GEMINI_API_KEY?.trim() || null;
  const envModelDefault = process.env.GEMINI_OCR_MODEL_DEFAULT?.trim() || null;
  const envModelAccurate = process.env.GEMINI_OCR_MODEL_ACCURATE?.trim() || null;

  const dbValues = new Map<string, string>();
  const needsDb = !envApiKey || !envModelDefault || !envModelAccurate;

  if (needsDb) {
    try {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from('system_config')
        .select('key, value')
        .in('key', [
          OCR_CONFIG_KEYS.apiKey,
          OCR_CONFIG_KEYS.modelDefault,
          OCR_CONFIG_KEYS.modelAccurate,
        ]);

      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const val = String(row.value ?? '').trim();
          if (val.length > 0) {
            dbValues.set(row.key, val);
          }
        }
      }
    } catch (err) {
      console.error('[ocr-config] Gagal membaca system_config:', err);
    }
  }

  const dbApiKey = dbValues.get(OCR_CONFIG_KEYS.apiKey) || null;
  const dbModelDefault = dbValues.get(OCR_CONFIG_KEYS.modelDefault) || null;
  const dbModelAccurate = dbValues.get(OCR_CONFIG_KEYS.modelAccurate) || null;

  return {
    apiKey: envApiKey || dbApiKey || null,
    apiKeySource: envApiKey ? 'env' : dbApiKey ? 'db' : 'none',
    modelDefault: envModelDefault || dbModelDefault || OCR_DEFAULT_MODEL,
    modelDefaultSource: envModelDefault ? 'env' : dbModelDefault ? 'db' : 'default',
    modelAccurate: envModelAccurate || dbModelAccurate || OCR_ACCURATE_MODEL,
    modelAccurateSource: envModelAccurate ? 'env' : dbModelAccurate ? 'db' : 'default',
  };
}
