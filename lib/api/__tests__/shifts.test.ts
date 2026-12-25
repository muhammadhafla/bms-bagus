import { beforeEach, describe, expect, it, vi } from 'vitest';

const fromMock = vi.fn();
const rpcMock = vi.fn();

vi.mock('../client', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

vi.mock('../utils', () => ({
  safeQuery: async <T>(fn: () => Promise<{ data: T; error: Error | null }>) => fn(),
}));

import { shiftsApi } from '../shifts';

function createChain(resolvedValue: { data: unknown; count?: number; error: unknown }) {
  const chain: any = {
    select: vi.fn(() => chain),
    order: vi.fn(() => chain),
    range: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    neq: vi.fn(() => chain),
    lt: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    gt: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    in: vi.fn(() => chain),
    is: vi.fn(() => chain),
    not: vi.fn(() => chain),
    or: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(() => Promise.resolve(resolvedValue)),
    then: (resolve: (v: unknown) => void) => Promise.resolve(resolvedValue).then(resolve),
  };
  return chain;
}

describe('shiftsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds half-open WIB date range and null-safe close_reason filters in getPaginated', async () => {
    const chain = createChain({ data: [{ id: 's-1' }], count: 1, error: null });
    fromMock.mockReturnValue(chain);

    const res = await shiftsApi.getPaginated({
      startDate: '2026-12-01',
      endDate: '2026-12-25',
      status: 'all',
      closeReason: 'MANUAL',
      discrepancy: 'short',
    });

    expect(res.total).toBe(1);
    expect(chain.or).toHaveBeenCalledWith('close_reason.is.null,close_reason.eq.MANUAL');
    expect(chain.or).toHaveBeenCalledWith(
      'and(status.eq.CLOSED,end_time.gte.2026-12-01T00:00:00+07:00,end_time.lt.2026-12-26T00:00:00+07:00),and(status.eq.OPEN,start_time.gte.2026-12-01T00:00:00+07:00,start_time.lt.2026-12-26T00:00:00+07:00)',
    );
    expect(chain.not).toHaveBeenCalledWith('cash_difference', 'is', null);
    expect(chain.lt).toHaveBeenCalledWith('cash_difference', 0);
  });

  it('maps RPC get_shift_history_summary safely with numeric defaults', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        closed_shifts: 4,
        open_shifts: 1,
        auto_closed_shifts: 1,
        legacy_shifts: 1,
        total_closing_cash: '845000',
        total_cash_sales: 500000,
        total_non_cash_sales: 60000,
        total_cash_difference: -5000,
      },
      error: null,
    });

    const res = await shiftsApi.getSummary({
      startDate: '2026-12-01',
      endDate: '2026-12-25',
      closeReason: 'MANUAL',
    });

    expect(rpcMock).toHaveBeenCalledWith('get_shift_history_summary', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-25',
      p_gudang_id: undefined,
      p_kasir_id: undefined,
      p_status: undefined,
      p_close_reason: 'MANUAL',
      p_platform: undefined,
      p_discrepancy: undefined,
    });
    expect(res.data.total_closing_cash).toBe(845000);
    expect(res.data.total_cash_difference).toBe(-5000);
    expect(res.data.balanced_count).toBe(0);
  });

  it('rejects invalid UUID in getById without querying Supabase', async () => {
    const res = await shiftsApi.getById('bad-id');
    expect(res.error?.message).toContain('tidak valid');
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('aggregates duplicate buku_besar rows per sumber in getLedgerEntries', async () => {
    const shiftId = '11111111-2222-3333-4444-555555555555';
    const chain = createChain({
      data: [
        { sumber: 'PENJUALAN_SHIFT', nominal: 200000 },
        { sumber: 'PENJUALAN_SHIFT', nominal: 50000 },
        { sumber: 'BIAYA_OPERASIONAL', nominal: 15000 },
      ],
      error: null,
    });
    fromMock.mockReturnValue(chain);

    const res = await shiftsApi.getLedgerEntries(shiftId);
    expect(res.data.penjualanShift).toEqual({ nominal: 250000, rowCount: 2 });
    expect(res.data.biayaOperasional).toEqual({ nominal: 15000, rowCount: 1 });
    expect(res.data.returPenjualan).toEqual({ nominal: 0, rowCount: 0 });
  });

  it('loads kasirOptions from profiles table', async () => {
    const chain = createChain({
      data: [{ id: 'u-1', nama: 'Rina', username: 'rina' }],
      error: null,
    });
    fromMock.mockReturnValue(chain);

    const res = await shiftsApi.getKasirOptions();
    expect(fromMock).toHaveBeenCalledWith('profiles');
    expect(res.data).toEqual([{ id: 'u-1', nama: 'Rina', username: 'rina' }]);
  });
});
