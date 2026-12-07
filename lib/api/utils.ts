import { retryWithBackoff, isAuthError } from './retry';

export interface ApiError {
  message: string;
  details?: string;
}

export function createError(message: string, details?: string): ApiError {
  return { message, details: details || message };
}

let refreshPromise: Promise<boolean> | null = null;
function ensureSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  // Assign synchronously before dynamic import so concurrent callers in the same tick share one refresh
  refreshPromise = (async () => {
    const { useAuthStore } = await import('@/lib/auth');
    return await useAuthStore.getState().refreshSession();
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function safeQuery<T>(
  operation: () => Promise<{ data: T | null; error: Error | null }>,
  options?: { isMutation?: boolean },
): Promise<{ data: T | null; error: ApiError | null }> {
  let result: { data: T | null; error: Error | null };

  try {
    if (options?.isMutation) {
      result = await operation();
    } else {
      result = await retryWithBackoff(async () => {
        const res = await operation();
        const msg = res.error?.message || '';
        if (
          res.error &&
          (msg.includes('Failed to fetch') ||
            msg.includes('FetchError') ||
            msg.includes('Network request failed'))
        ) {
          throw res.error;
        }
        return res;
      });
    }
  } catch (err) {
    let errorMessage = err instanceof Error ? err.message : (err as any)?.message || String(err);
    const errorName = err instanceof Error ? err.name : (err as any)?.name || 'Error';
    
    if (errorMessage.includes('Failed to fetch') || errorMessage.includes('FetchError') || errorMessage.includes('Network request failed')) {
      errorMessage = 'Error koneksi jaringan. Silakan periksa koneksi internet Anda.';
    }
    
    return { data: null, error: createError(errorMessage, errorName) };
  }

  // Check if operation returned an error (e.g., auth error, 400, etc.)
  if (result.error) {
    if (isAuthError(result.error)) {
      try {
        const refreshed = await ensureSession();
        if (refreshed) {
          const retryResult = await operation();
          if (retryResult.error) {
            return {
              data: null,
              error: createError(retryResult.error.message, retryResult.error.name),
            };
          }
          return { data: retryResult.data as T, error: null };
        }
      } catch (e) {
        console.error('Failed to ensure session:', e);
      }
    }

    // Non-auth error or refresh failed - return the original error
    return { data: null, error: createError(result.error.message, result.error.name) };
  }

  // Success
  return { data: result.data as T, error: null };
}

export { generateIdempotencyKey } from '@/lib/utils';

export function unwrapApiResult<T>(res: { data: T | null; error: ApiError | { message: string } | null }): T {
  if (res.error) {
    throw new Error(res.error.message || 'Terjadi kesalahan saat memuat data');
  }
  return res.data as T;
}
