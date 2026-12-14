import { afterEach, describe, expect, it, vi } from 'vitest';
import { processInChunks, yieldToMain } from './yieldToMain';

describe('yieldToMain', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('calls globalThis.scheduler.yield when available', async () => {
    const yieldSpy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('scheduler', { yield: yieldSpy });

    await yieldToMain();

    expect(yieldSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back to setTimeout(..., 0) when scheduler.yield is unavailable', async () => {
    vi.stubGlobal('scheduler', undefined);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    await yieldToMain();

    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
  });
});

describe('processInChunks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns an empty array without yielding for empty inputs', async () => {
    const yieldSpy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('scheduler', { yield: yieldSpy });

    const result = await processInChunks([], (x: number) => x * 2);

    expect(result).toEqual([]);
    expect(yieldSpy).not.toHaveBeenCalled();
  });

  it('processes items sequentially and yields via scheduler.yield per chunkSize', async () => {
    const yieldSpy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('scheduler', { yield: yieldSpy });

    const items = [1, 2, 3, 4, 5];
    const seenOrder: number[] = [];
    const result = await processInChunks(
      items,
      (item, index) => {
        seenOrder.push(index);
        return item * 10;
      },
      { chunkSize: 2, timeBudgetMs: 1000 },
    );

    expect(result).toEqual([10, 20, 30, 40, 50]);
    expect(seenOrder).toEqual([0, 1, 2, 3, 4]);
    // 5 items with chunkSize 2 yields after index 1 and index 3 (not after last item)
    expect(yieldSpy).toHaveBeenCalledTimes(2);
  });

  it('falls back to setTimeout and completes all items sequentially without scheduler', async () => {
    vi.stubGlobal('scheduler', undefined);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    const items = Array.from({ length: 120 }, (_, i) => i + 1);
    const result = await processInChunks(items, (item) => item * 2, {
      chunkSize: 50,
      timeBudgetMs: 1000,
    });

    expect(result).toHaveLength(120);
    expect(result[0]).toBe(2);
    expect(result[119]).toBe(240);
    expect(setTimeoutSpy).toHaveBeenCalledTimes(2);
  });

  it('yields when timeBudgetMs is exceeded even before chunkSize is reached', async () => {
    const yieldSpy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('scheduler', { yield: yieldSpy });

    let fakeNow = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      fakeNow += 10;
      return fakeNow;
    });

    const items = [1, 2, 3, 4];
    const result = await processInChunks(items, (item) => item + 1, {
      chunkSize: 50,
      timeBudgetMs: 16,
    });

    expect(result).toEqual([2, 3, 4, 5]);
    expect(yieldSpy).toHaveBeenCalled();
  });
});
