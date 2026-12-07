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

export interface CategoryPerformance {
  category_name: string;
  total_revenue: number;
  total_items: number;
}

export interface PaymentMethods {
  total_cash: number;
  total_qris: number;
  transaction_count: number;
}

export interface StockVelocity {
  inventory_id: string;
  nama_barang: string;
  total_sold: number;
  sales_velocity: number;
  current_stock: number;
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

export interface ReturnAnalytics {
  kpi: {
    total_revenue_returned: number;
    total_transactions: number;
  };
  top_items: {
    inventory_id: string;
    nama_barang: string;
    total_qty: number;
    total_value: number;
  }[];
  reasons: {
    reason: string;
    count: number;
  }[];
}

export interface DashboardSummary {
  categories: CategoryPerformance[];
  payments: PaymentMethods;
  atv: Atv;
  top_profit_item: Profitability | null;
  fast_moving: StockVelocity[];
  slow_moving: StockVelocity[];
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
        kpi: { total_revenue_returned: 0, total_transactions: 0 },
        top_items: [],
        reasons: [],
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
    };

    return { data, error: result.error };
  },
};
