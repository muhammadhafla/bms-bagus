import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fromMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
}));

vi.mock('../client', () => ({
  supabase: {
    from: fromMock,
  },
}));

import { penjualanApi } from '../penjualan';

describe('penjualanApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches paginated sales with date, search, and gudang filters', async () => {
    const chain: any = {
      order: vi.fn(() => chain),
      range: vi.fn(() => chain),
      ilike: vi.fn(() => chain),
      gte: vi.fn(() => chain),
      lte: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      then: (resolve: (v: unknown) => void) =>
        Promise.resolve({ data: [{ id: 'sale-1', total: 50000 }], count: 1, error: null }).then(
          resolve,
        ),
    };
    fromMock.mockReturnValue({ select: () => chain });

    const res = await penjualanApi.getAll({
      search: 'sale-1',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      gudangId: 'g-1',
    });
    expect(res).toEqual({ data: [{ id: 'sale-1', total: 50000 }], total: 1, error: null });
    expect(chain.ilike).toHaveBeenCalledWith('nomor_struk', '%sale-1%');
    expect(chain.eq).toHaveBeenCalledWith('gudang_id', 'g-1');
  });

  it('uses exact eq match when search is a valid UUID', async () => {
    const uuid = '11111111-2222-3333-4444-555555555555';
    const chain: any = {
      order: vi.fn(() => chain),
      range: vi.fn(() => chain),
      ilike: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      then: (resolve: (v: unknown) => void) =>
        Promise.resolve({ data: [{ id: uuid, total: 50000 }], count: 1, error: null }).then(
          resolve,
        ),
    };
    fromMock.mockReturnValue({ select: () => chain });

    const res = await penjualanApi.getAll({ search: uuid });
    expect(res.total).toBe(1);
    expect(chain.eq).toHaveBeenCalledWith('id', uuid);
    expect(chain.ilike).not.toHaveBeenCalled();
  });

  it('returns count or error in getCount', async () => {
    const chain: any = {
      ilike: vi.fn(() => chain),
      gte: vi.fn(() => chain),
      lte: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      then: (resolve: (v: unknown) => void) =>
        Promise.resolve({ count: 42, error: null }).then(resolve),
    };
    fromMock.mockReturnValue({ select: () => chain });

    const countRes = await penjualanApi.getCount({ gudangId: 'g-1' });
    expect(countRes).toEqual({ data: 42, error: null });
  });

  it('fetches sale header + embedded items in 1 query in getById and handles errors', async () => {
    const selectMock = vi.fn(() => ({
      eq: () => ({
        abortSignal: () => ({
          single: vi.fn().mockResolvedValue({
            data: { id: 'sale-1', total: 20000, items: [{ id: 'item-1', qty: 2 }] },
            error: null,
          }),
        }),
      }),
    }));
    fromMock.mockImplementation((table: string) => {
      if (table === 'penjualan') {
        return { select: selectMock };
      }
      throw new Error(`Unexpected second query on ${table}`);
    });

    const okRes = await penjualanApi.getById('sale-1');
    expect(okRes.error).toBeNull();
    expect(fromMock).toHaveBeenCalledTimes(1);
    expect(selectMock).toHaveBeenCalledWith(expect.stringContaining('items:penjualan_items (*)'));
    expect(okRes.data?.items).toEqual([{ id: 'item-1', qty: 2 }]);

    // Normalizes null/missing items to empty array
    fromMock.mockImplementationOnce(() => ({
      select: () => ({
        eq: () => ({
          abortSignal: () => ({
            single: vi.fn().mockResolvedValue({
              data: { id: 'sale-2', total: 0, items: null },
              error: null,
            }),
          }),
        }),
      }),
    }));
    const emptyItemsRes = await penjualanApi.getById('sale-2');
    expect(emptyItemsRes.error).toBeNull();
    expect(emptyItemsRes.data?.items).toEqual([]);

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fromMock.mockImplementationOnce(() => ({
      select: () => ({
        eq: () => ({
          abortSignal: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: new Error('Not found') }),
          }),
        }),
      }),
    }));
    const errRes = await penjualanApi.getById('missing');
    consoleSpy.mockRestore();
    expect(errRes.data).toBeNull();
    expect(errRes.error?.message).toBe('Not found');
  });
});
