import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { supabase } from './client';
import { safeQuery } from './utils';
import { sanitizeSearchQuery } from '@/lib/utils';
import { validateInventoryItem, validateInventoryUpdate } from '@/lib/validation';
import {
  InventoryItem,
  InventoryDeletionCheck,
  MergeInventoryResult,
  BulkDiscontinueResult,
} from '@/types/inventory';

export const inventoryApi = {
  async getAll() {
    return safeQuery<InventoryItem[]>(async () => {
      const result = await supabase
        .from('inventory')
        .select('*, id_kategori:id_kategori(*)')
        .order('nama_barang')
        .limit(1000);
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async getByIds(ids: string[]) {
    if (!ids || ids.length === 0) return { data: [], error: null };
    return safeQuery<InventoryItem[]>(async () => {
      const result = await supabase
        .from('inventory')
        .select('*, id_kategori:id_kategori(*)')
        .in('id', ids);
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async getPaginated(
    options: {
      page?: number;
      limit?: number;
      search?: string;
      categoryId?: string;
      categoryName?: string;
      lowStockOnly?: boolean;
      activeStatus?: 'all' | 'active' | 'discontinued';
      sortBy?: string;
      sortDir?: 'asc' | 'desc';
    },
    client?: SupabaseClient<Database>,
  ) {
    const sb = client || supabase;
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const offset = (page - 1) * limit;

    const sortBy = options.sortBy || 'nama_barang';
    const isAscending = options.sortDir !== 'desc'; // default is ascending

    let query;

    if (options.lowStockOnly) {
      query = sb
        .rpc('get_low_stock_items', {}, { count: 'exact' })
        .select('*, id_kategori:id_kategori(*)');
    } else {
      query = sb
        .from('inventory')
        .select('*, id_kategori:id_kategori(*)', { count: 'exact' });
    }

    // Apply sorting and pagination
    query = query.order(sortBy, { ascending: isAscending }).range(offset, offset + limit - 1);

    if (options.search) {
      const safeQueryString = sanitizeSearchQuery(options.search).toLowerCase();
      if (safeQueryString) {
        const orCondition = `nama_barang.ilike.%${safeQueryString}%,kode_barcode.ilike.%${safeQueryString}%`;
        query = query.or(orCondition);
      }
    }

    if (options.activeStatus === 'active') {
      query = query.eq('is_discontinued', false);
    } else if (options.activeStatus === 'discontinued') {
      query = query.eq('is_discontinued', true);
    }

    let resolvedCategoryId = options.categoryId;
    
    // Fallback to query by categoryName if categoryId is not provided
    if (!resolvedCategoryId && options.categoryName) {
      const catResult = await sb
        .from('kategori')
        .select('id')
        .eq('nama', options.categoryName)
        .maybeSingle();
      if (catResult.data) {
        resolvedCategoryId = catResult.data.id;
      }
    }

    if (resolvedCategoryId) {
      query = query.eq('id_kategori', resolvedCategoryId);
    }

    const { data, count, error } = await query;

    if (error)
      return { data: [], total: 0, page, limit, hasMore: false, error: error as Error };

    const total = count || 0;
    const items = data as InventoryItem[];

    return {
      data: items,
      total,
      page,
      limit,
      hasMore: offset + items.length < total,
      error: null,
    };
  },

  async getLowStockCount(options: { search?: string; categoryId?: string; categoryName?: string } = {}) {
    let countQuery = supabase.rpc(
      'get_low_stock_items',
      {},
      { count: 'exact', head: true },
    );

    if (options.search) {
      const safeQueryString = options.search.replace(/%/g, '').toLowerCase();
      const orCondition = `nama_barang.ilike.%${safeQueryString}%,kode_barcode.ilike.%${safeQueryString}%`;
      countQuery = countQuery.or(orCondition);
    }

    let resolvedCategoryId = options.categoryId;
    if (!resolvedCategoryId && options.categoryName) {
      const catResult = await supabase
        .from('kategori')
        .select('id')
        .eq('nama', options.categoryName)
        .maybeSingle();
      if (catResult.data) {
        resolvedCategoryId = catResult.data.id;
      }
    }

    if (resolvedCategoryId) {
      countQuery = countQuery.eq('id_kategori', resolvedCategoryId);
    }

    const { count, error } = await countQuery;
    if (error) {
      console.error('Error fetching low stock count:', error);
      return 0;
    }
    return count || 0;
  },

  async getByBarcode(barcode: string) {
    return safeQuery<InventoryItem>(async () => {
      const result = await supabase
        .from('inventory')
        .select('*')
        .eq('kode_barcode', barcode)
        .maybeSingle();
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async search(query: string, includeDiscontinued = false) {
    const safeQueryString = query.replace(/%/g, '').toLowerCase();

    let queryBuilder = supabase
      .from('inventory')
      .select('*, id_kategori:id_kategori(*)')
      .or(`nama_barang.ilike.%${safeQueryString}%,kode_barcode.ilike.%${safeQueryString}%`)
      .order('nama_barang');

    if (!includeDiscontinued) {
      queryBuilder = queryBuilder.eq('is_discontinued', false);
    }

    return safeQuery<InventoryItem[]>(async () => {
      const result = await queryBuilder.limit(100);
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async fuzzySearch(query: string, _inventoryList?: unknown[], limit = 20) {
    const queryLower = query.toLowerCase().trim();
    if (queryLower.length < 2) return { data: [], error: null };

    return safeQuery<Array<InventoryItem & { similarity: number }>>(async () => {
      const result = await supabase.rpc('search_inventory', {
        search_query: queryLower,
        limit_val: limit,
      });
      return {
        data: result.data as unknown as Array<InventoryItem & { similarity: number }> | null,
        error: result.error as Error | null,
      };
    });
  },

  async getByExactBarcode(barcode: string) {
    const normalizedBarcode = barcode.toUpperCase().trim();
    if (!normalizedBarcode) return { data: null, error: null };

    return safeQuery<InventoryItem>(async () => {
      const result = await supabase
        .from('inventory')
        .select('*, id_kategori:id_kategori(*)')
        .eq('kode_barcode', normalizedBarcode)
        .maybeSingle();
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async update(id: string, data: Database['public']['Tables']['inventory']['Update']) {
    const validation = validateInventoryUpdate(data);
    if (!validation.success) {
      return {
        data: null,
        error: { message: validation.error.issues[0]?.message || 'Data inventory tidak valid' },
      };
    }

    const query = supabase
      .from('inventory')
      .update(data)
      .eq('id', id)
      .select('*, id_kategori:id_kategori(*)')
      .single();
    return safeQuery<InventoryItem>(
      async () => {
        const result = await query;
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async create(data: {
    nama_barang: string;
    kode_barcode?: string;
    id_kategori?: string;
    kategori?: string;
    harga_beli_terakhir?: number;
    harga_jual?: number;
    diskon?: number;
  }) {
    const validation = validateInventoryItem(data);
    if (!validation.success) {
      return {
        data: null,
        error: { message: validation.error.issues[0]?.message || 'Data barang tidak valid' },
      };
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: new Error('User not authenticated') };
    }

    return safeQuery<InventoryItem>(
      async () => {
        const result = await supabase
          .from('inventory')
          .insert({
            nama_barang: data.nama_barang,
            kode_barcode: data.kode_barcode || 'AUTO-' + Date.now(),
            id_kategori: data.id_kategori || null,
            created_by: user.id,
            harga_beli_terakhir: data.harga_beli_terakhir ?? 0,
            harga_jual: data.harga_jual ?? 0,
            diskon: data.diskon ?? 0,
            stok: 0,
            minimum_stock: 0,
            unit: 'pcs',
          })
          .select('*, id_kategori:id_kategori(*)')
          .single();
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async checkCanDelete(id: string) {
    return safeQuery<InventoryDeletionCheck>(async () => {
      const result = await supabase.rpc('check_inventory_can_delete', { p_id: id });
      return {
        data: result.data as unknown as InventoryDeletionCheck | null,
        error: result.error as Error | null,
      };
    });
  },

  async checkBatchCanDelete(ids: string[]) {
    if (!ids || ids.length === 0) return { data: [], error: null };
    return safeQuery<InventoryDeletionCheck[]>(async () => {
      const result = await supabase.rpc('check_inventory_batch_can_delete', { p_ids: ids });
      return {
        data: (result.data || []) as unknown as InventoryDeletionCheck[],
        error: result.error as Error | null,
      };
    });
  },

  async delete(id: string) {
    return safeQuery<{ success: boolean; deleted_count: number }>(
      async () => {
        const result = await supabase.rpc('delete_inventory_item', { p_id: id });
        return {
          data: result.data as unknown as { success: boolean; deleted_count: number } | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async deleteBatch(ids: string[]) {
    if (!ids || ids.length === 0) return { data: { success: true, deleted_count: 0 }, error: null };
    return safeQuery<{ success: boolean; deleted_count: number }>(
      async () => {
        const result = await supabase.rpc('delete_inventory_batch', { p_ids: ids });
        return {
          data: result.data as unknown as { success: boolean; deleted_count: number } | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async mergeDuplicates(sourceIds: string[], targetId: string) {
    if (!sourceIds || sourceIds.length === 0) {
      return { data: null, error: new Error('Daftar barang duplikat tidak boleh kosong') };
    }
    if (!targetId) {
      return { data: null, error: new Error('Barang tujuan harus dipilih') };
    }
    return safeQuery<MergeInventoryResult>(
      async () => {
        const result = await supabase.rpc('merge_duplicate_inventory', {
          p_source_ids: sourceIds,
          p_target_id: targetId,
        });
        return {
          data: result.data as unknown as MergeInventoryResult | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async toggleDiscontinued(id: string) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: new Error('User not authenticated') };
    }

    return safeQuery<InventoryItem>(
      async () => {
        const result = await supabase
          .rpc('toggle_discontinued', { p_id: id, p_user: user.id })
          .single();
        return { data: result.data as unknown as InventoryItem | null, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async setDiscontinuedBatch(ids: string[], isDiscontinued: boolean) {
    if (!ids || ids.length === 0) {
      return {
        data: {
          success: true,
          updated_count: 0,
          skipped_count: 0,
          is_discontinued: isDiscontinued,
        } satisfies BulkDiscontinueResult,
        error: null,
      };
    }

    return safeQuery<BulkDiscontinueResult>(
      async () => {
        const result = await supabase.rpc('set_inventory_discontinued_batch', {
          p_ids: ids,
          p_is_discontinued: isDiscontinued,
        });
        return {
          data: result.data as unknown as BulkDiscontinueResult | null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async snoozeLowStock(id: string, days: number) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: new Error('User not authenticated') };

    return safeQuery<InventoryItem>(
      async () => {
        const result = await supabase
          .rpc('snooze_low_stock_item', { p_id: id, p_days: days, p_user: user.id })
          .single();
        return { data: result.data as unknown as InventoryItem | null, error: result.error as Error | null };
      },
      { isMutation: true }
    );
  },

  async snoozeLowStockBulk(ids: string[], days: number) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: new Error('User not authenticated') };

    const snoozedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    return safeQuery<any>(
      async () => {
        const result = await supabase
          .from('inventory')
          .update({
            snoozed_until: snoozedUntil,
            updated_by: user.id,
            updated_at: new Date().toISOString()
          })
          .in('id', ids);
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true }
    );
  },

  async getPurchaseHistory(inventory_id: string, options: { page?: number; limit?: number } = {}) {
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 10));
    const offset = (page - 1) * limit;

    return safeQuery<{ data: any[]; count: number; page: number; totalPages: number }>(async () => {
      const query = supabase
        .from('pembelian_items')
        .select(
          `
          id,
          qty,
          harga_beli,
          diskon,
          diskon_persen,
          harga_final,
          pembelian!inner (
            tanggal,
            supplier_nama
          )
        `,
          { count: 'exact' },
        )
        .eq('inventory_id', inventory_id)
        .range(offset, offset + limit - 1);

      // Using foreignTable for ordering if supported, fallback applied if error
      const result = await (query as any).order('tanggal', {
        referencedTable: 'pembelian',
        ascending: false,
      });

      const totalPages = Math.ceil((result.count || 0) / limit);

      const formattedData = (result.data || []).map((item: any) => {
        const hargaBeli = Number(item.harga_beli ?? 0);
        const diskon = Number(item.diskon ?? 0);
        const diskonPersen = Number(item.diskon_persen ?? 0);
        const hargaFinal =
          item.harga_final != null ? Number(item.harga_final) : Math.max(0, hargaBeli - diskon);

        return {
          id: item.id,
          qty: item.qty,
          harga_beli: hargaBeli,
          diskon,
          diskon_persen: diskonPersen,
          harga_final: hargaFinal,
          tanggal: item.pembelian?.tanggal,
          supplier_nama: item.pembelian?.supplier_nama,
        };
      });

      // In case ordering by foreign table doesn't work perfectly, we ensure it's sorted here
      formattedData.sort((a: any, b: any) => {
        return new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime();
      });

      return {
        data: {
          data: formattedData,
          count: result.count || 0,
          page,
          totalPages,
        },
        error: result.error as Error | null,
      };
    });
  },

  /**
   * Pencocokan eksistensi nama barang langsung ke database PostgreSQL (Bebas limit 1.000)
   */
  async checkBatchExistenceByName(
    names: string[],
    client?: SupabaseClient<Database>,
  ): Promise<{ existing: InventoryItem[]; missing: string[]; error: Error | null }> {
    if (!names || names.length === 0) return { existing: [], missing: [], error: null };

    const sb = client || supabase;
    const trimmedNames = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    const CHUNK_SIZE = 100;
    const existing: InventoryItem[] = [];

    try {
      for (let i = 0; i < trimmedNames.length; i += CHUNK_SIZE) {
        const chunk = trimmedNames.slice(i, i + CHUNK_SIZE);
        const { data, error } = await sb
          .from('inventory')
          .select('id, nama_barang, kode_barcode, harga_beli_terakhir, harga_jual, diskon, stok, unit, id_kategori')
          .in('nama_barang', chunk);

        if (error) throw error;
        if (data) existing.push(...(data as InventoryItem[]));
      }

      const existingNamesMap = new Set(
        existing.map((item) => item.nama_barang.toLowerCase().trim()),
      );
      const missing = trimmedNames.filter(
        (name) => !existingNamesMap.has(name.toLowerCase().trim()),
      );

      return { existing, missing, error: null };
    } catch (err: any) {
      return { existing: [], missing: names, error: err };
    }
  },

  async checkBatchExistence(
    names: string[],
    inventoryList: InventoryItem[],
  ): Promise<{ existing: InventoryItem[]; missing: string[]; error: Error | null }> {
    if (!names || names.length === 0) return { existing: [], missing: [], error: null };
    if (!inventoryList || inventoryList.length === 0)
      return { existing: [], missing: names, error: null };

    const existing: InventoryItem[] = [];
    const missing: string[] = [];

    const inventoryMap = new Map();
    inventoryList.forEach((item) => {
      inventoryMap.set(item.nama_barang.toLowerCase().trim(), item);
    });

    for (const name of names) {
      const lowerName = name.toLowerCase().trim();
      if (inventoryMap.has(lowerName)) {
        existing.push(inventoryMap.get(lowerName));
      } else {
        missing.push(name);
      }
    }

    const uniqueMissing = Array.from(new Set(missing));
    return { existing, missing: uniqueMissing, error: null };
  },

  async createBatch(
    items: {
      nama_barang: string;
      kode_barcode?: string;
      id_kategori?: string;
      harga_jual: number;
      harga_beli: number;
    }[],
  ) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: new Error('User not authenticated') };
    }

    return safeQuery<InventoryItem[]>(
      async () => {
        const payload = items.map((item, index) => ({
          nama_barang: item.nama_barang,
          kode_barcode: item.kode_barcode || 'AUTO-' + Date.now() + index,
          id_kategori: item.id_kategori || null,
          created_by: user.id,
          harga_beli_terakhir: item.harga_beli,
          harga_jual: item.harga_jual,
          diskon: 0,
          stok: 0,
          minimum_stock: 0,
          unit: 'pcs',
        }));

        const result = await supabase
          .from('inventory')
          .insert(payload)
          .select('*, id_kategori:id_kategori(*)');

        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async upsertBatch(
    items: {
      nama_barang: string;
      kode_barcode?: string;
      id_kategori?: string;
      harga_jual: number;
      harga_beli: number;
      stok?: number;
      diskon?: number;
    }[],
  ) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: new Error('User not authenticated') };
    }

    return safeQuery<InventoryItem[]>(
      async () => {
        const payload = items.map((item, index) => {
          return {
            nama_barang: item.nama_barang.trim(),
            kode_barcode: item.kode_barcode || 'AUTO-' + Date.now() + index,
            id_kategori: item.id_kategori || null,
            created_by: user.id,
            updated_by: user.id,
            updated_at: new Date().toISOString(),
            harga_beli_terakhir: item.harga_beli || 0,
            harga_jual: item.harga_jual || 0,
            diskon: item.diskon || 0,
            stok: item.stok || 0,
            minimum_stock: 0,
            unit: 'pcs',
          };
        });

        const result = await supabase
          .from('inventory')
          .upsert(payload, { onConflict: 'nama_barang', ignoreDuplicates: false })
          .select('*, id_kategori:id_kategori(*)');

        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },
};
