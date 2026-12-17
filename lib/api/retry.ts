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
