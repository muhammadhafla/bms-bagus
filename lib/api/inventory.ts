import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { supabase } from './client';
import { safeQuery } from './utils';
import { parseSearchTokens, type FilterMode } from '@/lib/utils/inventoryFilter';
import { validateInventoryItem, validateInventoryUpdate } from '@/lib/validation';
import { attachComplimentaryItems } from './complimentary';
import { generateAutoBarcode } from '@/lib/utils';

function generateUniqueBatchBarcode(categoryName: string | undefined, used: Set<string>): string {
  let candidate = generateAutoBarcode(categoryName);
  while (used.has(candidate)) {
    candidate = generateAutoBarcode(categoryName);
  }
  used.add(candidate);
  return candidate;
}
import {
  InventoryItem,
  InventoryDeletionCheck,
  MergeInventoryResult,
  BulkDiscontinueResult,
} from '@/types/inventory';

interface InventoryFilterQueryOptions {
  search?: string;
  categoryId?: string;
  categoryIds?: string[];
  categoryName?: string;
  categoryNames?: string[];
  categoryMode?: FilterMode;
}

async function resolveInventoryCategoryIds(
  sb: SupabaseClient<Database>,
  options: InventoryFilterQueryOptions,
): Promise<{ active: boolean; ids: string[]; impossibleInclude: boolean }> {
  const explicitIds = Array.from(
    new Set(
      [...(options.categoryIds || []), ...(options.categoryId ? [options.categoryId] : [])]
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  );

  const namesToResolve = Array.from(
    new Set(
      [...(options.categoryNames || []), ...(options.categoryName ? [options.categoryName] : [])]
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  );

  const active = explicitIds.length > 0 || namesToResolve.length > 0;
  if (!active) {
    return { active: false, ids: [], impossibleInclude: false };
  }

  let resolvedIds = [...explicitIds];

  if (resolvedIds.length === 0 && namesToResolve.length > 0) {
    if (namesToResolve.length === 1) {
      const catResult = await sb
        .from('kategori')
        .select('id')
        .eq('nama', namesToResolve[0])
        .maybeSingle();
      if (catResult.data?.id) {
        resolvedIds = [catResult.data.id];
      }
    } else {
      const catResult = await sb.from('kategori').select('id').in('nama', namesToResolve);
      if (catResult.data) {
        resolvedIds = catResult.data.map((row) => row.id).filter(Boolean);
      }
    }
  }

  const mode = options.categoryMode || 'include';
  if (mode === 'include' && resolvedIds.length === 0) {
    return { active: true, ids: [], impossibleInclude: true };
  }

  return { active: true, ids: resolvedIds, impossibleInclude: false };
}

function applyInventorySearchAndCategoryFilters<TQuery>(
  query: TQuery,
  resolvedCategoryIds: string[],
  options: Pick<InventoryFilterQueryOptions, 'search' | 'categoryMode'>,
): TQuery {
  let nextQuery: any = query;
  const { includeQuery, excludeTerms } = parseSearchTokens(options.search);

  if (includeQuery) {
    nextQuery = nextQuery.or(
      `nama_barang.ilike.%${includeQuery}%,kode_barcode.ilike.%${includeQuery}%`,
    );
  }

  for (const term of excludeTerms) {
    nextQuery = nextQuery
      .not('nama_barang', 'ilike', `%${term}%`)
      .or(`kode_barcode.is.null,kode_barcode.not.ilike.%${term}%`);
  }

  if (resolvedCategoryIds.length > 0) {
    if (options.categoryMode === 'exclude') {
      nextQuery = nextQuery.or(
        `id_kategori.is.null,id_kategori.not.in.(${resolvedCategoryIds.join(',')})`,
      );
    } else if (resolvedCategoryIds.length === 1) {
      nextQuery = nextQuery.eq('id_kategori', resolvedCategoryIds[0]);
    } else {
      nextQuery = nextQuery.in('id_kategori', resolvedCategoryIds);
    }
  }

  return nextQuery as TQuery;
}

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

  async getAllForMatching() {
    return safeQuery<InventoryItem[]>(async () => {
      const pageSize = 1000;
      const allItems: InventoryItem[] = [];
      let offset = 0;

      while (true) {
        const result = await supabase
          .from('inventory')
          .select(
            'id, nama_barang, kode_barcode, harga_beli_terakhir, harga_jual, unit, is_discontinued, id_kategori:id_kategori(id, nama)',
          )
          .order('nama_barang')
          .order('id')
          .range(offset, offset + pageSize - 1);

        if (result.error) {
          return { data: null, error: result.error as Error };
        }

        const batch = (result.data ?? []) as unknown as InventoryItem[];
        allItems.push(...batch);

        if (batch.length < pageSize) {
          break;
        }
        offset += pageSize;
      }

      return { data: allItems, error: null };
    });
  },

  async getByIds(ids: string[]) {
    if (!ids || ids.length === 0) return { data: [], error: null };
    return safeQuery<InventoryItem[]>(async () => {
      const result = await supabase
        .from('inventory')
        .select('*, id_kategori:id_kategori(*)')
        .in('id', ids);
      if (result.error || !result.data) {
        return { data: result.data, error: result.error as Error | null };
      }
      const enriched = await attachComplimentaryItems(supabase, result.data as InventoryItem[]);
      return { data: enriched, error: null };
    });
  },

  async getPaginated(
    options: {
      page?: number;
      limit?: number;
      search?: string;
      categoryId?: string;
      categoryIds?: string[];
      categoryName?: string;
      categoryNames?: string[];
      categoryMode?: FilterMode;
      lowStockOnly?: boolean;
      activeStatus?: 'all' | 'active' | 'discontinued';
      complimentaryFilter?: 'all' | 'with' | 'without';
      sortBy?: string;
      sortDir?: 'asc' | 'desc';
    },
    client?: SupabaseClient<Database>,
  ) {
    const sb = client || supabase;
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const offset = (page - 1) * limit;

    const { ids: resolvedCategoryIds, impossibleInclude } = await resolveInventoryCategoryIds(
      sb,
      options,
    );

    if (impossibleInclude) {
      return {
        data: [] as InventoryItem[],
        total: 0,
        page,
        limit,
        hasMore: false,
        error: null,
      };
    }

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

    if (options.activeStatus === 'active') {
      query = query.eq('is_discontinued', false);
    } else if (options.activeStatus === 'discontinued') {
      query = query.eq('is_discontinued', true);
    }

    if (options.complimentaryFilter === 'with') {
      query = query.eq('has_complimentary_items', true);
    } else if (options.complimentaryFilter === 'without') {
      query = query.eq('has_complimentary_items', false);
    }

    query = applyInventorySearchAndCategoryFilters(query, resolvedCategoryIds, options);

    const { data, count, error } = await query;

    if (error)
      return { data: [], total: 0, page, limit, hasMore: false, error: error as Error };

    const total = count || 0;
    const items = await attachComplimentaryItems(sb, (data || []) as InventoryItem[]);

    return {
      data: items,
      total,
      page,
      limit,
      hasMore: offset + items.length < total,
      error: null,
    };
  },

  async getLowStockCount(options: InventoryFilterQueryOptions = {}) {
    const { ids: resolvedCategoryIds, impossibleInclude } = await resolveInventoryCategoryIds(
      supabase,
      options,
    );

    if (impossibleInclude) {
      return 0;
    }

    let countQuery = supabase.rpc(
      'get_low_stock_items',
      {},
      { count: 'exact', head: true },
    );

    countQuery = applyInventorySearchAndCategoryFilters(countQuery, resolvedCategoryIds, options);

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
            kode_barcode: data.kode_barcode?.trim() || generateAutoBarcode(data.kategori),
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

  async updateCategoryBatch(ids: string[], kategoriId: string) {
    if (!ids || ids.length === 0) {
      return { data: { updated_count: 0 }, error: null };
    }

    return safeQuery<{ updated_count: number }>(
      async () => {
        const result = await supabase
          .from('inventory')
          .update({ id_kategori: kategoriId })
          .in('id', ids)
          .select('id');
        return {
          data: result.data ? { updated_count: result.data.length } : null,
          error: result.error as Error | null,
        };
      },
      { isMutation: true },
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
      kategori?: string;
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
        const usedBarcodes = new Set<string>(
          items.map((item) => item.kode_barcode?.trim()).filter(Boolean) as string[],
        );
        const payload = items.map((item) => ({
          nama_barang: item.nama_barang,
          kode_barcode:
            item.kode_barcode?.trim() || generateUniqueBatchBarcode(item.kategori, usedBarcodes),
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
      kategori?: string;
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
        const usedBarcodes = new Set<string>(
          items.map((item) => item.kode_barcode?.trim()).filter(Boolean) as string[],
        );
        const payload = items.map((item) => {
          return {
            nama_barang: item.nama_barang.trim(),
            kode_barcode:
              item.kode_barcode?.trim() || generateUniqueBatchBarcode(item.kategori, usedBarcodes),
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
