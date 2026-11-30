'use client';

import React, { useId, useState } from 'react';
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconHome,
  IconRefresh,
  IconWifiOff,
} from '@tabler/icons-react';

import { Button } from '@/components/ui/Button/Button';
import { Card } from '@/components/ui/Card/Card';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  copyTextToClipboard,
  executeSmartRecovery,
  formatErrorDiagnostics,
  type ErrorLike,
} from '@/lib/utils/errorRecovery';

export interface ErrorFallbackProps {
  error?: ErrorLike | null;
  onReset?: () => void;
  title?: string;
  description?: string;
  homeHref?: string;
  fullScreen?: boolean;
}

/**
 * Komponen UI error terpadu untuk seluruh Next.js error routes dan React ErrorBoundary.
 */
export function ErrorFallback({
  error,
  onReset,
  title = 'Halaman Gagal Dimuat',
  description = 'Terjadi kendala saat memuat halaman ini. Silakan coba lagi atau kembali ke beranda.',
  homeHref = '/dashboard',
  fullScreen = false,
}: ErrorFallbackProps) {
  const isOnline = useNetworkStatus();
  const [showDetails, setShowDetails] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [copied, setCopied] = useState(false);
  const detailsId = useId();

  const resolvedTitle = isOnline ? title : 'Koneksi Internet Terputus';
  const resolvedDescription = isOnline
    ? description
    : 'Perangkat Anda sedang offline sehingga halaman ini tidak dapat dimuat. Periksa koneksi Wi-Fi atau data seluler, lalu coba lagi.';

  const handleRetry = () => {
    setIsRetrying(true);
    const outcome = executeSmartRecovery({
      error,
      onReset,
      isOnline,
    });
    if (outcome === 'reset') {
      // Kembalikan state tombol bila reset tidak langsung me-unmount boundary
      setTimeout(() => setIsRetrying(false), 300);
    }
  };

  const handleCopyDiagnostics = async () => {
    const payload = formatErrorDiagnostics({ error, isOnline });
    const ok = await copyTextToClipboard(payload);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const hasTechnicalDetails = Boolean(error?.message || error?.name || error?.digest || error?.stack);

  return (
    <div
      className={
        fullScreen
          ? 'flex min-h-screen items-center justify-center bg-neutral-50 p-4 sm:p-6 dark:bg-neutral-950'
          : 'flex min-h-[65vh] items-center justify-center p-4 sm:p-6'
      }
    >
      <Card
        variant="outlined"
        padding="none"
        role="alert"
        aria-live="polite"
        className="shadow-card w-full max-w-md rounded-2xl p-6 text-center sm:p-8"
      >
        <div
          className={
            isOnline
              ? 'mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-950/40 dark:text-rose-400 dark:ring-rose-900/50'
              : 'mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:ring-amber-900/50'
          }
        >
          {isOnline ? (
            <IconAlertTriangle size={28} stroke={1.8} aria-hidden="true" />
          ) : (
            <IconWifiOff size={28} stroke={1.8} aria-hidden="true" />
          )}
        </div>

        <h1 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
          {resolvedTitle}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
          {resolvedDescription}
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-center">
          <Button
            type="button"
            variant="primary"
            loading={isRetrying}
            onClick={handleRetry}
            leftIcon={<IconRefresh size={18} aria-hidden="true" />}
            className="w-full sm:w-auto"
          >
            {isRetrying ? 'Memuat Ulang...' : 'Coba Lagi'}
          </Button>

          <a
            href={homeHref}
            className="focus-visible:ring-brand-500 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-neutral-200 bg-white px-4 py-2.5 text-base font-medium text-neutral-900 transition-all duration-200 hover:bg-neutral-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:w-auto dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:ring-offset-neutral-900"
          >
            <IconHome size={18} aria-hidden="true" />
            Kembali ke Beranda
          </a>
        </div>

        {hasTechnicalDetails && (
          <div className="mt-6 border-t border-neutral-100 pt-4 dark:border-neutral-800">
            <button
              type="button"
              aria-expanded={showDetails}
              aria-controls={detailsId}
              onClick={() => setShowDetails((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500 transition-colors hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200"
            >
              <span>{showDetails ? 'Sembunyikan Detail Teknis' : 'Tampilkan Detail Teknis'}</span>
              {showDetails ? (
                <IconChevronUp size={14} aria-hidden="true" />
              ) : (
                <IconChevronDown size={14} aria-hidden="true" />
              )}
            </button>

            {showDetails && (
              <div
                id={detailsId}
                className="mt-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-left dark:border-neutral-800 dark:bg-neutral-950"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Info Diagnostik
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyDiagnostics}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    {copied ? (
                      <>
                        <IconCheck size={13} className="text-teal-600 dark:text-teal-400" aria-hidden="true" />
                        <span>Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <IconCopy size={13} aria-hidden="true" />
                        <span>Salin Info Error</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="max-h-40 overflow-auto font-mono text-xs text-neutral-700 dark:text-neutral-300">
                  <p className="font-semibold text-rose-600 dark:text-rose-400">
                    {error?.name || 'Error'}: {error?.message || 'Unknown error'}
                  </p>
                  {error?.digest && (
                    <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                      Digest: {error.digest}
                    </p>
                  )}
                  {error?.stack && (
                    <pre className="mt-2 text-[11px] leading-relaxed whitespace-pre-wrap text-neutral-500 dark:text-neutral-400">
                      {error.stack}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

export default ErrorFallback;
