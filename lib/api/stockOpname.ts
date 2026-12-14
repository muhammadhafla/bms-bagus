import { format } from 'date-fns';
import { supabase } from './client';
import { safeQuery } from './utils';

export interface StockOpname {
  id: string;
  opname_date: string;
  status: string;
  note: string | null;
  gudang_id: string | null;
  created_by: string;
  approved_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  gudang?: {
    id: string;
    kode_gudang: string;
    nama: string;
    tipe: string;
  } | null;
}

export interface StockOpnameWithProfile extends StockOpname {
  profiles?: { nama: string } | null;
  total_items?: number;
  total_selisih?: number;
}

export interface InventoryBasic {
  id: string;
  nama_barang: string;
  kode_barcode: string;
  unit: string;
}

export interface StockOpnameItem {
  id: string;
  stock_opname_id: string;
  inventory_id: string;
  system_stock: number;
  physical_stock: number;
  difference: number;
  reason?: string | null;
  note?: string | null;
  adjusted: boolean | null;
  created_at: string | null;
  updated_at: string | null;
  inventory?: {
    nama_barang: string;
    kode_barcode: string;
    unit: string | null;
  } | null;
}

export interface StockOpnameItemWithInventory extends StockOpnameItem {
  inventory: {
    nama_barang: string;
    kode_barcode: string;
    unit: string | null;
  } | null;
}

export interface UncountedOpnameItem {
  inventory_id: string;
  kode_barcode: string;
  nama_barang: string;
  unit: string | null;
  id_kategori: string | null;
  kategori_nama: string | null;
  rak_lokasi: string | null;
  stok_sistem: number;
  harga_beli_terakhir: number;
  estimasi_nilai: number;
  is_discontinued: boolean;
  created_at: string | null;
  stock_updated_at: string | null;
}

export interface UncountedOpnameSummary {
  total_eligible: number;
  counted_count: number;
  uncounted_count: number;
  total_uncounted_qty: number;
  total_estimated_value: number;
}

export interface UncountedOpnameResult {
  summary: UncountedOpnameSummary;
  filtered_total: number;
  items: UncountedOpnameItem[];
  limit: number;
  offset: number;
}

export interface GetUncountedOpnameParams {
  gudangId: string;
  opnameId?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  excludeOtherSessions?: boolean;
  includeNegative?: boolean;
  includeDiscontinued?: boolean;
  excludeCreatedAfterDateTo?: boolean;
  kategoriId?: string | null;
  search?: string | null;
  limit?: number;
  offset?: number;
}

export type BulkAddOpnameMode = 'zero_physical' | 'match_system';

export interface BulkAddOpnameItemsParams {
  opnameId: string;
  inventoryIds: string[];
  mode?: BulkAddOpnameMode;
  reason?: string | null;
  note?: string | null;
}

export interface BulkAddOpnameItemsResult {
  success: boolean;
  inserted_count: number;
  skipped_count: number;
}

export interface CreateFollowUpOpnameParams {
  gudangId: string;
  opnameDate?: string;
  note?: string | null;
  inventoryIds: string[];
  mode?: BulkAddOpnameMode;
  reason?: string | null;
  itemNote?: string | null;
}

