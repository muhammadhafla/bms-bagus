import { supabase } from './client';
import { safeQuery } from './utils';

export interface StockMutation {
  id: string;
  inventory_id: string;
  barcode?: string;
  nama_barang?: string;
  gudang_nama?: string;
  type: 'in' | 'out';
  tipe: 'IN' | 'OUT' | 'ADJUSTMENT' | string;
  qty: number;
  qty_mutation: number;
  transaction_type: string;
  referensi?: string;
  created_at: string;
}

export interface StockMutationsSummary {
  total_in: number;
  total_out: number;
  net_change: number;
  adjustment_count: number;
  shrinkage_qty: number;
  shrinkage_value: number;
  mutation_count: number;
}

export interface InventoryValue {
  id: string;
  barcode: string;
  nama_barang: string;
  kategori: string;
  stok: number;
  harga_beli: number;
  harga_jual: number;
  total_value: number;
  total_retail_value?: number;
  potential_profit?: number;
  has_zero_cost?: boolean;
}

export interface InventorySummary {
  totalItems: number;
  totalStok: number;
  totalValue: number;
  totalRetailValue?: number;
  potentialProfit?: number;
  potentialMarginPct?: number;
  zeroCostItemsCount?: number;
  byCategory?: {
    category_name: string;
    total_stok: number;
    cost_value: number;
    retail_value: number;
  }[];
}

export interface SalesSummary {
  date: string;
  total_sales: number;
  total_cash: number;
  total_qris: number;
  total_items: number;
  transaction_count: number;
}

export interface ProfitSummary {
  date: string;
  total_modal: number;
  total_penjualan: number;
  total_profit: number;
  margin_percentage: number;
}

export interface TopSellingItem {
  inventory_id: string;
  barcode?: string;
  nama_barang: string;
  kategori?: string;
  current_stock?: number;
  total_qty: number;
  regular_qty?: number;
  complimentary_qty?: number;
  complimentary_cost?: number;
  total_profit: number;
  total_sales: number;
  margin_pct?: number;
  revenue_share_pct?: number;
  days_of_supply?: number | null;
  has_zero_cost?: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  grandTotal?: any;
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
}

export type AnalyticsCsvExportType =
  | 'stock'
  | 'sales'
  | 'profit'
  | 'top_items'
  | 'value'
  | 'returns'
  | 'branches'
  | 'members'
  | 'promos'
  | 'suppliers';

