import { toast } from 'sonner';

export interface DownloadOrShareOptions {
  successMessage?: string;
  successAction?: {
    label: string;
    onClick: () => void | Promise<void>;
  };
  duration?: number;
}

/**
 * Downloads a file silently or triggers the native OS Share Sheet if supported.
 * @param fetchUrl The API endpoint to fetch the file from (e.g. '/api/export/...')
 * @param filename The desired filename including extension
 * @param shareTitle Title for the OS Share Sheet
 * @param mimeType Optional MIME type (defaults to 'application/pdf')
 * @param options Optional single-toast customization (e.g. success message, action button, duration)
 */
function resolveSafeSameOriginUrl(fetchUrl: string): string | null {
  const trimmed = fetchUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.origin === window.location.origin
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const downloadOrShareFile = async (
  fetchUrl: string,
  filename: string,
  shareTitle: string,
  mimeType: string = 'application/pdf',
  options?: DownloadOrShareOptions,
) => {
  const toastId = toast.loading('Mempersiapkan dokumen...');
  try {
    const safeUrl = resolveSafeSameOriginUrl(fetchUrl);
    if (!safeUrl) {
      throw new Error('URL dokumen tidak valid');
    }
    const response = await fetch(safeUrl);
    if (!response.ok) {
      const errorMsg = await response.text();
      throw new Error(errorMsg || 'Gagal memuat file');
    }

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);

    const isTouchDevice =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    let shared = false;

    // Attempt Web Share API on touch devices via feature detection
    if (
      isTouchDevice &&
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      typeof navigator.share === 'function'
    ) {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        try {
          toast.dismiss(toastId);
          await navigator.share({
            files: [file],
            title: shareTitle,
          });
          shared = true;
        } catch (shareError: unknown) {
          const shareErrName = shareError instanceof Error ? shareError.name : '';
          if (shareErrName === 'AbortError') {
            URL.revokeObjectURL(blobUrl);
            return false;
          }
          // Non-abort errors (e.g. NotAllowedError after async save/render) fall back cleanly to download
          console.warn('Web Share unavailable, falling back to download:', shareError);
        }
      }
    }

    // Fallback: Silent download via <a> tag
    if (!shared) {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }

    const toastMessage = options?.successMessage ?? 'Dokumen berhasil diunduh';
    const hasCustomToast = Boolean(options?.successMessage || options?.successAction);

    if (!shared || hasCustomToast) {
      toast.success(toastMessage, {
        ...(shared ? {} : { id: toastId }),
        ...(options?.duration !== undefined ? { duration: options.duration } : {}),
        ...(options?.successAction ? { action: options.successAction } : {}),
      });
    }

    // Cleanup blob URL after a short delay
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    return true;
  } catch (error: unknown) {
    const errName = error instanceof Error ? error.name : '';
    if (errName !== 'AbortError') {
      console.error('Error sharing/downloading PDF:', error);
      const errMsg = error instanceof Error ? error.message : '';
      toast.error(errMsg || 'Terjadi kesalahan saat memproses dokumen.', { id: toastId });
    } else {
      toast.dismiss(toastId); // User canceled share
    }
    return false;
  }
};
