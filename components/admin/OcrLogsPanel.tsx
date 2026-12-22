'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconActivity,
  IconAlertCircle,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { fetchApi } from '@/lib/fetchApi';

interface OcrLogRow {
  id: string;
  created_at: string;
  user_id: string | null;
  user_label: string;
  event_type: 'scan' | 'test_connection';
  status: 'success' | 'timeout' | 'error';
  mode: 'default' | 'accurate' | null;
  model_used: string;
  http_status: number | null;
  upstream_status: number | null;
  duration_ms: number;
  image_count: number | null;
  total_bytes: number | null;
  item_count: number | null;
  error_code: string | null;
  error_message: string | null;
  meta: Record<string, unknown>;
}

interface OcrLogSummary {
  total: number;
  success: number;
  timeout: number;
  error: number;
  avgDurationMs: number;
}

interface OcrLogsPanelProps {
  refreshTrigger?: number;
}

const NUMBER_FMT = new Intl.NumberFormat('id-ID');

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function formatBytes(bytes: number | null): string | null {
  if (bytes == null || !Number.isFinite(bytes)) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestampWib(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function statusBadge(status: OcrLogRow['status']) {
  if (status === 'success') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
        <IconCheck size={12} stroke={2} /> Berhasil
      </span>
    );
  }
  if (status === 'timeout') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        <IconClock size={12} stroke={2} /> Timeout
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
      <IconAlertCircle size={12} stroke={2} /> Error
    </span>
  );
}

