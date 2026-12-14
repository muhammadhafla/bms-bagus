interface SchedulerLike {
  yield?: () => Promise<void>;
}

/**
 * Yields control back to the browser main thread so pending user inputs
 * and paint frames can run between long-running chunks of work.
 * Uses `scheduler.yield()` when available and falls back to `setTimeout(0)`.
 */
export function yieldToMain(): Promise<void> {
  if (
    typeof globalThis !== 'undefined' &&
    'scheduler' in globalThis &&
    typeof (globalThis as { scheduler?: SchedulerLike }).scheduler?.yield === 'function'
  ) {
    return (globalThis as unknown as { scheduler: { yield: () => Promise<void> } }).scheduler.yield();
  }

  return new Promise((resolve) => setTimeout(resolve, 0));
}

export interface ProcessInChunksOptions {
  /** Maximum number of items to process before yielding. Defaults to 50. */
  chunkSize?: number;
  /** Maximum main-thread time budget in ms before yielding. Defaults to 16. */
  timeBudgetMs?: number;
}

const getNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

/**
 * Maps an array incrementally, yielding to the main thread whenever either
 * `chunkSize` items have been processed or `timeBudgetMs` has elapsed.
 */
export async function processInChunks<T, R>(
  items: readonly T[],
  mapper: (item: T, index: number) => R,
  options?: ProcessInChunksOptions,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const chunkSize =
    options?.chunkSize !== undefined && options.chunkSize > 0 ? Math.floor(options.chunkSize) : 50;
  const timeBudgetMs =
    options?.timeBudgetMs !== undefined && options.timeBudgetMs > 0 ? options.timeBudgetMs : 16;

  const results: R[] = new Array(items.length);
  let itemsSinceYield = 0;
  let lastYieldTime = getNow();

  for (let i = 0; i < items.length; i++) {
    results[i] = mapper(items[i], i);
    itemsSinceYield++;

    const hasMore = i < items.length - 1;
    if (hasMore && (itemsSinceYield >= chunkSize || getNow() - lastYieldTime >= timeBudgetMs)) {
      await yieldToMain();
      itemsSinceYield = 0;
      lastYieldTime = getNow();
    }
  }

  return results;
}
