import { retryWithBackoff, isAuthError } from './retry';

export interface ApiError {
  message: string;
  details?: string;
}

const NETWORK_ERROR_MESSAGE = 'Error koneksi jaringan. Silakan periksa koneksi internet Anda.';

function isNetworkErrorMessage(message: string): boolean {
  return (
    message.includes('Failed to fetch') ||
    message.includes('FetchError') ||
    message.includes('Network request failed')
  );
}

function normalizeErrorMessage(message: string): string {
  return isNetworkErrorMessage(message) ? NETWORK_ERROR_MESSAGE : message;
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
        if (res.error && isNetworkErrorMessage(msg)) {
          throw res.error;
        }
        return res;
      });
    }
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : (err as any)?.message || String(err);
    const errorName = err instanceof Error ? err.name : (err as any)?.name || 'Error';

    return { data: null, error: createError(normalizeErrorMessage(rawMessage), errorName) };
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
              error: createError(
                normalizeErrorMessage(retryResult.error.message || ''),
                retryResult.error.name,
              ),
            };
          }
          return { data: retryResult.data as T, error: null };
        }
      } catch (e) {
        console.error('Failed to ensure session:', e);
      }
    }

    // Non-auth error or refresh failed - return the original error
    return {
      data: null,
      error: createError(normalizeErrorMessage(result.error.message || ''), result.error.name),
    };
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

export async function safeSupabaseQuery<T>(
  operation: () => PromiseLike<{ data: unknown; error: unknown }>,
  options?: { isMutation?: boolean },
): Promise<{ data: T | null; error: ApiError | null }> {
  return safeQuery<T>(async () => {
    const result = await operation();
    return { data: result.data as T | null, error: result.error as Error | null };
  }, options);
}

export async function safeSupabaseMutation<T>(
  operation: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ data: T | null; error: ApiError | null }> {
  return safeSupabaseQuery<T>(operation, { isMutation: true });
}

export async function safeSupabaseVoidMutation(
  operation: () => PromiseLike<{ error: unknown }>,
): Promise<{ data: void | null; error: ApiError | null }> {
  return safeQuery<void>(
    async () => {
      const result = await operation();
      return { data: undefined, error: result.error as Error | null };
    },
    { isMutation: true },
  );
}

export function getPagination(
  options?: { page?: number; limit?: number },
  defaultLimit = 20,
  maxLimit = 100,
) {
  const page = Math.max(1, options?.page || 1);
  const limit = Math.min(maxLimit, Math.max(1, options?.limit || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

export interface TransactionDateFilters {
  startDate?: string;
  endDate?: string;
  gudangId?: string;
  shiftId?: string;
}

export function applyTransactionFilters<T>(query: T, options?: TransactionDateFilters): T {
  let q = query as {
    gte: (col: string, val: string) => typeof q;
    lte: (col: string, val: string) => typeof q;
    eq: (col: string, val: string) => typeof q;
  };
  if (options?.startDate) {
    q = q.gte('tanggal', options.startDate);
  }
  if (options?.endDate) {
    q = q.lte('tanggal', options.endDate);
  }
  if (options?.gudangId) {
    q = q.eq('gudang_id', options.gudangId);
  }
  if (options?.shiftId) {
    q = q.eq('shift_id', options.shiftId);
  }
  return q as unknown as T;
}

export async function executePagedSupabaseList<T = any>(
  query: PromiseLike<{ data: unknown; count: number | null; error: unknown }>,
): Promise<{ data: T[] | null; total: number; error: { message: string } | null }> {
  const result = await safeQuery<{ data: T[]; count: number | null }>(async () => {
    const res = await query;
    return {
      data: { data: res.data as T[], count: res.count },
      error: res.error as Error | null,
    };
  });

  if (result.error) {
    return { data: null, total: 0, error: { message: result.error.message } };
  }

  return { data: result.data?.data || [], total: result.data?.count || 0, error: null };
}

export async function executeHeadCount(
  query: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<{ data: number; error: { message: string } | null }> {
  const { count, error } = await query;
  if (error) {
    return { data: 0, error: { message: (error as { message: string }).message } };
  }
  return { data: count ?? 0, error: null };
}

export async function fetchWithAbortTimeout<T>(
  externalSignal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs = 10000,
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
