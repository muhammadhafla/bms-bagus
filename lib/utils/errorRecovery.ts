export const RETRY_STORAGE_PREFIX = 'bms_err_retry:';
export const RETRY_WINDOW_MS = 15_000;

export interface ErrorLike {
  name?: string;
  message?: string;
  stack?: string;
  digest?: string;
}

interface RetryRecord {
  ts: number;
  sig: string;
}

/**
 * Mendeteksi apakah error disebabkan kegagalan memuat chunk/modul dinamis (mis. setelah deploy baru).
 */
export function isChunkLoadError(error?: ErrorLike | null): boolean {
  if (!error) return false;
  if (error.name === 'ChunkLoadError') return true;
  const msg = error.message ?? '';
  return /loading chunk|chunkloaderror|failed to fetch dynamically imported module|importing a module script failed/i.test(
    msg,
  );
}

function getSafePathname(pathname?: string): string {
  if (pathname) return pathname;
  if (typeof window !== 'undefined' && window.location?.pathname) {
    return window.location.pathname;
  }
  return '/';
}

export function getRetryStorageKey(pathname?: string): string {
  return `${RETRY_STORAGE_PREFIX}${getSafePathname(pathname)}`;
}

export function buildErrorSignature(error?: ErrorLike | null): string {
  return `${error?.name || 'Error'}:${error?.message || 'unknown'}`;
}

/**
 * Menentukan apakah aksi "Coba Lagi" harus langsung melakukan hard reload browser
 * alih-alih soft reset komponen.
 */
export function shouldForceReload(error?: ErrorLike | null, pathname?: string): boolean {
  if (isChunkLoadError(error)) {
    return true;
  }

  if (typeof window === 'undefined' || !window.sessionStorage) {
    return false;
  }

  try {
    const raw = window.sessionStorage.getItem(getRetryStorageKey(pathname));
    if (!raw) return false;

    const parsed = JSON.parse(raw) as Partial<RetryRecord>;
    if (typeof parsed.ts !== 'number' || typeof parsed.sig !== 'string') {
      return false;
    }

    const withinWindow = Date.now() - parsed.ts < RETRY_WINDOW_MS;
    return withinWindow && parsed.sig === buildErrorSignature(error);
  } catch {
    return false;
  }
}

/**
 * Mencatat percobaan soft reset ke sessionStorage agar klik kedua saat error berulang
 * otomatis ditingkatkan menjadi hard reload.
 */
export function recordSoftRetry(error?: ErrorLike | null, pathname?: string): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;

  try {
    const record: RetryRecord = {
      ts: Date.now(),
      sig: buildErrorSignature(error),
    };
    window.sessionStorage.setItem(getRetryStorageKey(pathname), JSON.stringify(record));
  } catch {
    // Abaikan jika sessionStorage diblokir (mis. mode private)
  }
}

export function clearRetryRecord(pathname?: string): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;

  try {
    window.sessionStorage.removeItem(getRetryStorageKey(pathname));
  } catch {
    // Abaikan error storage
  }
}

export interface SmartRecoveryOptions {
  error?: ErrorLike | null;
  onReset?: () => void;
  isOnline?: boolean;
  pathname?: string;
  onReload?: () => void;
}

/**
 * Menjalankan pemulihan cerdas: soft reset pada percobaan pertama,
 * atau hard reload saat offline, ChunkLoadError, tidak ada onReset, atau retry berulang.
 */
export function executeSmartRecovery({
  error,
  onReset,
  isOnline = true,
  pathname,
  onReload,
}: SmartRecoveryOptions): 'reloaded' | 'reset' {
  const triggerReload =
    onReload ??
    (() => {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    });

  if (!onReset || !isOnline || shouldForceReload(error, pathname)) {
    clearRetryRecord(pathname);
    triggerReload();
    return 'reloaded';
  }

  recordSoftRetry(error, pathname);
  onReset();
  return 'reset';
}

export interface DiagnosticsInput {
  error?: ErrorLike | null;
  url?: string;
  isOnline?: boolean;
  timestamp?: string;
}

/**
 * Memformat informasi diagnostik error menjadi teks rapi untuk disalin staf ke tim IT.
 */
export function formatErrorDiagnostics({
  error,
  url,
  isOnline = true,
  timestamp,
}: DiagnosticsInput): string {
  const safeUrl =
    url ?? (typeof window !== 'undefined' && window.location ? window.location.href : '-');
  const safeTime = timestamp ?? new Date().toISOString();
  const lines = [
    '=== Laporan Error BMS Bagus ===',
    `Waktu: ${safeTime}`,
    `Halaman: ${safeUrl}`,
    `Koneksi: ${isOnline ? 'Online' : 'Offline'}`,
    `Error: ${error?.name || 'Error'}: ${error?.message || 'Terjadi kesalahan tak terduga'}`,
  ];

  if (error?.digest) {
    lines.push(`Digest: ${error.digest}`);
  }
  if (error?.stack) {
    lines.push('', 'Stack Trace:', error.stack);
  }

  return lines.join('\n');
}

/**
 * Menyalin teks ke clipboard dengan fallback textarea untuk browser lama/konteks terbatas.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback execCommand
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
