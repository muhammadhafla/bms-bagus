import { supabase } from './client';
import { safeQuery } from './utils';

export interface BusiestHour {
  hour_of_day: number;
  transaction_count: number;
  total_revenue: number;
}

export interface SalesTrend {
  label_waktu: string;
  transaction_count: number;
  total_revenue: number;
}

export interface HeatmapCell {
  day_of_week: number; // 1 = Senin .. 7 = Minggu
  hour: number; // 0..23
  transaction_count: number;
  total_revenue: number;
}

export interface CategoryPerformance {
  category_id?: string | null;
  category_name: string;
  total_revenue: number;
  total_items: number;
  total_profit?: number;
  margin_pct?: number;
}

export interface PaymentMethods {
  total_cash: number;
  total_qris: number;
  transaction_count: number;
}

export interface StockVelocity {
  inventory_id: string;
  barcode?: string;
  nama_barang: string;
  total_sold: number;
  sales_velocity: number;
  current_stock: number;
  days_of_supply?: number | null;
  daily_revenue?: number;
  harga_beli?: number;
  harga_jual?: number;
  capital_tied?: number;
  period_days?: number;
}

export interface Profitability {
  inventory_id: string;
  nama_barang: string;
  total_sold: number;
  total_profit: number;
  profit_margin: number;
}

export interface Atv {
  avg_transaction_value: number;
  items_per_ticket: number;
}

export interface DashboardKpi {
  gross_sales: number;
  return_value: number;
  net_sales: number;
  gross_cogs?: number;
  return_cogs?: number;
  net_cogs?: number;
  gross_profit: number;
  gross_margin_pct: number;
  operational_expense: number;
  central_operational_expense?: number;
  net_operating_profit: number;
  net_operating_margin_pct: number;
  transaction_count: number;
  return_count: number;
  return_rate_pct: number;
  total_items: number;
  total_discount?: number;
  avg_transaction_value: number;
  items_per_ticket: number;
}

export interface CriticalStockCandidate {
  inventory_id: string;
  barcode: string;
  nama_barang: string;
  current_stock: number;
  sales_velocity: number;
  days_of_supply: number | null;
  daily_revenue: number;
}

export interface LowMarginAlertSku {
  inventory_id: string;
  barcode: string;
  nama_barang: string;
  margin_pct: number;
  total_profit: number;
  total_sales: number;
  has_zero_cost: boolean;
}

export interface DashboardAlerts {
  critical_stock_candidates: CriticalStockCandidate[];
  dead_stock_count: number;
  dead_stock_capital: number;
  zero_cost_stock_count: number;
  low_margin_skus: LowMarginAlertSku[];
  top_return_reason: string | null;
  top_return_reason_count: number;
}

export interface ReturnAnalytics {
  kpi: {
    total_revenue_returned: number;
    return_cogs?: number;
    total_transactions: number;
    gross_sales?: number;
    total_sales_transactions?: number;
    return_rate_revenue_pct?: number;
    return_rate_tx_pct?: number;
  };
  top_items: {
    inventory_id: string;
    barcode?: string;
    nama_barang: string;
    total_qty: number;
    total_value: number;
    total_sold_qty?: number;
    return_rate_pct?: number | null;
  }[];
  reasons: {
    reason: string;
    count: number;
  }[];
  daily_trend?: {
    date: string;
    return_count: number;
    return_value: number;
  }[];
}

export interface DashboardSummary {
  categories: CategoryPerformance[];
  payments: PaymentMethods;
  atv: Atv;
  top_profit_item: Profitability | null;
  fast_moving: StockVelocity[];
  slow_moving: StockVelocity[];
  kpi?: DashboardKpi;
  previous_kpi?: Partial<DashboardKpi> | null;
  alerts?: DashboardAlerts;
  period_days?: number;
}

export interface ProfitReconciliation {
  waterfall: {
    gross_sales: number;
    return_value: number;
    net_sales: number;
    gross_cogs: number;
    return_cogs: number;
    net_cogs: number;
    gross_profit: number;
    gross_margin_pct: number;
    operational_expense: number;
    central_operational_expense: number;
    net_operating_profit: number;
    net_operating_margin_pct: number;
    is_category_filtered: boolean;
  };
  operational_breakdown: {
    kategori: string;
    nominal: number;
  }[];
  category_profit: {
    category_id: string | null;
    category_name: string;
    sales: number;
    cogs: number;
    profit: number;
    margin_pct: number;
  }[];
  low_margin_items: {
    inventory_id: string;
    barcode: string;
    nama_barang: string;
    kategori: string;
    total_qty: number;
    total_sales: number;
    total_cogs: number;
    total_profit: number;
    margin_pct: number;
    has_zero_cost: boolean;
  }[];
}

