'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconCamera,
  IconCheck,
  IconAlertCircle,
  IconKey,
  IconPlugConnected,
  IconTrash,
  IconRefresh,
  IconShieldLock,
  IconArrowLeft,
} from '@tabler/icons-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AmbientLayout, Button, PageLoadingSpinner } from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { OcrLogsPanel } from '@/components/admin/OcrLogsPanel';
import { OcrAliasesPanel } from '@/components/admin/OcrAliasesPanel';
import { fetchApi } from '@/lib/fetchApi';

interface OcrConfigResponse {
  apiKeyConfigured: boolean;
  apiKeyMasked: string | null;
  apiKeySource: 'env' | 'db' | 'none';
  modelDefault: string;
  modelDefaultSource: 'env' | 'db' | 'default';
  modelAccurate: string;
  modelAccurateSource: 'env' | 'db' | 'default';
}

interface TestConnectionResult {
  ok: boolean;
  message?: string;
  error?: string;
  totalModels?: number;
  models?: {
    default: { name: string; available: boolean };
    accurate: { name: string; available: boolean };
  };
}

function sourceBadgeLabel(source: 'env' | 'db' | 'none' | 'default'): string {
  if (source === 'env') return 'Environment Server';
  if (source === 'db') return 'Database (system_config)';
  if (source === 'default') return 'Default Aplikasi';
  return 'Belum Dikonfigurasi';
}

