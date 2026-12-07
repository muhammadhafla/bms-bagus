import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}));

vi.mock('../client', () => ({
  supabase: {
    rpc: rpcMock,
  },
}));

import { analyticsApi } from '../analytics';
import { reportApi } from '../reports';
import { unwrapApiResult } from '../utils';

describe('analyticsApi, reportApi & unwrapApiResult', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('unwrapApiResult throws Error when res.error is present and returns data otherwise', () => {
    expect(() => unwrapApiResult({ data: null, error: { message: 'Forbidden' } })).toThrow(
      'Forbidden',
    );
    expect(unwrapApiResult({ data: [1, 2, 3], error: null })).toEqual([1, 2, 3]);
  });

  it('analyticsApi.getDashboardSummary calls get_analytics_dashboard_v2 with p_gudang_id', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        categories: [],
        payments: { total_cash: 100000, total_qris: 50000, transaction_count: 3 },
        atv: { avg_transaction_value: 50000, items_per_ticket: 2 },
        top_profit_item: null,
        fast_moving: [],
        slow_moving: [],
      },
      error: null,
    });

    const res = await analyticsApi.getDashboardSummary('2026-12-01', '2026-12-07', 'g-1');
    expect(res.error).toBeNull();
    expect(res.data.payments.total_cash).toBe(100000);
    expect(rpcMock).toHaveBeenCalledWith('get_analytics_dashboard_v2', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_gudang_id: 'g-1',
    });
  });

  it('analyticsApi.getSalesTrend calls get_analytics_sales_trend_v2 and maps Indonesian day names', async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ label_waktu: 'Monday ', transaction_count: 5, total_revenue: 250000 }],
      error: null,
    });

    const res = await analyticsApi.getSalesTrend('2026-12-01', '2026-12-07', 'day', 'g-1');
    expect(res.error).toBeNull();
    expect(res.data).toEqual([
      { label_waktu: 'Senin', transaction_count: 5, total_revenue: 250000 },
    ]);
    expect(rpcMock).toHaveBeenCalledWith('get_analytics_sales_trend_v2', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_group_by: 'day',
      p_gudang_id: 'g-1',
    });
  });

  it('reportApi.getStockMutations detects hasMore via limit+1 and preserves ADJUSTMENT IN direction', async () => {
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          id: 'm1',
          inventory_id: 'inv-1',
          barcode: '123',
          nama_barang: 'Buku',
          gudang_nama: 'Pusat',
          tipe: 'ADJUSTMENT',
          direction: 'in',
          qty: 5,
          qty_mutation: 5,
          referensi: 'Stok Opname (Kesalahan Input)',
          created_at: '2026-12-07T04:00:00',
        },
        {
          id: 'm2',
          inventory_id: 'inv-2',
          barcode: '456',
          nama_barang: 'Pensil',
          gudang_nama: 'Pusat',
          tipe: 'OUT',
          direction: 'out',
          qty: 2,
          qty_mutation: -2,
          referensi: 'tx-1',
          created_at: '2026-12-07T03:00:00',
        },
      ],
      error: null,
    });

    const res = await reportApi.getStockMutations('2026-12-07', '2026-12-07', {
      page: 1,
      limit: 1,
    });
    expect(res.error).toBeNull();
    expect(res.hasMore).toBe(true);
    expect(res.data).toHaveLength(1);
    expect(res.data[0].type).toBe('in');
    expect(res.data[0].qty_mutation).toBe(5);
  });

  it('reportApi.getTopSellingItems calls get_top_selling_items_v2 with gudangId and sortBy', async () => {
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          inventory_id: 'inv-1',
          barcode: '123',
          nama_barang: 'Buku',
          kategori: 'ATK',
          total_qty: 10,
          total_sales: 50000,
          total_profit: 20000,
          total_count: 1,
        },
      ],
      error: null,
    });

    const res = await reportApi.getTopSellingItems(
      '2026-12-01',
      '2026-12-07',
      'cat-1',
      { page: 1, limit: 50 },
      'g-1',
      'profit',
    );
    expect(res.error).toBeNull();
    expect(res.total).toBe(1);
    expect(rpcMock).toHaveBeenCalledWith('get_top_selling_items_v2', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_category_id: 'cat-1',
      p_gudang_id: 'g-1',
      p_sort_by: 'profit',
      p_page: 1,
      p_limit: 50,
    });
  });
});
