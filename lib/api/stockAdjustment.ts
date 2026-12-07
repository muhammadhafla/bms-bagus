import { supabase } from './client';
import { safeQuery } from './utils';

export interface StockAdjustment {
  id: string;
  stock_opname_item_id: string | null;
  inventory_id: string;
  adjustment_qty: number;
  adjustment_type: string;
  reason: string;
  note: string | null;
  created_by: string;
  created_at: string | null;
}

export interface StockAdjustmentWithInventory extends StockAdjustment {
  inventory?: { nama_barang: string } | null;
}

export const stockAdjustmentApi = {
  async getAll() {
    const result = await safeQuery<StockAdjustment[]>(async () => {
      const result = await supabase
        .from('stock_adjustments')
        .select('*')
        .order('created_at', { ascending: false });
      return { data: result.data, error: result.error as Error | null };
    });

    if (result.error) {
      return { data: null, error: result.error };
    }

    if (!result.data || result.data.length === 0) {
      return { data: [], error: null };
    }

    const uniqueInventoryIds = [...new Set(result.data.map((a) => a.inventory_id).filter(Boolean))];

    let inventoryMap: Record<string, { nama_barang: string }> = {};
    if (uniqueInventoryIds.length > 0) {
      const invResult = await safeQuery<{ id: string; nama_barang: string }[]>(async () => {
        const result = await supabase
          .from('inventory')
          .select('id, nama_barang')
          .in('id', uniqueInventoryIds);
        return {
          data: result.data as { id: string; nama_barang: string }[] | null,
          error: result.error as Error | null,
        };
      });
      if (invResult.data) {
        invResult.data.forEach((inv) => {
          inventoryMap[inv.id] = { nama_barang: inv.nama_barang };
        });
      }
    }

    const adjustmentsWithInventory: StockAdjustmentWithInventory[] = result.data.map((adj) => ({
      ...adj,
      inventory: adj.inventory_id ? inventoryMap[adj.inventory_id] : null,
    }));

    return { data: adjustmentsWithInventory, error: null };
  },

  async getPaginated(options?: {
    page?: number;
    limit?: number;
    reason?: string;
    startDate?: string;
    endDate?: string;
  }) {
    const page = Math.max(1, options?.page || 1);
    const limit = Math.min(100, Math.max(1, options?.limit || 20));
    const offset = (page - 1) * limit;

    const result = await safeQuery<{ rows: StockAdjustmentWithInventory[]; total: number }>(
      async () => {
        let query = supabase
          .from('stock_adjustments')
          .select('*, inventory:inventory_id(nama_barang)', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(offset, offset + limit - 1);

        if (options?.reason) {
          query = query.eq('reason', options.reason);
        }
        if (options?.startDate) {
          const startUtc = new Date(`${options.startDate}T00:00:00+07:00`).toISOString();
          query = query.gte('created_at', startUtc);
        }
        if (options?.endDate) {
          const endDateObj = new Date(`${options.endDate}T00:00:00+07:00`);
          endDateObj.setDate(endDateObj.getDate() + 1);
          query = query.lt('created_at', endDateObj.toISOString());
        }

        const res = await query;
        return {
          data: res.error
            ? null
            : {
                rows: (res.data || []) as StockAdjustmentWithInventory[],
                total: res.count ?? 0,
              },
          error: res.error as Error | null,
        };
      },
    );

    if (result.error || !result.data) {
      return { data: [] as StockAdjustmentWithInventory[], total: 0, page, limit, error: result.error };
    }

    return {
      data: result.data.rows,
      total: result.data.total,
      page,
      limit,
      error: null,
    };
  },

  async getReasonSummary(options?: { startDate?: string; endDate?: string }) {
    const result = await safeQuery<
      Record<string, { netQty: number; increaseQty: number; decreaseQty: number; count: number }>
    >(async () => {
      let query = supabase
        .from('stock_adjustments')
        .select('reason, adjustment_qty, adjustment_type');

      if (options?.startDate) {
        const startUtc = new Date(`${options.startDate}T00:00:00+07:00`).toISOString();
        query = query.gte('created_at', startUtc);
      }
      if (options?.endDate) {
        const endDateObj = new Date(`${options.endDate}T00:00:00+07:00`);
        endDateObj.setDate(endDateObj.getDate() + 1);
        query = query.lt('created_at', endDateObj.toISOString());
      }

      const res = await query.limit(5000);
      if (res.error) {
        return { data: null, error: res.error as Error };
      }

      const summary: Record<
        string,
        { netQty: number; increaseQty: number; decreaseQty: number; count: number }
      > = {};

      for (const row of res.data || []) {
        const r = row.reason || 'lainnya';
        const qty = Math.abs(Number(row.adjustment_qty) || 0);
        const isIncrease = row.adjustment_type === 'increase';
        if (!summary[r]) {
          summary[r] = { netQty: 0, increaseQty: 0, decreaseQty: 0, count: 0 };
        }
        summary[r].count += 1;
        if (isIncrease) {
          summary[r].increaseQty += qty;
          summary[r].netQty += qty;
        } else {
          summary[r].decreaseQty += qty;
          summary[r].netQty -= qty;
        }
      }

      return { data: summary, error: null };
    });

    return { data: result.data || {}, error: result.error };
  },

  async processOpnameAdjustments(opnameId: string) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: new Error('User not authenticated') };
    }

    // Gunakan RPC untuk atomic transaction — semua insert/update berjalan dalam satu DB transaction
    // Jika salah satu langkah gagal, seluruh operasi di-rollback otomatis oleh PostgreSQL
    return safeQuery<{ success: boolean; processed_items: number; opname_id: string }>(
      async () => {
        const result = await supabase.rpc('process_opname_adjustments', {
          p_opname_id: opnameId,
          p_user_id: user.id,
        });
        return {
          data: result.data as { success: boolean; processed_items: number; opname_id: string } | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },
};
