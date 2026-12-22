'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconActivity,
  IconAlertCircle,
  IconArrowLeft,
  IconBook,
  IconCamera,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconInfoCircle,
  IconKey,
  IconPlugConnected,
  IconRefresh,
  IconRotate2,
  IconShieldLock,
  IconTrash,
} from '@tabler/icons-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AmbientLayout, Button, PageLoadingSpinner, Tabs } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { RoleGuard } from '@/components/role';
import { OcrLogsPanel } from '@/components/admin/OcrLogsPanel';
import { OcrAliasesPanel } from '@/components/admin/OcrAliasesPanel';
import { fetchApi } from '@/lib/fetchApi';
import { OCR_ACCURATE_MODEL, OCR_DEFAULT_MODEL } from '@/lib/utils/ocr-invoice';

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

type OcrBottomTab = 'logs' | 'aliases';

function sourceBadgeLabel(source: 'env' | 'db' | 'none' | 'default'): string {
  if (source === 'env') return 'Environment Server';
  if (source === 'db') return 'Database';
  if (source === 'default') return 'Default';
  return 'Belum Diisi';
}

function sourceBadgeClass(source: 'env' | 'db' | 'none' | 'default'): string {
  if (source === 'env') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
  }
  if (source === 'db') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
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
  const [showDeleteKeyConfirm, setShowDeleteKeyConfirm] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);

  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [modelDefault, setModelDefault] = useState(OCR_DEFAULT_MODEL);
  const [modelAccurate, setModelAccurate] = useState(OCR_ACCURATE_MODEL);
  const [activeTab, setActiveTab] = useState<OcrBottomTab>('logs');
  const [logsRefreshTick, setLogsRefreshTick] = useState(0);
  const [aliasesRefreshTick, setAliasesRefreshTick] = useState(0);

  const isBusy = saving || testing || deletingKey;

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

  const handleRefreshAll = () => {
    void loadConfig();
    setLogsRefreshTick((t) => t + 1);
    setAliasesRefreshTick((t) => t + 1);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDefault = modelDefault.trim();
    const trimmedAccurate = modelAccurate.trim();

    if (!trimmedDefault || !trimmedAccurate) {
      setError('Nama model default dan mode teliti wajib diisi.');
      return;
    }

    setSaving(true);
    setError(null);
    setTestResult(null);
    try {
      const payload: {
        apiKey?: string;
        modelDefault: string;
        modelAccurate: string;
      } = {
        modelDefault: trimmedDefault,
        modelAccurate: trimmedAccurate,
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
      setShowApiKey(false);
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
      setShowDeleteKeyConfirm(false);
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

  const hasEnvOverride =
    config?.apiKeySource === 'env' ||
    config?.modelDefaultSource === 'env' ||
    config?.modelAccurateSource === 'env';

  return (
    <AmbientLayout>
      <RoleGuard
        roles={['admin']}
        loadingFallback={<PageLoadingSpinner />}
        fallback={
          <div className="mx-auto max-w-lg py-16 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <IconShieldLock size={28} stroke={1.75} />
            </div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
              Akses Khusus Administrator
            </h1>
            <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
              Hanya administrator yang dapat mengelola API Key dan model Gemini OCR.
            </p>
            <Link
              href="/purchasing"
              className="bg-brand-600 hover:bg-brand-700 focus-visible:ring-brand-500 mt-5 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <IconArrowLeft size={16} stroke={1.75} />
              Kembali ke Pembelian
            </Link>
          </div>
        }
      >
        <div className="w-full space-y-5 pb-12 sm:space-y-6">
          {/* Page Header */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-brand-100 text-brand-600 dark:bg-brand-900/40 dark:text-brand-400 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl">
                <IconCamera size={22} stroke={1.75} />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-neutral-900 sm:text-2xl dark:text-white">
                  Pengaturan Scan Nota (OCR)
                </h1>
                <p className="text-xs text-neutral-500 sm:text-sm dark:text-neutral-400">
                  Kelola API Key Gemini AI Studio, model pembacaan nota, log diagnostik, dan kamus alias supplier
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<IconRefresh size={16} stroke={1.75} className={loading ? 'animate-spin' : ''} />}
                onClick={handleRefreshAll}
                disabled={loading}
              >
                Muat Ulang
              </Button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"
            >
              <IconAlertCircle size={18} stroke={1.75} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Top Grid: Status Overview + Settings Form */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Status Card */}
            <section
              aria-labelledby="ocr-status-heading"
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm lg:col-span-5 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="space-y-4">
                <div>
                  <h2
                    id="ocr-status-heading"
                    className="text-sm font-bold text-neutral-900 sm:text-base dark:text-white"
                  >
                    Status Konfigurasi Saat Ini
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    Prioritas resolusi: Environment Server → Database → Default Aplikasi
                  </p>
                </div>

                {loading ? (
                  <div className="space-y-3" aria-busy="true" aria-label="Memuat status konfigurasi OCR">
                    <div className="h-16 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
                    <div className="h-24 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* API Key Status */}
                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                            API Key Gemini
                          </span>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold tabular-nums text-neutral-900 dark:text-white">
                              {config?.apiKeyMasked || 'Belum diisi'}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${sourceBadgeClass(config?.apiKeySource || 'none')}`}
                            >
                              {sourceBadgeLabel(config?.apiKeySource || 'none')}
                            </span>
                          </div>
                        </div>

                        {config?.apiKeySource === 'db' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setShowDeleteKeyConfirm(true)}
                            aria-label="Hapus API Key dari database"
                            title="Hapus API Key DB"
                            className="focus-visible:ring-brand-500 inline-flex shrink-0 items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-xs font-semibold text-rose-600 transition hover:border-rose-200 hover:bg-rose-50 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-400 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/40"
                          >
                            <IconTrash size={14} stroke={1.75} />
                            <span>Hapus</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Active Models */}
                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                      <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                        Model Aktif
                      </span>
                      <dl className="mt-2 divide-y divide-neutral-200/80 text-xs dark:divide-neutral-800">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                          <dt className="text-neutral-600 dark:text-neutral-400">Default</dt>
                          <dd className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-neutral-900 dark:text-white">
                              {config?.modelDefault}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${sourceBadgeClass(config?.modelDefaultSource || 'default')}`}
                            >
                              {sourceBadgeLabel(config?.modelDefaultSource || 'default')}
                            </span>
                          </dd>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                          <dt className="text-neutral-600 dark:text-neutral-400">Mode Teliti</dt>
                          <dd className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-neutral-900 dark:text-white">
                              {config?.modelAccurate}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${sourceBadgeClass(config?.modelAccurateSource || 'default')}`}
                            >
                              {sourceBadgeLabel(config?.modelAccurateSource || 'default')}
                            </span>
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2.5 border-t border-neutral-200 pt-3.5 dark:border-neutral-800">
                {hasEnvOverride && (
                  <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
                    <IconInfoCircle size={15} stroke={1.75} className="mt-0.5 shrink-0" />
                    <span>
                      Nilai dari <strong>Environment Server</strong> selalu diprioritaskan di atas
                      nilai database.
                    </span>
                  </div>
                )}
                <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  API Key bersifat <strong>write-only</strong> dan tidak pernah dikirim kembali ke
                  browser setelah disimpan. Nilai dari{' '}
                  <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-[11px] text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    GEMINI_API_KEY
                  </code>{' '}
                  di server tetap menjadi prioritas utama.
                </p>
              </div>
            </section>

            {/* Settings Form */}
            <form
              aria-labelledby="ocr-form-heading"
              onSubmit={(e) => void handleSave(e)}
              className="flex flex-col justify-between space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm lg:col-span-7 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="space-y-4">
                <div>
                  <h2
                    id="ocr-form-heading"
                    className="text-sm font-bold text-neutral-900 sm:text-base dark:text-white"
                  >
                    Ubah Kredensial &amp; Model
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                    Perubahan disimpan ke tabel <code className="font-mono text-[11px]">system_config</code> dan langsung aktif untuk scan nota berikutnya.
                  </p>
                </div>

                {/* API Key Field */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="gemini-api-key"
                    className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800 sm:text-sm dark:text-neutral-200"
                  >
                    <IconKey size={15} stroke={1.75} className="text-brand-500" />
                    API Key Gemini Baru
                  </label>
                  <div className="relative">
                    <input
                      id="gemini-api-key"
                      name="apiKey"
                      type={showApiKey ? 'text' : 'password'}
                      autoComplete="new-password"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-describedby="gemini-api-key-help"
                      value={apiKeyDraft}
                      onChange={(e) => setApiKeyDraft(e.target.value)}
                      placeholder={
                        config?.apiKeyConfigured
                          ? 'Kosongkan jika tidak ingin mengganti API Key tersimpan'
                          : 'Masukkan API Key dari Google AI Studio (AIza...)'
                      }
                      className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 w-full rounded-xl border border-neutral-300 bg-white py-2.5 pr-11 pl-3.5 text-sm text-neutral-900 transition focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                    />
                    <button
                      type="button"
                      aria-pressed={showApiKey}
                      aria-label={showApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                      onClick={() => setShowApiKey((prev) => !prev)}
                      className="focus-visible:ring-brand-500 absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-700 focus-visible:ring-2 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                    >
                      {showApiKey ? <IconEyeOff size={16} stroke={1.75} /> : <IconEye size={16} stroke={1.75} />}
                    </button>
                  </div>
                  <p id="gemini-api-key-help" className="text-xs text-neutral-500 dark:text-neutral-400">
                    Biarkan kosong untuk mempertahankan API Key yang sedang aktif.
                  </p>
                </div>

                {/* Models Row */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="gemini-model-default"
                        className="text-xs font-semibold text-neutral-800 sm:text-sm dark:text-neutral-200"
                      >
                        Model Default (Utama)
                      </label>
                      {modelDefault.trim() !== OCR_DEFAULT_MODEL && (
                        <button
                          type="button"
                          onClick={() => setModelDefault(OCR_DEFAULT_MODEL)}
                          className="text-brand-600 hover:text-brand-700 focus-visible:ring-brand-500 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold focus-visible:ring-2 focus-visible:outline-none dark:text-brand-400"
                        >
                          <IconRotate2 size={12} stroke={1.75} />
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      id="gemini-model-default"
                      name="modelDefault"
                      type="text"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-describedby="gemini-model-default-help"
                      value={modelDefault}
                      onChange={(e) => setModelDefault(e.target.value)}
                      placeholder={OCR_DEFAULT_MODEL}
                      className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-neutral-900 transition focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                    />
                    <p id="gemini-model-default-help" className="text-xs text-neutral-500 dark:text-neutral-400">
                      Default: <code className="font-mono text-[11px]">{OCR_DEFAULT_MODEL}</code> (cepat &amp; hemat kredit).
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="gemini-model-accurate"
                        className="text-xs font-semibold text-neutral-800 sm:text-sm dark:text-neutral-200"
                      >
                        Model Mode Teliti (Scan Ulang)
                      </label>
                      {modelAccurate.trim() !== OCR_ACCURATE_MODEL && (
                        <button
                          type="button"
                          onClick={() => setModelAccurate(OCR_ACCURATE_MODEL)}
                          className="text-brand-600 hover:text-brand-700 focus-visible:ring-brand-500 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold focus-visible:ring-2 focus-visible:outline-none dark:text-brand-400"
                        >
                          <IconRotate2 size={12} stroke={1.75} />
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      id="gemini-model-accurate"
                      name="modelAccurate"
                      type="text"
                      required
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-describedby="gemini-model-accurate-help"
                      value={modelAccurate}
                      onChange={(e) => setModelAccurate(e.target.value)}
                      placeholder={OCR_ACCURATE_MODEL}
                      className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 font-mono text-sm text-neutral-900 transition focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                    />
                    <p id="gemini-model-accurate-help" className="text-xs text-neutral-500 dark:text-neutral-400">
                      Default: <code className="font-mono text-[11px]">{OCR_ACCURATE_MODEL}</code> (untuk tulisan sambung sulit).
                    </p>
                  </div>
                </div>

                {testResult && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`space-y-1.5 rounded-xl border p-3.5 text-xs ${
                      testResult.ok
                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200'
                    }`}
                  >
                    <p className="flex items-center gap-1.5 font-bold">
                      {testResult.ok ? (
                        <IconCheck size={15} stroke={2} />
                      ) : (
                        <IconAlertCircle size={15} stroke={2} />
                      )}
                      {testResult.ok ? testResult.message : testResult.error}
                    </p>
                    {testResult.models && (
                      <ul className="space-y-0.5 pl-5">
                        <li>
                          Default <code className="font-mono">{testResult.models.default.name}</code>:{' '}
                          <strong>
                            {testResult.models.default.available ? 'Tersedia' : 'Tidak ditemukan'}
                          </strong>
                        </li>
                        <li>
                          Mode Teliti <code className="font-mono">{testResult.models.accurate.name}</code>:{' '}
                          <strong>
                            {testResult.models.accurate.available ? 'Tersedia' : 'Tidak ditemukan'}
                          </strong>
                        </li>
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  leftIcon={
                    testing ? (
                      <IconRefresh size={16} stroke={1.75} className="animate-spin" />
                    ) : (
                      <IconPlugConnected size={16} stroke={1.75} />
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
                  disabled={isBusy}
                  leftIcon={
                    saving ? (
                      <IconRefresh size={16} stroke={1.75} className="animate-spin" />
                    ) : (
                      <IconCheck size={16} stroke={2} />
                    )
                  }
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
                </Button>
              </div>
            </form>
          </div>

          {/* Bottom Tabs: Diagnostic Logs & Supplier Aliases */}
          <div className="space-y-4">
            <Tabs
              activeId={activeTab}
              onChange={(id) => setActiveTab(id as OcrBottomTab)}
              items={[
                {
                  id: 'logs',
                  label: 'Log Aktivitas & Diagnostik',
                  icon: <IconActivity size={16} stroke={1.75} />,
                },
                {
                  id: 'aliases',
                  label: 'Kamus Alias & Aturan Supplier',
                  icon: <IconBook size={16} stroke={1.75} />,
                },
              ]}
            />

            {activeTab === 'logs' ? (
              <div role="tabpanel" aria-label="Log Aktivitas dan Diagnostik OCR">
                <OcrLogsPanel refreshTrigger={logsRefreshTick} />
              </div>
            ) : (
              <div role="tabpanel" aria-label="Kamus Alias dan Aturan Supplier">
                <OcrAliasesPanel refreshTrigger={aliasesRefreshTick} />
              </div>
            )}
          </div>
        </div>

        <ConfirmDialog
          isOpen={showDeleteKeyConfirm}
          title="Hapus API Key dari Database?"
          message="API Key Gemini yang tersimpan di system_config akan dihapus. Fitur Scan Nota (OCR) tidak akan berfungsi kecuali GEMINI_API_KEY diatur di environment server."
          confirmLabel="Ya, Hapus Key"
          cancelLabel="Batal"
          danger
          isLoading={deletingKey}
          onCancel={() => setShowDeleteKeyConfirm(false)}
          onConfirm={() => void handleDeleteDbKey()}
        />
      </RoleGuard>
    </AmbientLayout>
  );
}
