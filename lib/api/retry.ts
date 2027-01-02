const MAX_RETRY = 3;
const RETRY_DELAY = 1000;

export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  retries = MAX_RETRY,
  delay = RETRY_DELAY,
): Promise<T> {
  let lastError: Error | null = null;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : (error as any)?.message || String(error);
      lastError = error instanceof Error ? error : new Error(errorMessage);
      if (i < retries - 1) {
        await new Promise((resolve) => setTimeout(resolve, delay * (i + 1)));
      }
    }
  }
  throw lastError;
}

export function isAuthError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { name?: string; message?: string; code?: string; status?: number };
  const name = (err.name || '').toLowerCase();
  const message = (err.message || '').toLowerCase();
  const code = (err.code || '').toLowerCase();
  return (
    err.status === 401 ||
    code === 'pgrst301' ||
    code === 'pgrst302' ||
    name.includes('session') ||
    name.includes('token') ||
    name.includes('jwt') ||
    name.includes('auth') ||
    message.includes('session') ||
    message.includes('token') ||
    message.includes('jwt') ||
    message.includes('jws') ||
    message.includes('unauthorized')
  );
}

const DEFINITIVE_SESSION_ERROR_CODES = new Set([
  'refresh_token_not_found',
  'refresh_token_already_used',
  'invalid_grant',
  'session_not_found',
  'session_expired',
  'user_not_found',
  'user_banned',
]);

/**
 * Bedakan error sesi yang definitif (token memang ditolak/hangus oleh Supabase Auth)
 * dari error transient (jaringan baru bangun dari sleep, timeout, abort, 5xx).
 * Hanya error definitif yang boleh mengosongkan user/profile di auth store.
 */
export function isDefinitiveSessionError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { name?: string; message?: string; code?: string; status?: number };
  const name = err.name || '';
  const status = typeof err.status === 'number' ? err.status : undefined;
  const code = (err.code || '').toLowerCase();
  const message = (err.message || '').toLowerCase();

  // Error jaringan / retryable / 5xx pasti transient
  if (
    name === 'AuthRetryableFetchError' ||
    name === 'AbortError' ||
    status === 0 ||
    (status !== undefined && status >= 500) ||
    message.includes('failed to fetch') ||
    message.includes('fetcherror') ||
    message.includes('network request failed') ||
    message.includes('networkerror') ||
    message.includes('timed out') ||
    message.includes('timeout') ||
    message.includes('aborted')
  ) {
    return false;
  }

  // Error definitif dari Supabase Auth API (400/401/403 dengan code spesifik)
  if (
    (status === 400 || status === 401 || status === 403) &&
    code &&
    DEFINITIVE_SESSION_ERROR_CODES.has(code)
  ) {
    return true;
  }

  if (code && DEFINITIVE_SESSION_ERROR_CODES.has(code)) {
    return true;
  }

  // Fallback pesan eksplisit bila SDK tidak menyertakan `code`
  return (
    message.includes('invalid refresh token') ||
    message.includes('refresh token not found') ||
    message.includes('refresh token already used') ||
    message.includes('session from session_id claim in jwt does not exist') ||
    message.includes('invalid_grant')
  );
}
