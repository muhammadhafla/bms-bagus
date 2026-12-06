import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useSubmitLock } from './useSubmitLock';

describe('useSubmitLock', () => {
  it('blocks concurrent executions synchronously before React re-renders and resets on resolve', async () => {
    const { result } = renderHook(() => useSubmitLock());
    expect(result.current.submitting).toBe(false);

    let resolveTask!: (val: string) => void;
    const taskFn = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveTask = resolve;
        }),
    );

    let firstPromise!: Promise<string | undefined>;
    let secondPromise!: Promise<string | undefined>;

    act(() => {
      firstPromise = result.current.runWithLock(taskFn);
      secondPromise = result.current.runWithLock(taskFn);
    });

    expect(taskFn).toHaveBeenCalledTimes(1);
    expect(result.current.submitting).toBe(true);
    expect(result.current.isLockedRef.current).toBe(true);
    await expect(secondPromise).resolves.toBeUndefined();

    await act(async () => {
      resolveTask('done');
      await firstPromise;
    });

    await expect(firstPromise).resolves.toBe('done');
    expect(result.current.submitting).toBe(false);
    expect(result.current.isLockedRef.current).toBe(false);
  });

  it('releases the lock even when the wrapped function rejects', async () => {
    const { result } = renderHook(() => useSubmitLock());
    const failingFn = vi.fn().mockRejectedValue(new Error('boom'));

    await act(async () => {
      await expect(result.current.runWithLock(failingFn)).rejects.toThrow('boom');
    });

    expect(result.current.submitting).toBe(false);
    expect(result.current.isLockedRef.current).toBe(false);

    const nextFn = vi.fn().mockResolvedValue(42);
    let nextResult: number | undefined;
    await act(async () => {
      nextResult = await result.current.runWithLock(nextFn);
    });
    expect(nextResult).toBe(42);
  });
});
