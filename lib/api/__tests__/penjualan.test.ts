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
    expect(chain.ilike).toHaveBeenCalledWith('id', '%sale-1%');
    expect(chain.eq).toHaveBeenCalledWith('gudang_id', 'g-1');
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

  it('fetches sale header + items in getById and returns error when header fails', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'penjualan') {
        return {
          select: () => ({
            eq: () => ({
              abortSignal: () => ({
                single: vi.fn().mockResolvedValue({ data: { id: 'sale-1', total: 20000 }, error: null }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            abortSignal: vi.fn().mockResolvedValue({
              data: [{ id: 'item-1', qty: 2 }],
              error: null,
            }),
          }),
        }),
      };
    });

    const okRes = await penjualanApi.getById('sale-1');
    expect(okRes.error).toBeNull();
    expect(okRes.data?.items).toEqual([{ id: 'item-1', qty: 2 }]);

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