export interface BranchAnalyticsRow {
  gudang_id: string;
  kode_gudang: string;
  nama_gudang: string;
  tipe_gudang: string;
  gross_sales: number;
  return_value: number;
  net_sales: number;
  gross_profit: number;
  margin_pct: number;
  operational_expense: number;
  net_operating_profit: number;
  transaction_count: number;
  atv: number;
  inventory_value: number;
  return_rate_pct: number;
}

export interface BranchesAnalytics {
  branches: BranchAnalyticsRow[];
  central_operational_expense: number;
  totals: {
    gross_sales: number;
    return_value: number;
    net_sales: number;
    gross_profit: number;
    operational_expense: number;
    net_operating_profit: number;
    transaction_count: number;
    inventory_value: number;
  };
}

export interface MembersAnalytics {
  summary: {
    member_sales: number;
    non_member_sales: number;
    member_tx: number;
    non_member_tx: number;
    member_atv: number;
    non_member_atv: number;
    member_share_pct: number;
    active_members_count: number;
    repeat_members_count: number;
    repeat_rate_pct: number;
    total_member_discount: number;
    points_earned: number;
    points_redeemed: number;
  };
  by_tier: {
    tier_name: string;
    member_count: number;
    tx_count: number;
    total_sales: number;
    atv: number;
  }[];
  top_members: {
    member_id: string;
    name: string;
    whatsapp_number: string;
    tier_name: string;
    tx_count: number;
    total_sales: number;
    points: number;
  }[];
}

export interface PromosAnalytics {
  summary: {
    total_item_discount: number;
    total_nota_discount: number;
    total_member_discount: number;
    total_all_discount: number;
    discounted_tx_count: number;
    total_tx_count: number;
    gross_before_discount: number;
    discount_rate_pct: number;
  };
  campaigns: {
    promosi_id: string;
    nama: string;
    status: string;
    is_member_only: boolean;
    tanggal_mulai: string;
    tanggal_selesai: string;
    item_count: number;
    sold_qty: number;
    net_revenue: number;
    discount_given: number;
    profit_after_discount: number;
    margin_pct: number;
    avg_daily_qty_during: number;
    avg_daily_qty_before: number;
    uplift_pct: number | null;
  }[];
  top_discounted_items: {
    inventory_id: string;
    barcode: string;
    nama_barang: string;
    total_qty: number;
    discount_given: number;
    net_revenue: number;
    profit_after_discount: number;
    margin_pct: number;
  }[];
}

export interface SuppliersAnalyticsRow {
  supplier_id: string | null;
  supplier_nama: string;
  is_active: boolean;
  purchase_count: number;
  gross_purchase_total: number;
  purchase_return_qty: number;
  purchase_return_total: number;
  net_purchase_total: number;
  sales_revenue: number;
  gross_profit: number;
  margin_pct: number;
  customer_return_qty: number;
  customer_return_value: number;
  dead_stock_count: number;
  dead_stock_capital: number;
  is_unmapped: boolean;
}

export interface SuppliersAnalytics {
  summary: {
    active_suppliers: number;
    total_gross_purchase: number;
    total_purchase_return: number;
    total_net_purchase: number;
    best_margin_supplier: string | null;
    highest_return_supplier: string | null;
  };
  suppliers: SuppliersAnalyticsRow[];
}