export interface AnalyticsCsvExportParams {
  type: AnalyticsCsvExportType;
  startDate?: string;
  endDate?: string;
  categoryId?: string;
  gudangId?: string;
  sortBy?: 'qty' | 'profit' | 'sales' | 'value_desc' | 'stok_desc' | 'margin_desc' | 'name_asc';
  search?: string;
  tipe?: 'IN' | 'OUT' | 'ADJUSTMENT';
  stockFilter?: 'all' | 'low' | 'out';
  itemType?: 'all' | 'regular' | 'complimentary';
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 1000;

function calculatePagination(page?: number, limit?: number) {
  const safePage = Math.max(1, page || 1);
  const safeLimit = Math.min(MAX_PAGE_SIZE, Math.max(1, limit || DEFAULT_PAGE_SIZE));
  return { page: safePage, limit: safeLimit };
}

export async function downloadAnalyticsCsv(
  params: AnalyticsCsvExportParams,
): Promise<{ truncated: boolean }> {
  const query = new URLSearchParams();
  query.set('type', params.type);
  if (params.startDate) query.set('startDate', params.startDate);
  if (params.endDate) query.set('endDate', params.endDate);
  if (params.categoryId) query.set('categoryId', params.categoryId);
  if (params.gudangId) query.set('gudangId', params.gudangId);
  if (params.sortBy) query.set('sortBy', params.sortBy);
  if (params.search) query.set('search', params.search);
  if (params.tipe) query.set('tipe', params.tipe);
  if (params.stockFilter && params.stockFilter !== 'all') {
    query.set('stockFilter', params.stockFilter);
  }
  if (params.itemType && params.itemType !== 'all') {
    query.set('itemType', params.itemType);
  }

  const response = await fetch(`/api/export/analytics/csv?${query.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(errText || 'Gagal mengekspor data CSV');
  }

  const truncated = response.headers.get('X-Truncated') === 'true';
  const disposition = response.headers.get('Content-Disposition') || '';
  const filenameMatch = disposition.match(/filename="([^"]+)"/);
  const filename = filenameMatch?.[1] || `report_${params.type}.csv`;

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return { truncated };
}

export const reportApi = {
  async getStockMutations(
    startDate?: string,
    endDate?: string,
    pagination?: PaginationOptions,
    gudangId?: string,
    options?: { tipe?: 'IN' | 'OUT' | 'ADJUSTMENT' | ''; search?: string },
  ) {
    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const result = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_stock_mutations_v2' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
        p_tipe: options?.tipe || undefined,
        p_search: options?.search || undefined,
        p_page: page,
        p_limit: limit,
      });
      return { data: res.data as any[] | null, error: res.error as Error | null };
    });

    if (result.error) {
      return {
        data: [],
        error: { message: result.error.message },
        total: 0,
        page,
        limit,
        hasMore: false,
      };
    }

    const resData = [...(result.data || [])];
    const hasMore = resData.length > limit;
    if (hasMore) {
      resData.pop();
    }

    const mapped = resData.map((item: Record<string, unknown>): StockMutation => ({
      id: item.id as string,
      inventory_id: item.inventory_id as string,
      barcode: (item.barcode as string) || '',
      nama_barang: (item.nama_barang as string) || '',
      gudang_nama: (item.gudang_nama as string) || '-',
      type: item.direction === 'in' ? 'in' : 'out',
      tipe: (item.tipe as string) || 'OUT',
      qty: Math.abs(Number(item.qty) || 0),
      qty_mutation: Number(item.qty_mutation) || 0,
      transaction_type: (item.referensi as string) || '-',
      referensi: (item.referensi as string) || undefined,
      created_at: item.created_at as string,
    }));

    return {
      data: mapped,
      error: null,
      total: 0,
      page,
      limit,
      hasMore,
    };
  },

  async getStockMutationsSummary(
    startDate?: string,
    endDate?: string,
    gudangId?: string,
    tipe?: 'IN' | 'OUT' | 'ADJUSTMENT' | '',
    search?: string,
  ) {
    const result = await safeQuery<StockMutationsSummary>(async () => {
      const res = await supabase.rpc('get_stock_mutations_summary_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
        p_tipe: tipe || undefined,
        p_search: search || undefined,
      });
      return {
        data: res.data as unknown as StockMutationsSummary | null,
        error: res.error as Error | null,
      };
    });

    return {
      data: result.data || {
        total_in: 0,
        total_out: 0,
        net_change: 0,
        adjustment_count: 0,
        shrinkage_qty: 0,
        shrinkage_value: 0,
        mutation_count: 0,
      },
      error: result.error ? { message: result.error.message } : null,
    };
  },

  async getInventorySummary(gudangId?: string, categoryId?: string) {
    const result = await safeQuery<any>(async () => {
      const res = await supabase.rpc('get_inventory_valuation_summary_v2' as any, {
        p_gudang_id: gudangId || undefined,
        p_category_id: categoryId || undefined,
      });
      return { data: res.data, error: res.error as Error | null };
    });

    if (result.error) {
      return { data: null, error: { message: result.error.message } };
    }

    const row = result.data || {};
    const summary: InventorySummary = {
      totalItems: Number(row.total_items || 0),
      totalStok: Number(row.total_stok || 0),
      totalValue: Number(row.total_cost_value || 0),
      totalRetailValue: Number(row.total_retail_value || 0),
      potentialProfit: Number(row.potential_profit || 0),
      potentialMarginPct: Number(row.potential_margin_pct || 0),
      zeroCostItemsCount: Number(row.zero_cost_items_count || 0),
      byCategory: Array.isArray(row.by_category) ? row.by_category : [],
    };

    return { data: summary, error: null };
  },

  async getInventoryValue(
    options?:
      | {
          pagination?: PaginationOptions;
          gudangId?: string;
          categoryId?: string;
          search?: string;
          sortBy?: 'value_desc' | 'stok_desc' | 'margin_desc' | 'name_asc';
        }
      | PaginationOptions,
  ) {
    const pagination =
      options && ('page' in options || 'limit' in options)
        ? (options as PaginationOptions)
        : (options as { pagination?: PaginationOptions })?.pagination;
    const opts = options && !('page' in options || 'limit' in options) ? (options as any) : {};
    const gudangId = opts?.gudangId as string | undefined;
    const categoryId = opts?.categoryId as string | undefined;
    const search = opts?.search as string | undefined;
    const sortBy = (opts?.sortBy as string | undefined) || 'value_desc';

    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const listResult = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_inventory_value_v2' as any, {
        p_gudang_id: gudangId || undefined,
        p_category_id: categoryId || undefined,
        p_search: search || undefined,
        p_sort_by: sortBy,
        p_page: page,
        p_limit: limit,
      });
      return { data: res.data as any[] | null, error: res.error as Error | null };
    });

    if (listResult.error) {
      return { data: null, error: { message: listResult.error.message } };
    }

    const resData = listResult.data || [];
    const totalCount = Number(resData[0]?.total_count || 0);

    const values: InventoryValue[] = resData.map((row) => ({
      id: row.id,
      barcode: row.barcode || '',
      nama_barang: row.nama_barang,
      kategori: row.kategori || '-',
      stok: Number(row.stok || 0),
      harga_beli: Number(row.harga_beli || 0),
      harga_jual: Number(row.harga_jual || 0),
      total_value: Number(row.total_value || 0),
      total_retail_value: Number(row.total_retail_value || 0),
      potential_profit: Number(row.potential_profit || 0),
      has_zero_cost: Boolean(row.has_zero_cost),
    }));

    return {
      data: values,
      error: null,
      total: totalCount,
      page,
      limit,
      hasMore: (page - 1) * limit + resData.length < totalCount,
    };
  },

  async getSalesReport(
    startDate?: string,
    endDate?: string,
    categoryId?: string,
    pagination?: PaginationOptions,
    gudangId?: string,
  ) {
    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const result = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_sales_report', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_page: page,
        p_limit: limit,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data, error: res.error as Error | null };
    });

    if (result.error) return { data: null, error: { message: result.error.message } };

    const rows = result.data || [];
    const totalCount = rows[0]?.total_count ?? 0;

    const grandTotal =
      rows.length > 0
        ? {
            sales: Number(rows[0].grand_total_sales || 0),
            cash: Number(rows[0].grand_total_cash || 0),
            qris: Number(rows[0].grand_total_qris || 0),
          }
        : null;

    const summary: SalesSummary[] = rows.map((row) => ({
      date: String(row.report_date),
      total_sales: Number(row.total_sales),
      total_cash: Number(row.total_cash),
      total_qris: Number(row.total_qris),
      total_items: Number(row.total_items),
      transaction_count: Number(row.transaction_count),
    }));

    return {
      data: summary,
      error: null,
      total: Number(totalCount),
      page,
      limit,
      hasMore: (page - 1) * limit + rows.length < Number(totalCount),
      grandTotal,
    };
  },

  async getProfitReport(
    startDate?: string,
    endDate?: string,
    categoryId?: string,
    pagination?: PaginationOptions,
    gudangId?: string,
  ) {
    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const result = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_profit_report', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_page: page,
        p_limit: limit,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data, error: res.error as Error | null };
    });

    if (result.error) return { data: null, error: { message: result.error.message } };

    const rows = result.data || [];
    const totalCount = rows[0]?.total_count ?? 0;

    const grandTotal =
      rows.length > 0
        ? {
            modal: Number(rows[0].grand_total_modal || 0),
            penjualan: Number(rows[0].grand_total_penjualan || 0),
            profit: Number(rows[0].grand_total_profit || 0),
          }
        : null;

    const summary: ProfitSummary[] = rows.map((row) => ({
      date: String(row.report_date),
      total_modal: Number(row.total_modal),
      total_penjualan: Number(row.total_penjualan),
      total_profit: Number(row.total_profit),
      margin_percentage: Number(row.margin_percentage),
    }));

    return {
      data: summary,
      error: null,
      total: Number(totalCount),
      page,
      limit,
      hasMore: (page - 1) * limit + rows.length < Number(totalCount),
      grandTotal,
    };
  },

  async getTopSellingItems(
    startDate?: string,
    endDate?: string,
    categoryId?: string,
    pagination?: PaginationOptions,
    gudangId?: string,
    sortBy: 'qty' | 'profit' | 'sales' = 'qty',
    options?: {
      search?: string;
      stockFilter?: 'all' | 'low' | 'out';
      itemType?: 'all' | 'regular' | 'complimentary';
    },
  ) {
    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const result = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_top_selling_items_v4' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_gudang_id: gudangId || undefined,
        p_sort_by: sortBy,
        p_search: options?.search || undefined,
        p_stock_filter: options?.stockFilter || 'all',
        p_item_type: options?.itemType || 'all',
        p_page: page,
        p_limit: limit,
      });
      return { data: res.data as any[] | null, error: res.error as Error | null };
    });

    if (result.error) {
      return {
        data: [] as TopSellingItem[],
        error: { message: result.error.message },
        total: 0,
        page,
        limit,
        hasMore: false,
      };
    }

    const rows = result.data || [];
    const totalCount = Number(rows[0]?.total_count || 0);
    const grandTotal =
      rows.length > 0
        ? {
            qty: Number(rows[0].grand_total_qty || 0),
            sales: Number(rows[0].grand_total_sales || 0),
            profit: Number(rows[0].grand_total_profit || 0),
          }
        : undefined;

    const mapped: TopSellingItem[] = rows.map((row) => ({
      inventory_id: row.inventory_id,
      barcode: row.barcode || '',
      nama_barang: row.nama_barang,
      kategori: row.kategori || '-',
      current_stock: Number(row.current_stock ?? 0),
      total_qty: Number(row.total_qty),
      regular_qty: Number(row.regular_qty ?? row.total_qty ?? 0),
      complimentary_qty: Number(row.complimentary_qty ?? 0),
      complimentary_cost: Number(row.complimentary_cost ?? 0),
      total_sales: Number(row.total_sales),
      total_profit: Number(row.total_profit),
      margin_pct: Number(row.margin_pct ?? 0),
      revenue_share_pct: Number(row.revenue_share_pct ?? 0),
      days_of_supply:
        row.days_of_supply !== null && row.days_of_supply !== undefined
          ? Number(row.days_of_supply)
          : null,
      has_zero_cost: Boolean(row.has_zero_cost),
    }));

    return {
      data: mapped,
      error: null,
      total: totalCount,
      page,
      limit,
      hasMore: (page - 1) * limit + rows.length < totalCount,
      grandTotal,
    };
  },
};