function sourceBadgeClass(source: 'env' | 'db' | 'none' | 'default'): string {
  if (source === 'env') {
    return 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
  }
  if (source === 'db') {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
  if (source === 'default') {
    return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300';
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
}

export default function OcrSettingsPage() {
  const [config, setConfig] = useState<OcrConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deletingKey, setDeletingKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);

  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [modelDefault, setModelDefault] = useState('gemini-helium');
  const [modelAccurate, setModelAccurate] = useState('gemini-4-carbon');
  const [logsRefreshTick, setLogsRefreshTick] = useState(0);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchApi('/api/admin/ocr-config', { method: 'GET' });
      const json = (await res.json().catch(() => ({}))) as {
        data?: OcrConfigResponse;
        error?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || `Gagal memuat pengaturan OCR (HTTP ${res.status}).`);
      }
      setConfig(json.data);
      setModelDefault(json.data.modelDefault);
      setModelAccurate(json.data.modelAccurate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan OCR.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setTestResult(null);
    try {
      const payload: {
        apiKey?: string;
        modelDefault: string;
        modelAccurate: string;
      } = {
        modelDefault: modelDefault.trim(),
        modelAccurate: modelAccurate.trim(),
      };
      if (apiKeyDraft.trim().length > 0) {
        payload.apiKey = apiKeyDraft.trim();
      }

      const res = await fetchApi('/api/admin/ocr-config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: OcrConfigResponse;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || `Gagal menyimpan pengaturan (HTTP ${res.status}).`);
      }

      setConfig(json.data);
      setModelDefault(json.data.modelDefault);
      setModelAccurate(json.data.modelAccurate);
      setApiKeyDraft('');
      toast.success(json.message || 'Pengaturan OCR berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan OCR.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDbKey = async () => {
    setDeletingKey(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await fetchApi('/api/admin/ocr-config', {
        method: 'PUT',
        body: JSON.stringify({ apiKey: '' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: OcrConfigResponse;
        error?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || 'Gagal menghapus API Key dari database.');
      }
      setConfig(json.data);
      toast.success('API Key di database berhasil dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus API Key.');
    } finally {
      setDeletingKey(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await fetchApi('/api/admin/ocr-config/test', {
        method: 'POST',
        body: JSON.stringify({
          apiKey: apiKeyDraft.trim() || undefined,
          modelDefault: modelDefault.trim() || undefined,
          modelAccurate: modelAccurate.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as TestConnectionResult;
      setTestResult(json);
      if (!res.ok || !json.ok) {
        toast.error(json.error || 'Tes koneksi gagal.');
      } else {
        toast.success(json.message || 'Koneksi ke Gemini API berhasil.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menguji koneksi Gemini API.');
    } finally {
      setTesting(false);
      setLogsRefreshTick((t) => t + 1);
    }
  };

  return (
    <AmbientLayout>
      <RoleGuard
        roles={['admin']}
        loadingFallback={<PageLoadingSpinner />}
        fallback={
          <div className="mx-auto max-w-lg py-16 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <IconShieldLock size={28} />
            </div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
              Akses Khusus Administrator
            </h1>
            <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
              Hanya administrator yang dapat mengelola API Key dan model Gemini OCR.
            </p>
            <Link
              href="/purchasing"
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <IconArrowLeft size={16} />
              Kembali ke Pembelian
            </Link>
          </div>
        }
      >
        <div className="mx-auto max-w-3xl space-y-6 pb-12">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-100 text-brand-600 dark:bg-brand-900/50 dark:text-brand-400">
                <IconCamera size={24} stroke={1.7} />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white">
                  Pengaturan Scan Nota (OCR)
                </h1>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Kelola API Key Gemini AI Studio dan model pembacaan nota pembelian
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<IconRefresh size={16} className={loading ? 'animate-spin' : ''} />}
              onClick={() => void loadConfig()}
              disabled={loading}
            >
              Muat Ulang
            </Button>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
              <IconAlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Status Card */}
          <div className="rounded-3xl border border-white/40 bg-white/75 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/65">
            <h2 className="mb-3 text-sm font-bold text-neutral-900 dark:text-white">
              Status Konfigurasi Saat Ini
            </h2>
            {loading ? (
              <div className="h-16 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <span className="text-xs font-medium text-neutral-500">API Key Gemini</span>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-neutral-900 dark:text-white">
                      {config?.apiKeyMasked || 'Belum diisi'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${sourceBadgeClass(config?.apiKeySource || 'none')}`}
                    >
                      {sourceBadgeLabel(config?.apiKeySource || 'none')}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <span className="text-xs font-medium text-neutral-500">Model Aktif</span>
                  <div className="mt-1.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-500">Default:</span>
                      <span className="font-mono font-bold text-neutral-900 dark:text-white">
                        {config?.modelDefault}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-500">Mode Teliti:</span>
                      <span className="font-mono font-bold text-neutral-900 dark:text-white">
                        {config?.modelAccurate}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
              Catatan keamanan: API Key bersifat <strong>write-only</strong> (tidak pernah dikirim
              kembali ke browser setelah disimpan). Jika environment server{' '}
              <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-[11px] dark:bg-neutral-800">
                GEMINI_API_KEY
              </code>{' '}
              aktif, nilainya diprioritaskan di atas nilai database.
            </p>
          </div>

          {/* Settings Form */}
          <form
            onSubmit={(e) => void handleSave(e)}
            className="space-y-5 rounded-3xl border border-white/40 bg-white/75 p-6 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/65"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="gemini-api-key"
                className="flex items-center gap-1.5 text-sm font-semibold text-neutral-800 dark:text-neutral-200"
              >
                <IconKey size={16} className="text-brand-500" />
                API Key Gemini Baru
              </label>
              <input
                id="gemini-api-key"
                type="password"
                autoComplete="new-password"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder={
                  config?.apiKeyConfigured
                    ? 'Kosongkan jika tidak ingin mengganti API Key tersimpan'
                    : 'Masukkan API Key dari Google AI Studio (AIza...)'
                }
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
              />
              {config?.apiKeySource === 'db' && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={deletingKey || saving}
                    onClick={() => void handleDeleteDbKey()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50 dark:text-rose-400"
                  >
                    <IconTrash size={14} />
                    {deletingKey ? 'Menghapus...' : 'Hapus Key DB'}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="gemini-model-default"
                  className="block text-sm font-semibold text-neutral-800 dark:text-neutral-200"
                >
                  Model Default (Utama)
                </label>
                <input
                  id="gemini-model-default"
                  type="text"
                  value={modelDefault}
                  onChange={(e) => setModelDefault(e.target.value)}
                  placeholder="gemini-helium"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                />
                <p className="text-[11px] text-neutral-500">
                  Default: <code>gemini-helium</code> (cepat &amp; hemat kredit).
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="gemini-model-accurate"
                  className="block text-sm font-semibold text-neutral-800 dark:text-neutral-200"
                >
                  Model Mode Teliti (Scan Ulang)
                </label>
                <input
                  id="gemini-model-accurate"
                  type="text"
                  value={modelAccurate}
                  onChange={(e) => setModelAccurate(e.target.value)}
                  placeholder="gemini-4-carbon"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                />
                <p className="text-[11px] text-neutral-500">
                  Default: <code>gemini-4-carbon</code> (untuk tulisan sambung sulit).
                </p>
              </div>
            </div>

            {testResult && (
              <div
                className={`space-y-1.5 rounded-2xl border p-3.5 text-xs ${
                  testResult.ok
                    ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200'
                }`}
              >
                <p className="flex items-center gap-1.5 font-bold">
                  {testResult.ok ? <IconCheck size={15} /> : <IconAlertCircle size={15} />}
                  {testResult.ok ? testResult.message : testResult.error}
                </p>
                {testResult.models && (
                  <ul className="space-y-0.5 pl-5">
                    <li>
                      Default <code>{testResult.models.default.name}</code>:{' '}
                      <strong>
                        {testResult.models.default.available ? 'Tersedia' : 'Tidak ditemukan'}
                      </strong>
                    </li>
                    <li>
                      Mode Teliti <code>{testResult.models.accurate.name}</code>:{' '}
                      <strong>
                        {testResult.models.accurate.available ? 'Tersedia' : 'Tidak ditemukan'}
                      </strong>
                    </li>
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={testing || saving}
                leftIcon={
                  testing ? (
                    <IconRefresh size={16} className="animate-spin" />
                  ) : (
                    <IconPlugConnected size={16} />
                  )
                }
                onClick={() => void handleTestConnection()}
              >
                {testing ? 'Menguji...' : 'Tes Koneksi Key'}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={saving || testing}
                leftIcon={
                  saving ? <IconRefresh size={16} className="animate-spin" /> : <IconCheck size={16} />
                }
              >
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </Button>
            </div>
          </form>

          {/* Diagnostic Logs */}
          <OcrLogsPanel refreshTrigger={logsRefreshTick} />

          {/* Supplier OCR Aliases & Custom Notes */}
          <OcrAliasesPanel />
        </div>
      </RoleGuard>
    </AmbientLayout>
  );
}