export const stockOpnameApi = {
  async getAll(options?: { gudangId?: string }) {
    const result = await safeQuery<StockOpname[]>(async () => {
      let query = supabase
        .from('stock_opname')
        .select('*, gudang:gudang_id(id, kode_gudang, nama, tipe), stock_opname_items(id, difference)')
        .order('created_at', { ascending: false });

      if (options?.gudangId) {
        query = query.eq('gudang_id', options.gudangId);
      }

      const result = await query;
      return { data: result.data, error: result.error as Error | null };
    });

    if (result.error) {
      return { data: null, error: result.error };
    }

    if (!result.data || result.data.length === 0) {
      return { data: [], error: null };
    }

    const uniqueUserIds = [...new Set(result.data.map((o) => o.created_by).filter(Boolean))];

    let profilesMap: Record<string, { nama: string }> = {};
    if (uniqueUserIds.length > 0) {
      const profilesResult = await safeQuery<{ id: string; nama: string | null }[]>(async () => {
        const result = await supabase.from('profiles').select('id, nama').in('id', uniqueUserIds);
        return { data: result.data, error: result.error as Error | null };
      });
      if (profilesResult.data) {
        profilesResult.data.forEach((p) => {
          profilesMap[p.id] = { nama: p.nama || '-' };
        });
      }
    }

    const opnamesWithCreator: StockOpnameWithProfile[] = result.data.map((opname: any) => {
      const items = opname.stock_opname_items || [];
      const total_items = items.length;
      const total_selisih = items.reduce(
        (sum: number, item: any) => sum + (item.difference || 0),
        0,
      );

      const { stock_opname_items, ...rest } = opname;
      return {
        ...rest,
        profiles: rest.created_by ? profilesMap[rest.created_by] : null,
        total_items,
        total_selisih,
      };
    });

    return { data: opnamesWithCreator, error: null };
  },

  async getPaginated(options: { page?: number; limit?: number; gudangId?: string }) {
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const offset = (page - 1) * limit;

    const result = await safeQuery<{
      data: StockOpnameWithProfile[];
      total: number;
      page: number;
      limit: number;
      hasMore: boolean;
    }>(async () => {
      let countQuery = supabase
        .from('stock_opname')
        .select('*', { count: 'exact', head: true });

      let dataQuery = supabase
        .from('stock_opname')
        .select('*, gudang:gudang_id(id, kode_gudang, nama, tipe), stock_opname_items(id, difference)');

      if (options.gudangId) {
        countQuery = countQuery.eq('gudang_id', options.gudangId);
        dataQuery = dataQuery.eq('gudang_id', options.gudangId);
      }

      const countResult = await countQuery;
      if (countResult.error) throw countResult.error;
      const total = countResult.count || 0;

      const dataResult = await dataQuery
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (dataResult.error) throw dataResult.error;

      const opnames = dataResult.data || [];
      const uniqueUserIds = [...new Set(opnames.map((o) => o.created_by).filter(Boolean))];

      let profilesMap: Record<string, { nama: string }> = {};
      if (uniqueUserIds.length > 0) {
        const profilesResult = await safeQuery<{ id: string; nama: string | null }[]>(async () => {
          const result = await supabase.from('profiles').select('id, nama').in('id', uniqueUserIds);
          return { data: result.data, error: result.error as Error | null };
        });
        if (profilesResult.data) {
          profilesResult.data.forEach((p) => {
            profilesMap[p.id] = { nama: p.nama || '-' };
          });
        }
      }

      const opnamesWithCreator: StockOpnameWithProfile[] = opnames.map((opname: any) => {
        const items = opname.stock_opname_items || [];
        const total_items = items.length;
        const total_selisih = items.reduce(
          (sum: number, item: any) => sum + (item.difference || 0),
          0,
        );

        const { stock_opname_items, ...rest } = opname;
        return {
          ...rest,
          profiles: rest.created_by ? profilesMap[rest.created_by] : null,
          total_items,
          total_selisih,
        };
      });

      return {
        data: {
          data: opnamesWithCreator,
          total,
          page,
          limit,
          hasMore: offset + opnamesWithCreator.length < total,
        },
        error: null,
      };
    });

    if (result.error) {
      return { data: [], total: 0, page, limit, hasMore: false, error: result.error };
    }

    return { ...(result.data as any), error: null };
  },

  async getById(id: string) {
    const result = await safeQuery<StockOpnameWithProfile>(async () => {
      const result = await supabase
        .from('stock_opname')
        .select(
          `
          *,
          gudang:gudang_id (id, kode_gudang, nama, tipe),
          profiles:created_by (nama)
        `,
        )
        .eq('id', id)
        .single();
      return { data: result.data as any, error: result.error as Error | null };
    });

    return result;
  },

  async getItems(opnameId: string) {
    return await safeQuery<StockOpnameItemWithInventory[]>(async () => {
      const result = await supabase
        .from('stock_opname_items')
        .select(
          `
          *,
          inventory:inventory_id (
            id,
            nama_barang,
            kode_barcode,
            unit
          )
        `,
        )
        .eq('stock_opname_id', opnameId)
        .order('created_at');

      return { data: result.data as any, error: result.error as Error | null };
    });
  },

  async create(params?: { gudang_id?: string; note?: string; opname_date?: string }) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: new Error('User not authenticated') };
    }

    let targetGudangId: string | undefined = params?.gudang_id;
    if (!targetGudangId) {
      const profileRes = await supabase
        .from('profiles')
        .select('default_gudang_id')
        .eq('id', user.id)
        .maybeSingle();
      targetGudangId = profileRes.data?.default_gudang_id ?? undefined;
      if (!targetGudangId) {
        const defGudang = await supabase
          .from('gudang')
          .select('id')
          .eq('is_default', true)
          .maybeSingle();
        targetGudangId = defGudang.data?.id;
      }
    }

    const today = params?.opname_date || format(new Date(), 'yyyy-MM-dd');

    const opnameResult = await safeQuery<StockOpname>(
      async () => {
        const result = await supabase
          .from('stock_opname')
          .insert({
            opname_date: today,
            status: 'draft',
            gudang_id: targetGudangId || null,
            note: params?.note || null,
            created_by: user.id,
          })
          .select()
          .single();
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );

    if (opnameResult.error || !opnameResult.data) {
      return opnameResult;
    }

    return opnameResult;
  },

  async bulkUpdateItems(
    opnameId: string,
    items: Array<{
      id: string;
      physical_stock: number;
      reason?: string | null;
      note?: string | null;
    }>,
  ) {
    if (items.length === 0) {
      return { data: { success: true, updated_count: 0 }, error: null };
    }

    return safeQuery<{ success: boolean; updated_count: number }>(
      async () => {
        const result = await supabase.rpc('bulk_update_opname_items', {
          p_opname_id: opnameId,
          p_items: items,
        });
        return {
          data: result.data as { success: boolean; updated_count: number } | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async updateItem(
    itemId: string,
    data: Partial<{ physical_stock: number; system_stock: number; reason: string; note: string }>,
  ) {
    const difference = (data.physical_stock ?? 0) - (data.system_stock ?? 0);

    return safeQuery<StockOpnameItem>(
      async () => {
        const result = await supabase
          .from('stock_opname_items')
          .update({
            physical_stock: data.physical_stock,
            reason: data.reason,
            note: data.note,
            difference,
            updated_at: new Date().toISOString(),
          })
          .eq('id', itemId)
          .select()
          .single();
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async submitForApproval(opnameId: string) {
    const itemsResult = await safeQuery<any[]>(async () => {
      const result = await supabase
        .from('stock_opname_items')
        .select('difference, reason')
        .eq('stock_opname_id', opnameId);
      return { data: result.data, error: result.error as Error | null };
    });

    if (itemsResult.data) {
      const hasDifferenceWithoutReason = itemsResult.data.some(
        (item) => item.difference !== 0 && !item.reason,
      );

      if (hasDifferenceWithoutReason) {
        return {
          data: null,
          error: new Error('Semua item dengan selisih harus memiliki alasan'),
        };
      }
    }

    const submitResult = await safeQuery<StockOpname | null>(
      async () => {
        const result = await supabase
          .from('stock_opname')
          .update({
            status: 'pending',
            updated_at: new Date().toISOString(),
          })
          .eq('id', opnameId)
          .eq('status', 'draft')
          .select()
          .maybeSingle();
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );

    if (!submitResult.error && !submitResult.data) {
      return {
        data: null,
        error: new Error(
          'Stock opname sudah disubmit atau bukan berstatus draft lagi. Silakan muat ulang halaman.',
        ),
      };
    }

    return submitResult;
  },

  async approve(opnameId: string) {
    return safeQuery<{ success: boolean; processed_items: number; opname_id: string }>(
      async () => {
        const result = await supabase.rpc('approve_and_process_opname', {
          p_opname_id: opnameId,
        });
        return {
          data: result.data as unknown as {
            success: boolean;
            processed_items: number;
            opname_id: string;
          } | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async reject(opnameId: string, note: string) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: new Error('User not authenticated') };
    }

    return safeQuery<StockOpname>(
      async () => {
        const result = await supabase
          .from('stock_opname')
          .update({
            status: 'rejected',
            approved_by: user.id,
            note,
            updated_at: new Date().toISOString(),
          })
          .eq('id', opnameId)
          .select()
          .single();
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async delete(opnameId: string) {
    return safeQuery<void>(
      async () => {
        const result = await supabase.from('stock_opname').delete().eq('id', opnameId);
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async addItem(
    opnameId: string,
    inventoryId: string,
    prefetched?: {
      gudangId?: string | null;
      inventory?: {
        id: string;
        nama_barang: string;
        stok: number | null;
        kode_barcode?: string;
        unit?: string | null;
      };
    },
  ) {
    let gudangId = prefetched?.gudangId;
    if (gudangId === undefined) {
      const opnameRes = await safeQuery<{ gudang_id: string | null }>(async () => {
        const result = await supabase
          .from('stock_opname')
          .select('gudang_id')
          .eq('id', opnameId)
          .single();
        return { data: result.data as any, error: result.error as Error | null };
      });
      gudangId = opnameRes.data?.gudang_id ?? null;
    }

    let invData = prefetched?.inventory;
    if (!invData) {
      const invResult = await safeQuery<any>(async () => {
        const result = await supabase
          .from('inventory')
          .select('id, nama_barang, stok, kode_barcode, unit')
          .eq('id', inventoryId)
          .single();
        return { data: result.data, error: result.error as Error | null };
      });
      invData = invResult.data;
    }

    if (!invData) {
      return { data: null, error: new Error('Inventory not found'), alreadyExists: false };
    }

    let currentStock = invData.stok || 0;
    if (gudangId) {
      const stockRes = await safeQuery<{ stok: number }>(async () => {
        const result = await supabase
          .from('inventory_stocks')
          .select('stok')
          .eq('inventory_id', inventoryId)
          .eq('gudang_id', gudangId)
          .maybeSingle();
        return { data: result.data as any, error: result.error as Error | null };
      });
      if (stockRes.data) {
        currentStock = stockRes.data.stok ?? 0;
      } else {
        currentStock = 0;
      }
    }

    let isDuplicateViolation = false;
    const insertResult = await safeQuery<StockOpnameItem>(
      async () => {
        const result = await supabase
          .from('stock_opname_items')
          .insert({
            stock_opname_id: opnameId,
            inventory_id: invData.id,
            system_stock: currentStock,
            physical_stock: currentStock,
            difference: 0,
            adjusted: false,
          })
          .select()
          .single();
        const pgCode = (result.error as { code?: string } | null)?.code;
        const errMsg = result.error?.message || '';
        if (
          pgCode === '23505' ||
          errMsg.includes('stock_opname_items_opname_inventory_unique') ||
          errMsg.toLowerCase().includes('duplicate key')
        ) {
          isDuplicateViolation = true;
        }
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );

    if (isDuplicateViolation) {
      const existingResult = await safeQuery<StockOpnameItem | null>(async () => {
        const result = await supabase
          .from('stock_opname_items')
          .select('*')
          .eq('stock_opname_id', opnameId)
          .eq('inventory_id', invData.id)
          .maybeSingle();
        return { data: result.data, error: result.error as Error | null };
      });

      if (!existingResult.error && existingResult.data) {
        return {
          data: { ...existingResult.data, inventory: invData },
          error: null,
          alreadyExists: true,
        };
      }

      return {
        data: null,
        error: { message: 'Barang sudah ada di daftar opname ini. Silakan muat ulang daftar.' },
        alreadyExists: false,
      };
    }

    if (insertResult.error || !insertResult.data) {
      return { ...insertResult, alreadyExists: false };
    }

    return {
      data: { ...insertResult.data, inventory: invData },
      error: null,
      alreadyExists: false,
    };
  },

  async deleteItem(itemId: string) {
    return safeQuery<void>(
      async () => {
        const result = await supabase.from('stock_opname_items').delete().eq('id', itemId);
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async bulkDeleteItems(opnameId: string, itemIds: string[]) {
    if (itemIds.length === 0) {
      return { data: { deleted_count: 0 }, error: null };
    }

    return safeQuery<{ deleted_count: number }>(
      async () => {
        const result = await supabase
          .from('stock_opname_items')
          .delete()
          .eq('stock_opname_id', opnameId)
          .in('id', itemIds);
        return {
          data: result.error ? null : { deleted_count: itemIds.length },
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async getUncountedItems(params: GetUncountedOpnameParams) {
    return safeQuery<UncountedOpnameResult>(async () => {
      const result = await supabase.rpc('get_uncounted_opname_items', {
        p_gudang_id: params.gudangId,
        p_opname_id: params.opnameId ?? undefined,
        p_date_from: params.dateFrom || undefined,
        p_date_to: params.dateTo || undefined,
        p_exclude_other_sessions: params.excludeOtherSessions ?? false,
        p_include_negative: params.includeNegative ?? false,
        p_include_discontinued: params.includeDiscontinued ?? false,
        p_exclude_created_after_date_to: params.excludeCreatedAfterDateTo ?? false,
        p_kategori_id: params.kategoriId || undefined,
        p_search: params.search?.trim() || undefined,
        p_limit: params.limit ?? 50,
        p_offset: params.offset ?? 0,
      });
      return {
        data: result.data as unknown as UncountedOpnameResult | null,
        error: result.error as Error | null,
      };
    });
  },

  async bulkAddItems(params: BulkAddOpnameItemsParams) {
    return safeQuery<BulkAddOpnameItemsResult>(
      async () => {
        const result = await supabase.rpc('bulk_add_opname_items', {
          p_opname_id: params.opnameId,
          p_inventory_ids: params.inventoryIds,
          p_mode: params.mode ?? 'zero_physical',
          p_reason: params.reason ?? 'hilang',
          p_note: params.note ?? undefined,
        });
        return {
          data: result.data as unknown as BulkAddOpnameItemsResult | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async createFollowUpOpname(params: CreateFollowUpOpnameParams) {
    const createRes = await this.create({
      gudang_id: params.gudangId,
      opname_date: params.opnameDate,
      note: params.note || undefined,
    });

    if (createRes.error || !createRes.data) {
      return { data: null, error: createRes.error || new Error('Gagal membuat draft opname susulan') };
    }

    const bulkRes = await this.bulkAddItems({
      opnameId: createRes.data.id,
      inventoryIds: params.inventoryIds,
      mode: params.mode ?? 'zero_physical',
      reason: params.reason ?? 'hilang',
      note: params.itemNote ?? undefined,
    });

    if (bulkRes.error || !bulkRes.data) {
      return {
        data: null,
        error: bulkRes.error || new Error('Draft dibuat, namun gagal menambahkan daftar barang'),
      };
    }

    return {
      data: {
        opname: createRes.data,
        inserted_count: bulkRes.data.inserted_count,
        skipped_count: bulkRes.data.skipped_count,
      },
      error: null,
    };
  },
};