export const analyticsApi = {
  async getSalesTrend(
    startDate?: string,
    endDate?: string,
    groupBy: 'hour' | 'day' | 'date' = 'hour',
    gudangId?: string,
  ) {
    const result = await safeQuery<SalesTrend[]>(async () => {
      const res = await supabase.rpc('get_analytics_sales_trend_v2', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_group_by: groupBy,
        p_gudang_id: gudangId || undefined,
      });
      const daysMap: Record<string, string> = {
        Monday: 'Senin',
        Tuesday: 'Selasa',
        Wednesday: 'Rabu',
        Thursday: 'Kamis',
        Friday: 'Jumat',
        Saturday: 'Sabtu',
        Sunday: 'Minggu',
      };
      const mapped = (res.data || []).map((row) => {
        let label = String(row.label_waktu || '').trim();
        if (groupBy === 'day') {
          label = daysMap[label] || label;
        }
        return {
          label_waktu: label,
          transaction_count: Number(row.transaction_count),
          total_revenue: Number(row.total_revenue),
        };
      });
      return { data: mapped, error: res.error as Error | null };
    });
    return { data: result.data || [], error: result.error };
  },

  async getHeatmap(startDate?: string, endDate?: string, gudangId?: string) {
    const result = await safeQuery<HeatmapCell[]>(async () => {
      const res = await supabase.rpc('get_analytics_heatmap_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      return { data: (res.data as unknown as HeatmapCell[] | null) || [], error: res.error as Error | null };
    });
    return { data: result.data || [], error: result.error };
  },

  async getReturnAnalytics(startDate?: string, endDate?: string, gudangId?: string) {
    const result = await safeQuery<ReturnAnalytics>(async () => {
      const res = await supabase.rpc('get_analytics_returns_v2', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data as unknown as ReturnAnalytics | null, error: res.error as Error | null };
    });
    return {
      data: result.data || {
        kpi: {
          total_revenue_returned: 0,
          return_cogs: 0,
          total_transactions: 0,
          gross_sales: 0,
          total_sales_transactions: 0,
          return_rate_revenue_pct: 0,
          return_rate_tx_pct: 0,
        },
        top_items: [],
        reasons: [],
        daily_trend: [],
      },
      error: result.error,
    };
  },

  async getDashboardSummary(startDate?: string, endDate?: string, gudangId?: string) {
    const result = await safeQuery<DashboardSummary>(async () => {
      const res = await supabase.rpc('get_analytics_dashboard_v2', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data as unknown as DashboardSummary | null, error: res.error as Error | null };
    });

    const data: DashboardSummary = result.data || {
      categories: [],
      payments: { total_cash: 0, total_qris: 0, transaction_count: 0 },
      atv: { avg_transaction_value: 0, items_per_ticket: 0 },
      top_profit_item: null,
      fast_moving: [],
      slow_moving: [],
      kpi: undefined,
      previous_kpi: null,
      alerts: undefined,
    };

    return { data, error: result.error };
  },

  async getProfitReconciliation(
    startDate?: string,
    endDate?: string,
    categoryId?: string,
    gudangId?: string,
  ) {
    const result = await safeQuery<ProfitReconciliation>(async () => {
      const res = await supabase.rpc('get_profit_reconciliation_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data as unknown as ProfitReconciliation | null, error: res.error as Error | null };
    });
    return {
      data: result.data || {
        waterfall: {
          gross_sales: 0,
          return_value: 0,
          net_sales: 0,
          gross_cogs: 0,
          return_cogs: 0,
          net_cogs: 0,
          gross_profit: 0,
          gross_margin_pct: 0,
          operational_expense: 0,
          central_operational_expense: 0,
          net_operating_profit: 0,
          net_operating_margin_pct: 0,
          is_category_filtered: Boolean(categoryId),
        },
        operational_breakdown: [],
        category_profit: [],
        low_margin_items: [],
      },
      error: result.error,
    };
  },

  async getBranchesAnalytics(startDate?: string, endDate?: string) {
    const result = await safeQuery<BranchesAnalytics>(async () => {
      const res = await supabase.rpc('get_analytics_branches_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
      });
      return { data: res.data as unknown as BranchesAnalytics | null, error: res.error as Error | null };
    });
    return {
      data: result.data || {
        branches: [],
        central_operational_expense: 0,
        totals: {
          gross_sales: 0,
          return_value: 0,
          net_sales: 0,
          gross_profit: 0,
          operational_expense: 0,
          net_operating_profit: 0,
          transaction_count: 0,
          inventory_value: 0,
        },
      },
      error: result.error,
    };
  },

  async getMembersAnalytics(startDate?: string, endDate?: string, gudangId?: string) {
    const result = await safeQuery<MembersAnalytics>(async () => {
      const res = await supabase.rpc('get_analytics_members_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data as unknown as MembersAnalytics | null, error: res.error as Error | null };
    });
    return {
      data: result.data || {
        summary: {
          member_sales: 0,
          non_member_sales: 0,
          member_tx: 0,
          non_member_tx: 0,
          member_atv: 0,
          non_member_atv: 0,
          member_share_pct: 0,
          active_members_count: 0,
          repeat_members_count: 0,
          repeat_rate_pct: 0,
          total_member_discount: 0,
          points_earned: 0,
          points_redeemed: 0,
        },
        by_tier: [],
        top_members: [],
      },
      error: result.error,
    };
  },

  async getPromosAnalytics(startDate?: string, endDate?: string, gudangId?: string) {
    const result = await safeQuery<PromosAnalytics>(async () => {
      const res = await supabase.rpc('get_analytics_promos_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data as unknown as PromosAnalytics | null, error: res.error as Error | null };
    });
    return {
      data: result.data || {
        summary: {
          total_item_discount: 0,
          total_nota_discount: 0,
          total_member_discount: 0,
          total_all_discount: 0,
          discounted_tx_count: 0,
          total_tx_count: 0,
          gross_before_discount: 0,
          discount_rate_pct: 0,
        },
        campaigns: [],
        top_discounted_items: [],
      },
      error: result.error,
    };
  },

  async getSuppliersAnalytics(startDate?: string, endDate?: string, gudangId?: string) {
    const result = await safeQuery<SuppliersAnalytics>(async () => {
      const res = await supabase.rpc('get_analytics_suppliers_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      return { data: res.data as unknown as SuppliersAnalytics | null, error: res.error as Error | null };
    });
    return {
      data: result.data || {
        summary: {
          active_suppliers: 0,
          total_gross_purchase: 0,
          total_purchase_return: 0,
          total_net_purchase: 0,
          best_margin_supplier: null,
          highest_return_supplier: null,
        },
        suppliers: [],
      },
      error: result.error,
    };
  },
};
