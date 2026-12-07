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

export interface InventoryValue {
  id: string;
  barcode: string;
  nama_barang: string;
  kategori: string;
  stok: number;
  harga_beli: number;
  harga_jual: number;
  total_value: number;
}

export interface InventorySummary {
  totalItems: number;
  totalStok: number;
  totalValue: number;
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
  total_qty: number;
  total_profit: number;
  total_sales: number;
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

export interface AnalyticsCsvExportParams {
  type: 'stock' | 'sales' | 'profit' | 'top_items' | 'value' | 'returns';
  startDate?: string;
  endDate?: string;
  categoryId?: string;
  gudangId?: string;
  sortBy?: 'qty' | 'profit';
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
  ) {
    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const result = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_stock_mutations_paginated', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
        p_page: page,
        p_limit: limit,
      });
      return { data: res.data, error: res.error as Error | null };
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

  async getInventorySummary(gudangId?: string) {
    const result = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_inventory_summary', {
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data, error: res.error as Error | null };
    });

    if (result.error) {
      return { data: null, error: { message: result.error.message } };
    }

    const row = result.data?.[0];
    const summary: InventorySummary = {
      totalItems: Number(row?.total_items || 0),
      totalStok: Number(row?.total_stok || 0),
      totalValue: Number(row?.total_value || 0),
    };

    return { data: summary, error: null };
  },

  async getInventoryValue(
    options?: { pagination?: PaginationOptions; gudangId?: string } | PaginationOptions,
  ) {
    const pagination =
      options && ('page' in options || 'limit' in options)
        ? (options as PaginationOptions)
        : (options as { pagination?: PaginationOptions; gudangId?: string })?.pagination;
    const gudangId = options && 'gudangId' in options ? options.gudangId : undefined;

    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const listResult = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_inventory_value_paginated', {
        p_gudang_id: gudangId || undefined,
        p_page: page,
        p_limit: limit,
      });
      return { data: res.data, error: res.error as Error | null };
    });

    if (listResult.error) {
      return { data: null, error: { message: listResult.error.message } };
    }

    const resData = [...(listResult.data || [])];
    const hasMore = resData.length > limit;
    if (hasMore) {
      resData.pop();
    }

    const values: InventoryValue[] = resData.map((row) => ({
      id: row.id,
      barcode: row.barcode || '',
      nama_barang: row.nama_barang,
      kategori: row.kategori || '-',
      stok: Number(row.stok || 0),
      harga_beli: Number(row.harga_beli || 0),
      harga_jual: Number(row.harga_jual || 0),
      total_value: Number(row.total_value || 0),
    }));

    return {
      data: values,
      error: null,
      total: 0,
      page,
      limit,
      hasMore,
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
    sortBy: 'qty' | 'profit' = 'qty',
  ) {
    const { page, limit } = calculatePagination(pagination?.page, pagination?.limit);

    const result = await safeQuery<any[]>(async () => {
      const res = await supabase.rpc('get_top_selling_items_v2', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_gudang_id: gudangId || undefined,
        p_sort_by: sortBy,
        p_page: page,
        p_limit: limit,
      });
      return { data: res.data, error: res.error as Error | null };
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

    const mapped: TopSellingItem[] = rows.map((row) => ({
      inventory_id: row.inventory_id,
      barcode: row.barcode || '',
      nama_barang: row.nama_barang,
      kategori: row.kategori || '-',
      total_qty: Number(row.total_qty),
      total_sales: Number(row.total_sales),
      total_profit: Number(row.total_profit),
    }));

    return {
      data: mapped,
      error: null,
      total: totalCount,
      page,
      limit,
      hasMore: (page - 1) * limit + rows.length < totalCount,
    };
  },
};