export function OcrLogsPanel({ refreshTrigger = 0 }: OcrLogsPanelProps) {
  const [logs, setLogs] = useState<OcrLogRow[]>([]);
  const [summary, setSummary] = useState<OcrLogSummary>({
    total: 0,
    success: 0,
    timeout: 0,
    error: 0,
    avgDurationMs: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'timeout' | 'error'>('all');
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | 'scan' | 'test_connection'>('all');
  const [clearing, setClearing] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const hasActiveFilter = statusFilter !== 'all' || eventTypeFilter !== 'all';

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: '50',
        status: statusFilter,
        eventType: eventTypeFilter,
      });
      const res = await fetchApi(`/api/admin/ocr-logs?${params.toString()}`, { method: 'GET' });
      const json = (await res.json().catch(() => ({}))) as {
        data?: OcrLogRow[];
        summary?: OcrLogSummary;
        error?: string;
      };
      if (!res.ok || !Array.isArray(json.data)) {
        throw new Error(json.error || `Gagal memuat log OCR (HTTP ${res.status}).`);
      }
      setLogs(json.data);
      setSummary(
        json.summary ?? {
          total: json.data.length,
          success: 0,
          timeout: 0,
          error: 0,
          avgDurationMs: 0,
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat log OCR.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, eventTypeFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshTrigger]);

  const handleClearOldLogs = async () => {
    setClearing(true);
    try {
      const res = await fetchApi('/api/admin/ocr-logs?scope=older_30d', { method: 'DELETE' });
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Gagal menghapus log lama.');
      }
      toast.success(json.message || 'Log OCR lama berhasil dibersihkan.');
      setShowClearConfirm(false);
      await loadLogs();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus log OCR.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <section
      aria-labelledby="ocr-logs-heading"
      className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 dark:border-neutral-800 dark:bg-neutral-900"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
            <IconActivity size={19} stroke={1.75} />
          </span>
          <div>
            <h2 id="ocr-logs-heading" className="text-base font-bold text-neutral-900 dark:text-white">
              Log Aktivitas &amp; Diagnostik OCR
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Menampilkan 50 eksekusi terbaru (tanpa API Key atau isi foto nota).
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<IconRefresh size={15} stroke={1.75} className={loading ? 'animate-spin' : ''} />}
            disabled={loading}
            onClick={() => void loadLogs()}
          >
            Muat Ulang
          </Button>
          <Button
            type="button"
            variant="subtle"
            size="sm"
            leftIcon={<IconTrash size={15} stroke={1.75} />}
            disabled={clearing || loading}
            onClick={() => setShowClearConfirm(true)}
            className="hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/30 dark:hover:text-rose-300"
          >
            Bersihkan &gt;30 Hari
          </Button>
        </div>
      </div>

      {/* Summary & Filters */}
      <div className="flex flex-col gap-3 border-y border-neutral-200/80 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          <span className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-semibold text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
            Total: {summary.total}
          </span>
          <span className="rounded-lg border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300">
            Berhasil: {summary.success}
          </span>
          <span className="rounded-lg border border-amber-200/80 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300">
            Timeout: {summary.timeout}
          </span>
          <span className="rounded-lg border border-rose-200/80 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300">
            Error: {summary.error}
          </span>
          {summary.total > 0 && (
            <span className="rounded-lg border border-sky-200/80 bg-sky-50 px-2.5 py-1 font-semibold text-sky-800 dark:border-sky-900/50 dark:bg-sky-950/50 dark:text-sky-300">
              Rata-rata: {formatDuration(summary.avgDurationMs)}
            </span>
          )}
        </div>

        <search className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <select
              aria-label="Filter status log OCR"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'success' | 'timeout' | 'error')
              }
              className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 min-w-[140px] appearance-none rounded-xl border border-neutral-300 bg-white py-2 pr-8 pl-3 text-xs font-medium text-neutral-800 transition focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
            >
              <option value="all">Semua Status</option>
              <option value="success">Berhasil</option>
              <option value="timeout">Timeout</option>
              <option value="error">Error</option>
            </select>
            <IconChevronDown
              size={14}
              stroke={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-neutral-500 dark:text-neutral-400"
            />
          </div>

          <div className="relative">
            <select
              aria-label="Filter jenis aktivitas OCR"
              value={eventTypeFilter}
              onChange={(e) =>
                setEventTypeFilter(e.target.value as 'all' | 'scan' | 'test_connection')
              }
              className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 min-w-[136px] appearance-none rounded-xl border border-neutral-300 bg-white py-2 pr-8 pl-3 text-xs font-medium text-neutral-800 transition focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
            >
              <option value="all">Semua Jenis</option>
              <option value="scan">Scan Nota</option>
              <option value="test_connection">Tes Koneksi</option>
            </select>
            <IconChevronDown
              size={14}
              stroke={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-neutral-500 dark:text-neutral-400"
            />
          </div>
        </search>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200"
        >
          <IconAlertCircle size={16} stroke={1.75} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5" aria-busy="true" aria-label="Memuat log OCR">
          <div className="h-[72px] animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-[72px] animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-[72px] animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 p-8 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
          <p>
            Belum ada log OCR yang cocok dengan filter saat ini. Coba lakukan{' '}
            <strong>Tes Koneksi Key</strong> atau <strong>Scan Nota (OCR)</strong>.
          </p>
          {hasActiveFilter && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => {
                setStatusFilter('all');
                setEventTypeFilter('all');
              }}
            >
              Reset Filter
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {logs.map((row) => {
            const sizeText = formatBytes(row.total_bytes);
            const hasDetails = Boolean(row.error_message || row.error_code);
            const meta = row.meta ?? {};
            const thinkingLevel =
              typeof meta.thinkingLevel === 'string' ? meta.thinkingLevel : null;
            const thinkingBudget =
              typeof meta.thinkingBudget === 'number' ? meta.thinkingBudget : null;
            const thoughtsTokens =
              typeof meta.thoughtsTokenCount === 'number' ? meta.thoughtsTokenCount : null;
            const outputTokens =
              typeof meta.candidatesTokenCount === 'number' ? meta.candidatesTokenCount : null;
            const thinkingFallback = meta.thinkingFallback === true;

            const accentBorder =
              row.status === 'success'
                ? 'border-l-emerald-500'
                : row.status === 'timeout'
                  ? 'border-l-amber-500'
                  : 'border-l-rose-500';

            return (
              <div
                key={row.id}
                className={`space-y-2 rounded-xl border border-l-[3px] border-neutral-200 bg-neutral-50/40 p-3.5 text-xs transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950/50 dark:hover:bg-neutral-800/30 ${accentBorder}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {statusBadge(row.status)}
                    <span className="rounded-md bg-neutral-200/70 px-2 py-0.5 font-semibold text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200">
                      {row.event_type === 'scan'
                        ? `Scan Nota${row.mode ? ` (${row.mode === 'accurate' ? 'Teliti' : 'Standar'})` : ''}`
                        : 'Tes Koneksi'}
                    </span>
                    <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                      {row.model_used}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                    <span className="font-bold text-neutral-800 dark:text-neutral-100">
                      {formatDuration(row.duration_ms)}
                    </span>
                    {row.http_status != null && (
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        HTTP {row.http_status}
                        {row.upstream_status != null && row.upstream_status !== row.http_status
                          ? ` (API ${row.upstream_status})`
                          : ''}
                      </span>
                    )}
                    <span>{formatTimestampWib(row.created_at)} WIB</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                  <span>
                    Oleh: <strong className="font-medium text-neutral-800 dark:text-neutral-200">{row.user_label}</strong>
                  </span>
                  {row.event_type === 'scan' && row.image_count != null && (
                    <span className="tabular-nums">
                      {row.image_count} foto{sizeText ? ` · ${sizeText}` : ''}
                    </span>
                  )}
                  {row.item_count != null && (
                    <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {row.item_count} item terbaca
                    </span>
                  )}
                  {(thinkingLevel || thinkingBudget != null) && (
                    <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                      think: {thinkingLevel ?? `${NUMBER_FMT.format(thinkingBudget ?? 0)} tok`}
                      {thinkingFallback ? ' (fallback)' : ''}
                    </span>
                  )}
                  {(thoughtsTokens != null || outputTokens != null) && (
                    <span className="font-mono text-[11px] tabular-nums text-neutral-600 dark:text-neutral-400">
                      {outputTokens != null ? `out ${NUMBER_FMT.format(outputTokens)}` : ''}
                      {outputTokens != null && thoughtsTokens != null ? ' · ' : ''}
                      {thoughtsTokens != null ? `reason ${NUMBER_FMT.format(thoughtsTokens)}` : ''} tok
                    </span>
                  )}
                  {row.error_code && (
                    <span className="rounded bg-neutral-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200">
                      {row.error_code}
                    </span>
                  )}
                </div>

                {hasDetails && row.error_message && (
                  <p className="rounded-lg border border-rose-200/70 bg-rose-50/80 px-3 py-2 font-mono text-[11px] break-words text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/35 dark:text-rose-200">
                    {row.error_message}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        isOpen={showClearConfirm}
        title="Bersihkan Log OCR Lama?"
        message="Seluruh log OCR yang lebih tua dari 30 hari akan dihapus permanen."
        confirmLabel="Ya, Bersihkan"
        cancelLabel="Batal"
        isLoading={clearing}
        danger
        onConfirm={() => void handleClearOldLogs()}
        onCancel={() => setShowClearConfirm(false)}
      />
    </section>
  );
}
