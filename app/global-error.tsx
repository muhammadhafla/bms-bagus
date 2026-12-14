'use client';

import './globals.css';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import {
  copyTextToClipboard,
  executeSmartRecovery,
  formatErrorDiagnostics,
} from '@/lib/utils/errorRecovery';

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

/**
 * Fallback level tertinggi saat RootLayout sendiri mengalami kegagalan.
 * Sengaja dibuat mandiri tanpa bergantung pada provider atau komponen UI yang memakai hook konteks.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [copied, setCopied] = useState(false);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => navigator.onLine,
    () => true,
  );
  const detailsId = useId();

  useEffect(() => {
    console.error('[GlobalError] Uncaught root error:', error);
  }, [error]);

  useEffect(() => {
    let savedTheme: string | null = null;
    try {
      savedTheme = localStorage.getItem('theme');
    } catch {
      // Abaikan bila storage diblokir
    }
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const savedOverride = savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : null;
    const resolvedTheme = savedOverride ?? (prefersDark ? 'dark' : 'light');
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(resolvedTheme);
    document
      .querySelector('meta[name="color-scheme"]')
      ?.setAttribute('content', savedOverride ?? 'light dark');
  }, []);

  const title = isOnline ? 'Terjadi Kesalahan Sistem' : 'Koneksi Internet Terputus';
  const description = isOnline
    ? 'Aplikasi mengalami kendala tak terduga saat memuat layout utama. Silakan coba lagi atau kembali ke beranda.'
    : 'Perangkat Anda sedang offline sehingga aplikasi tidak dapat dimuat. Periksa koneksi Wi-Fi atau data seluler, lalu coba lagi.';

  const handleRetry = () => {
    setIsRetrying(true);
    const outcome = executeSmartRecovery({
      error,
      onReset: reset,
      isOnline,
    });
    if (outcome === 'reset') {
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
    <html lang="id">
      <head>
        <meta name="color-scheme" content="light dark" />
      </head>
      <body className="flex min-h-screen items-center justify-center bg-neutral-50 p-4 text-neutral-900 antialiased sm:p-6 dark:bg-neutral-950 dark:text-neutral-100">
        <div
          role="alert"
          aria-live="polite"
          className="shadow-card w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 text-center sm:p-8 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div
            className={
              isOnline
                ? 'mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-950/40 dark:text-rose-400 dark:ring-rose-900/50'
                : 'mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:ring-amber-900/50'
            }
          >
            {isOnline ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="2" y1="2" x2="22" y2="22" />
                <path d="M8.5 16.5a5 5 0 0 1 7 0" />
                <path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
                <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
                <path d="M16.85 11.25a10 10 0 0 1 2.22 1.68" />
                <path d="M5 12.85a10 10 0 0 1 5.17-2.69" />
                <line x1="12" y1="20" x2="12.01" y2="20" />
              </svg>
            )}
          </div>

          <h1 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
            {title}
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            {description}
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-center">
            <button
              type="button"
              disabled={isRetrying}
              onClick={handleRetry}
              className="from-accent-orange-500 to-accent-orange-600 shadow-orange hover:shadow-orange-lg hover:from-accent-orange-600 hover:to-accent-orange-700 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r px-4 py-2.5 text-base font-medium text-white transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={isRetrying ? 'animate-spin' : ''}
                aria-hidden="true"
              >
                <path d="M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4" />
                <path d="M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4" />
              </svg>
              <span>{isRetrying ? 'Memuat Ulang...' : 'Coba Lagi'}</span>
            </button>

            <a
              href="/dashboard"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-neutral-200 bg-white px-4 py-2.5 text-base font-medium text-neutral-900 transition-all duration-200 hover:bg-neutral-50 sm:w-auto dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12l-2 0l9 -9l9 9l-2 0" />
                <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7" />
                <path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6" />
              </svg>
              <span>Kembali ke Beranda</span>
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
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={showDetails ? 'rotate-180 transition-transform' : 'transition-transform'}
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6l6 -6" />
                </svg>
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
                      {copied ? 'Tersalin!' : 'Salin Info Error'}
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
        </div>
      </body>
    </html>
  );
}
