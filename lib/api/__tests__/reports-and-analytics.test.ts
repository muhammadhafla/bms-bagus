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

  it('analyticsApi.getHeatmap, getProfitReconciliation, and Insight Bisnis RPCs call expected functions', async () => {
    rpcMock
      .mockResolvedValueOnce({
        data: [{ day_of_week: 1, hour: 10, transaction_count: 4, total_revenue: 120000 }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          waterfall: {
            gross_sales: 500000,
            return_value: 20000,
            net_sales: 480000,
            gross_cogs: 300000,
            return_cogs: 10000,
            net_cogs: 290000,
            gross_profit: 190000,
            gross_margin_pct: 39.58,
            operational_expense: 50000,
            central_operational_expense: 10000,
            net_operating_profit: 140000,
            net_operating_margin_pct: 29.17,
            is_category_filtered: false,
          },
          operational_breakdown: [{ kategori: 'Listrik', nominal: 50000 }],
          category_profit: [],
          low_margin_items: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { branches: [], central_operational_expense: 10000, totals: {} },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { summary: { member_share_pct: 25 }, by_tier: [], top_members: [] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { summary: { total_all_discount: 15000 }, campaigns: [], top_discounted_items: [] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { summary: { active_suppliers: 3 }, suppliers: [] },
        error: null,
      });

    const heat = await analyticsApi.getHeatmap('2026-12-01', '2026-12-07', 'g-1');
    expect(heat.data).toHaveLength(1);
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'get_analytics_heatmap_v1', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_gudang_id: 'g-1',
    });

    const profitRec = await analyticsApi.getProfitReconciliation('2026-12-01', '2026-12-07', 'cat-1', 'g-1');
    expect(profitRec.data.waterfall.net_operating_profit).toBe(140000);
    expect(rpcMock).toHaveBeenNthCalledWith(2, 'get_profit_reconciliation_v1', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_category_id: 'cat-1',
      p_gudang_id: 'g-1',
    });

    const branches = await analyticsApi.getBranchesAnalytics('2026-12-01', '2026-12-07');
    expect(branches.data.central_operational_expense).toBe(10000);
    expect(rpcMock).toHaveBeenNthCalledWith(3, 'get_analytics_branches_v1', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
    });

    const members = await analyticsApi.getMembersAnalytics('2026-12-01', '2026-12-07', 'g-1');
    expect(members.data.summary.member_share_pct).toBe(25);
    expect(rpcMock).toHaveBeenNthCalledWith(4, 'get_analytics_members_v1', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_gudang_id: 'g-1',
    });

    const promos = await analyticsApi.getPromosAnalytics('2026-12-01', '2026-12-07', 'g-1');
    expect(promos.data.summary.total_all_discount).toBe(15000);
    expect(rpcMock).toHaveBeenNthCalledWith(5, 'get_analytics_promos_v1', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_gudang_id: 'g-1',
    });

    const suppliers = await analyticsApi.getSuppliersAnalytics('2026-12-01', '2026-12-07', 'g-1');
    expect(suppliers.data.summary.active_suppliers).toBe(3);
    expect(rpcMock).toHaveBeenNthCalledWith(6, 'get_analytics_suppliers_v1', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_gudang_id: 'g-1',
    });
  });

  it('reportApi.getStockMutations detects hasMore via limit+1 and calls get_stock_mutations_v2', async () => {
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
    expect(rpcMock).toHaveBeenCalledWith('get_stock_mutations_v2', {
      p_start_date: '2026-12-07',
      p_end_date: '2026-12-07',
      p_gudang_id: undefined,
      p_tipe: undefined,
      p_search: undefined,
      p_page: 1,
      p_limit: 1,
    });
  });

  it('reportApi.getStockMutationsSummary, getInventorySummary, and getInventoryValue call v1/v2 RPCs', async () => {
    rpcMock
      .mockResolvedValueOnce({
        data: {
          total_in: 100,
          total_out: 40,
          net_change: 60,
          adjustment_count: 2,
          shrinkage_qty: 5,
          shrinkage_value: 25000,
          mutation_count: 15,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          total_items: 120,
          total_stok: 1500,
          total_cost_value: 5000000,
          total_retail_value: 7500000,
          potential_profit: 2500000,
          potential_margin_pct: 33.33,
          zero_cost_items_count: 2,
          by_category: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: 'inv-1',
            barcode: '123',
            nama_barang: 'Buku',
            kategori: 'ATK',
            stok: 10,
            harga_beli: 5000,
            harga_jual: 8000,
            total_value: 50000,
            total_retail_value: 80000,
            potential_profit: 30000,
            has_zero_cost: false,
            total_count: 1,
          },
        ],
        error: null,
      });

    const mutSum = await reportApi.getStockMutationsSummary('2026-12-01', '2026-12-07', 'g-1', 'ADJUSTMENT', 'opname');
    expect(mutSum.data.shrinkage_value).toBe(25000);
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'get_stock_mutations_summary_v1', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_gudang_id: 'g-1',
      p_tipe: 'ADJUSTMENT',
      p_search: 'opname',
    });

    const invSum = await reportApi.getInventorySummary('g-1', 'cat-1');
    expect(invSum.data?.potentialProfit).toBe(2500000);
    expect(rpcMock).toHaveBeenNthCalledWith(2, 'get_inventory_valuation_summary_v2', {
      p_gudang_id: 'g-1',
      p_category_id: 'cat-1',
    });

    const invVal = await reportApi.getInventoryValue({
      pagination: { page: 1, limit: 50 },
      gudangId: 'g-1',
      categoryId: 'cat-1',
      search: 'buku',
      sortBy: 'value_desc',
    });
    expect(invVal.data).toHaveLength(1);
    expect(invVal.total).toBe(1);
    expect(rpcMock).toHaveBeenNthCalledWith(3, 'get_inventory_value_v2', {
      p_gudang_id: 'g-1',
      p_category_id: 'cat-1',
      p_search: 'buku',
      p_sort_by: 'value_desc',
      p_page: 1,
      p_limit: 50,
    });
  });

  it('reportApi.getTopSellingItems calls get_top_selling_items_v4 with gudangId, sortBy, search, stockFilter, and itemType', async () => {
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          inventory_id: 'inv-1',
          barcode: '123',
          nama_barang: 'Buku',
          kategori: 'ATK',
          current_stock: 15,
          total_qty: 10,
          regular_qty: 8,
          complimentary_qty: 2,
          complimentary_cost: 4000,
          total_sales: 50000,
          total_profit: 20000,
          margin_pct: 40,
          revenue_share_pct: 100,
          days_of_supply: 10.5,
          has_zero_cost: false,
          total_count: 1,
          grand_total_qty: 10,
          grand_total_sales: 50000,
          grand_total_profit: 20000,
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
      { itemType: 'regular' },
    );
    expect(res.error).toBeNull();
    expect(res.total).toBe(1);
    expect(res.data[0].margin_pct).toBe(40);
    expect(res.data[0].regular_qty).toBe(8);
    expect(res.data[0].complimentary_qty).toBe(2);
    expect(rpcMock).toHaveBeenCalledWith('get_top_selling_items_v4', {
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-07',
      p_category_id: 'cat-1',
      p_gudang_id: 'g-1',
      p_sort_by: 'profit',
      p_search: undefined,
      p_stock_filter: 'all',
      p_item_type: 'regular',
      p_page: 1,
      p_limit: 50,
    });
  });
});
