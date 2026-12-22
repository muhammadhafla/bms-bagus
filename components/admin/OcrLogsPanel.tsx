'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconActivity,
  IconAlertCircle,
  IconCheck,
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
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        <IconCheck size={12} /> Berhasil
      </span>
    );
  }
  if (status === 'timeout') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        <IconClock size={12} /> Timeout
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
      <IconAlertCircle size={12} /> Error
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
      className="space-y-4 rounded-3xl border border-white/40 bg-white/75 p-5 shadow-sm backdrop-blur-xl sm:p-6 dark:border-white/10 dark:bg-neutral-900/65"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
            <IconActivity size={19} stroke={1.8} />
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

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<IconRefresh size={15} className={loading ? 'animate-spin' : ''} />}
            disabled={loading}
            onClick={() => void loadLogs()}
          >
            Muat Ulang
          </Button>
          <Button
            type="button"
            variant="subtle"
            size="sm"
            leftIcon={<IconTrash size={15} />}
            disabled={clearing || loading}
            onClick={() => setShowClearConfirm(true)}
          >
            Bersihkan &gt;30 Hari
          </Button>
        </div>
      </div>

      {/* Summary & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg bg-neutral-100 px-2.5 py-1 font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
            Total: {summary.total}
          </span>
          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            Berhasil: {summary.success}
          </span>
          <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            Timeout: {summary.timeout}
          </span>
          <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
            Error: {summary.error}
          </span>
          {summary.total > 0 && (
            <span className="rounded-lg bg-sky-50 px-2.5 py-1 font-semibold text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
              Rata-rata: {formatDuration(summary.avgDurationMs)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter status log OCR"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'success' | 'timeout' | 'error')
            }
            className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
          >
            <option value="all">Semua Status</option>
            <option value="success">Berhasil</option>
            <option value="timeout">Timeout</option>
            <option value="error">Error</option>
          </select>

          <select
            aria-label="Filter jenis aktivitas OCR"
            value={eventTypeFilter}
            onChange={(e) =>
              setEventTypeFilter(e.target.value as 'all' | 'scan' | 'test_connection')
            }
            className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
          >
            <option value="all">Semua Jenis</option>
            <option value="scan">Scan Nota</option>
            <option value="test_connection">Tes Koneksi</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
          <IconAlertCircle size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          <div className="h-14 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
          <div className="h-14 animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 p-8 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
          Belum ada log OCR yang cocok dengan filter saat ini. Coba lakukan{' '}
          <strong>Tes Koneksi Key</strong> atau <strong>Scan Nota (OCR)</strong>.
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

            return (
              <div
                key={row.id}
                className="space-y-1.5 rounded-2xl border border-neutral-200 bg-white/90 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-950/70"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {statusBadge(row.status)}
                    <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                      {row.event_type === 'scan'
                        ? `Scan Nota${row.mode ? ` (${row.mode === 'accurate' ? 'Teliti' : 'Standar'})` : ''}`
                        : 'Tes Koneksi'}
                    </span>
                    <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-100">
                      {row.model_used}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span className="font-semibold tabular-nums text-neutral-700 dark:text-neutral-200">
                      {formatDuration(row.duration_ms)}
                    </span>
                    {row.http_status != null && (
                      <span>
                        HTTP {row.http_status}
                        {row.upstream_status != null && row.upstream_status !== row.http_status
                          ? ` (API ${row.upstream_status})`
                          : ''}
                      </span>
                    )}
                    <span>{formatTimestampWib(row.created_at)} WIB</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>Oleh: {row.user_label}</span>
                  {row.event_type === 'scan' && row.image_count != null && (
                    <span>
                      {row.image_count} foto{sizeText ? ` · ${sizeText}` : ''}
                    </span>
                  )}
                  {row.item_count != null && (
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      {row.item_count} item terbaca
                    </span>
                  )}
                  {(thinkingLevel || thinkingBudget != null) && (
                    <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                      think:{' '}
                      {thinkingLevel ?? `${thinkingBudget} tok`}
                      {thinkingFallback ? ' (fallback)' : ''}
                    </span>
                  )}
                  {(thoughtsTokens != null || outputTokens != null) && (
                    <span className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                      {outputTokens != null ? `out ${outputTokens}` : ''}
                      {outputTokens != null && thoughtsTokens != null ? ' · ' : ''}
                      {thoughtsTokens != null ? `reason ${thoughtsTokens}` : ''} tok
                    </span>
                  )}
                  {row.error_code && (
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      {row.error_code}
                    </span>
                  )}
                </div>

                {hasDetails && row.error_message && (
                  <p className="rounded-xl bg-rose-50/80 px-2.5 py-1.5 font-mono text-[11px] break-words text-rose-800 dark:bg-rose-950/35 dark:text-rose-200">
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
