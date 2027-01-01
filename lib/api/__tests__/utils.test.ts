import { describe, it, expect, vi, beforeEach } from 'vitest';

const { retryWithBackoffMock, isAuthErrorMock, refreshSessionMock } = vi.hoisted(() => ({
  retryWithBackoffMock: vi.fn(),
  isAuthErrorMock: vi.fn(),
  refreshSessionMock: vi.fn(),
}));

vi.mock('../retry', () => ({
  retryWithBackoff: retryWithBackoffMock,
  isAuthError: isAuthErrorMock,
}));

import { useAuthStore } from '@/lib/auth';
import { safeQuery } from '../utils';

describe('safeQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isAuthErrorMock.mockReturnValue(false);
    retryWithBackoffMock.mockImplementation(async (fn: () => Promise<unknown>) => fn());
    vi.spyOn(useAuthStore, 'getState').mockReturnValue({
      ...useAuthStore.getState(),
      refreshSession: refreshSessionMock,
    });
  });

  it('returns data cleanly on successful query and skips retryWithBackoff for mutations', async () => {
    const queryOp = vi.fn().mockResolvedValue({ data: { id: 1 }, error: null });
    const queryRes = await safeQuery(queryOp);
    expect(queryRes).toEqual({ data: { id: 1 }, error: null });
    expect(retryWithBackoffMock).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    const mutationOp = vi.fn().mockResolvedValue({ data: { saved: true }, error: null });
    const mutRes = await safeQuery(mutationOp, { isMutation: true });
    expect(mutRes).toEqual({ data: { saved: true }, error: null });
    expect(retryWithBackoffMock).not.toHaveBeenCalled();
  });

  it('throws network errors inside retryWithBackoff callback and formats user-friendly message on exhaustion', async () => {
    retryWithBackoffMock.mockImplementationOnce(async (fn: () => Promise<unknown>) => {
      await expect(fn()).rejects.toThrow('Failed to fetch');
      throw new Error('Failed to fetch');
    });

    const op = vi.fn().mockResolvedValue({
      data: null,
      error: new Error('Failed to fetch'),
    });
    const res = await safeQuery(op);
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe(
      'Error koneksi jaringan. Silakan periksa koneksi internet Anda.',
    );
  });

  it('refreshes session once via single-flight lock even when concurrent auth errors start in the exact same tick', async () => {
    isAuthErrorMock.mockReturnValue(true);

    let resolveRefresh!: (v: boolean) => void;
    refreshSessionMock.mockReturnValue(
      new Promise<boolean>((res) => {
        resolveRefresh = res;
      }),
    );

    const op1 = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: Object.assign(new Error('JWT expired'), { name: 'JWTError' }) })
      .mockResolvedValueOnce({ data: 'ok-1', error: null });
    const op2 = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: Object.assign(new Error('JWT expired'), { name: 'JWTError' }) })
      .mockResolvedValueOnce({ data: 'ok-2', error: null });

    const p1 = safeQuery(op1, { isMutation: true });
    const p2 = safeQuery(op2, { isMutation: true });

    await vi.waitFor(() => {
      expect(refreshSessionMock).toHaveBeenCalledTimes(1);
    });

    resolveRefresh(true);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
    expect(r1).toEqual({ data: 'ok-1', error: null });
    expect(r2).toEqual({ data: 'ok-2', error: null });
  });

  it('returns original error when session refresh returns false', async () => {
    isAuthErrorMock.mockReturnValue(true);
    refreshSessionMock.mockResolvedValue(false);

    const op = vi.fn().mockResolvedValue({
      data: null,
      error: Object.assign(new Error('Invalid session'), { name: 'AuthError' }),
    });

    const res = await safeQuery(op, { isMutation: true });
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe('Invalid session');
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('normalizes raw network error messages returned by mutations without throwing', async () => {
    const failedFetchOp = vi.fn().mockResolvedValue({
      data: null,
      error: { name: 'Error', message: 'Failed to fetch' },
    });
    const r1 = await safeQuery(failedFetchOp, { isMutation: true });
    expect(r1.data).toBeNull();
    expect(r1.error?.message).toBe(
      'Error koneksi jaringan. Silakan periksa koneksi internet Anda.',
    );

    const networkReqOp = vi.fn().mockResolvedValue({
      data: null,
      error: { name: 'TypeError', message: 'Network request failed' },
    });
    const r2 = await safeQuery(networkReqOp, { isMutation: true });
    expect(r2.data).toBeNull();
    expect(r2.error?.message).toBe(
      'Error koneksi jaringan. Silakan periksa koneksi internet Anda.',
    );
  });

  it('normalizes network error returned on retry after session refresh', async () => {
    isAuthErrorMock.mockReturnValue(true);
    refreshSessionMock.mockResolvedValue(true);

    const op = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: Object.assign(new Error('JWT expired'), { name: 'JWTError' }),
      })
      .mockResolvedValueOnce({
        data: null,
        error: { name: 'Error', message: 'Failed to fetch' },
      });

    const res = await safeQuery(op, { isMutation: true });
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe(
      'Error koneksi jaringan. Silakan periksa koneksi internet Anda.',
    );
    expect(op).toHaveBeenCalledTimes(2);
  });
});
