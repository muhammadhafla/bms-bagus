import { supabase } from './client';
import { safeQuery } from './utils';
import { sanitizeSearchQuery } from '@/lib/utils';
import { computeSelisihPembelian } from '@/lib/utils/pembelian-discount';
import { validatePembelianSubmit } from '@/lib/validation';

export interface PembelianItem {
  id?: string;
  pembelian_id?: string;
  inventory_id: string;
  barcode?: string;
  nama_barang: string;
  qty: number;
  harga_beli: number;
  harga_jual?: number;
  diskon: number;
  diskon_persen?: number;
  harga_final: number;
  subtotal: number;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
  updated_by?: string;
}

export interface Pembelian {
  id: string;
  idempotency_key: string;
  supplier_id: string | null;
  gudang_id?: string | null;
  gudang?: {
    id: string;
    nama: string;
    kode_gudang: string;
  } | null;
  tanggal: string;
  items: PembelianItem[];
  total: number;
  subtotal_sebelum_diskon?: number;
  diskon_nominal?: number;
  diskon_persen?: number;
  total_diskon_item?: number;
  total_bruto?: number;
  total_diskon?: number;
  total_supplier: number;
  potongan_retur?: number;
  selisih: number;
  created_at: string;
}

export interface PembelianWithDetails extends Pembelian {
  items: PembelianItem[];
  supplier_nama?: string;
  created_by_nama?: string;
}

export interface UpdateBatchInput {
  pembelian_id: string;
  supplier_id: string | null;
  tanggal: string;
  nomor_nota?: string;
  diskon_nominal?: number;
  diskon_persen?: number;
  total_supplier?: number;
  return_allocations?: Array<{ pembelian_return_id: string; nominal: number }>;
  items: Array<{
    id: string;
    pembelian_item_id?: string;
    nama_barang: string;
    qty: number;
    harga_beli: number;
    harga_final: number;
    harga_jual?: number;
    diskon?: number;
    diskon_persen?: number;
  }>;
}

export const purchasesApi = {
  async getAll(options?: {
    limit?: number;
    offset?: number;
    search?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    gudangId?: string;
  }) {
    try {
      const sortBy = options?.sortBy || 'created_at';
      const isAscending = options?.sortDir === 'asc';

      let query = supabase
        .from('pembelian')
        .select('*, gudang:gudang_id(id, nama, kode_gudang)', { count: 'exact' })
        .order(sortBy, { ascending: isAscending });

      const limit = options?.limit || 10;
      const offset = options?.offset || 0;
      query = query.range(offset, offset + limit - 1);
      if (options?.search) {
        const cleanSearch = sanitizeSearchQuery(options.search);
        if (cleanSearch) {
          query = query.or(
            `nomor_nota.ilike.%${cleanSearch}%,supplier_nama.ilike.%${cleanSearch}%`,
          );
        }
      }
      if (options?.startDate) {
        query = query.gte('tanggal', options.startDate);
      }
      if (options?.endDate) {
        query = query.lte('tanggal', options.endDate);
      }
      if (options?.gudangId) {
        query = query.eq('gudang_id', options.gudangId);
      }

      const result = await safeQuery<{ data: any[]; count: number | null }>(async () => {
        const res = await query;
        return {
          data: { data: res.data as any[], count: res.count },
          error: res.error as Error | null,
        };
      });

      if (result.error) {
        return { data: null, total: 0, error: { message: result.error.message } };
      }

      const formatted = (result.data?.data || []).map((item: any) => {
        const totalSistem = Number(item.total_sistem || 0);
        const totalDiskonItem = Number(item.total_diskon_item || 0);
        const diskonNominal = Number(item.diskon_nominal || 0);
        const diskonPersen = Number(item.diskon_persen || 0);
        const subtotalSebelumDiskon =
          item.subtotal_sebelum_diskon != null
            ? Number(item.subtotal_sebelum_diskon)
            : totalSistem;
        const totalDiskon = totalDiskonItem + diskonNominal;
        const totalBruto = subtotalSebelumDiskon + totalDiskonItem;
        const totalSupplier = Number(item.total_supplier || 0);

        return {
          id: item.id,
          idempotency_key: item.idempotency_key,
          supplier_id: item.supplier_id,
          gudang_id: item.gudang_id,
          gudang: item.gudang || null,
          tanggal: item.tanggal,
          total: totalSistem,
          subtotal_sebelum_diskon: subtotalSebelumDiskon,
          diskon_nominal: diskonNominal,
          diskon_persen: diskonPersen,
          total_diskon_item: totalDiskonItem,
          total_bruto: totalBruto,
          total_diskon: totalDiskon,
          total_supplier: totalSupplier,
          potongan_retur: Number(item.potongan_retur || 0),
          selisih: computeSelisihPembelian(item.total_supplier, totalSistem),
          created_at: item.created_at,
          nomor_nota: item.nomor_nota,
          supplier_nama: item.supplier_nama,
          note: item.note,
          created_by: item.created_by,
          created_by_nama: null,
        };
      });

      return { data: formatted, total: result.data?.count || 0, error: null };
    } catch (err: any) {
      console.error('Error fetching purchases:', err);
      return { data: null, total: 0, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  async getById(id: string, externalSignal?: AbortSignal) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const onExternalAbort = () => controller.abort();

    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    try {
      const purchaseResult = await safeQuery<any>(async () => {
        const result = await supabase
          .from('pembelian')
          .select(
            '*, gudang:gudang_id(id, nama, kode_gudang), items:pembelian_items(*, inventory(kode_barcode, harga_jual, harga_beli_terakhir)), return_allocations:pembelian_return_allocations(id, pembelian_return_id, nominal)',
          )
          .eq('id', id)
          .abortSignal(controller.signal)
          .single();
        return { data: result.data, error: result.error as Error | null };
      });

      if (purchaseResult.error) {
        return { data: null, error: { message: purchaseResult.error.message } };
      }

      const purchaseRow = purchaseResult.data || {};
      const rawItems = Array.isArray(purchaseRow.items) ? purchaseRow.items : [];

      const formattedItems = rawItems.map((item: any) => {
        const hargaBeli = Number(item.harga_beli ?? 0);
        const diskon = Number(item.diskon ?? 0);
        const diskonPersen = Number(item.diskon_persen ?? 0);
        const hargaFinal =
          item.harga_final != null ? Number(item.harga_final) : Math.max(0, hargaBeli - diskon);
        return {
          ...item,
          harga_beli: hargaBeli,
          diskon,
          diskon_persen: diskonPersen,
          harga_final: hargaFinal,
          barcode: item.inventory?.kode_barcode || item.barcode || '',
          kode_barcode: item.inventory?.kode_barcode || item.barcode || '',
          harga_jual: item.inventory?.harga_jual || 0,
          harga_beli_terakhir:
            item.inventory?.harga_beli_terakhir ?? hargaFinal,
        };
      });

      const totalSistem = Number(purchaseRow.total_sistem || 0);
      const computedItemsDiskon = formattedItems.reduce(
        (sum: number, it: any) => sum + (it.diskon || 0) * (it.qty || 0),
        0,
      );
      const totalDiskonItem = Math.max(
        Number(purchaseRow.total_diskon_item || 0),
        computedItemsDiskon,
      );
      const diskonNominal = Number(purchaseRow.diskon_nominal || 0);
      const diskonPersen = Number(purchaseRow.diskon_persen || 0);
      const subtotalSebelumDiskon =
        purchaseRow.subtotal_sebelum_diskon != null
          ? Number(purchaseRow.subtotal_sebelum_diskon)
          : totalSistem;
      const totalDiskon = totalDiskonItem + diskonNominal;
      const totalBruto = subtotalSebelumDiskon + totalDiskonItem;
      const totalSupplier = Number(purchaseRow.total_supplier || 0);

      return {
        data: {
          ...purchaseRow,
          items: formattedItems,
          total: totalSistem,
          subtotal_sebelum_diskon: subtotalSebelumDiskon,
          diskon_nominal: diskonNominal,
          diskon_persen: diskonPersen,
          total_diskon_item: totalDiskonItem,
          total_bruto: totalBruto,
          total_diskon: totalDiskon,
          total_supplier: totalSupplier,
          potongan_retur: Number(purchaseRow.potongan_retur || 0),
          return_allocations: Array.isArray(purchaseRow.return_allocations)
            ? purchaseRow.return_allocations
            : [],
          selisih: computeSelisihPembelian(purchaseRow.total_supplier, totalSistem),
          created_by_nama: null,
        },
        error: null,
      };
    } catch (err: any) {
      console.error('Error fetching purchase detail:', err);
      return { data: null, error: { message: err.message || 'Terjadi kesalahan' } };
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  },

  async getCount(options?: { search?: string; startDate?: string; endDate?: string }) {
    let query = supabase.from('pembelian').select('*', { count: 'exact', head: true });

    if (options?.search) {
      const cleanSearch = sanitizeSearchQuery(options.search);
      if (cleanSearch) {
        query = query.or(
          `nomor_nota.ilike.%${cleanSearch}%,supplier_nama.ilike.%${cleanSearch}%`,
        );
      }
    }
    if (options?.startDate) {
      query = query.gte('tanggal', options.startDate);
    }
    if (options?.endDate) {
      query = query.lte('tanggal', options.endDate);
    }

    // head: true → data selalu null, count ada di response.count
    const { count, error } = await query;

    if (error) {
      return { data: 0, error: { message: error.message } };
    }

    return { data: count ?? 0, error: null };
  },

  getSupplierItemHints: async (supplierId: string, limit = 120): Promise<string[]> => {
    if (!supplierId) return [];
    try {
      const { data: purchases, error: purchaseError } = await supabase
        .from('pembelian')
        .select('id')
        .eq('supplier_id', supplierId)
        .order('tanggal', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(20);

      if (purchaseError || !purchases || purchases.length === 0) {
        return [];
      }

      const purchaseIds = purchases.map((p) => p.id);
      const { data: items, error: itemsError } = await supabase
        .from('pembelian_items')
        .select('nama_barang')
        .in('pembelian_id', purchaseIds)
        .limit(500);

      if (itemsError || !items || items.length === 0) {
        return [];
      }

      const seen = new Set<string>();
      const hints: string[] = [];
      for (const row of items) {
        const name = String(row.nama_barang ?? '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        hints.push(name);
        if (hints.length >= limit) break;
      }

      return hints;
    } catch (err) {
      console.error('Error loading supplier item hints:', err);
      return [];
    }
  },
};

export const purchaseApi = {
  async submit(data: {
    supplier_id: string | null;
    supplier_nama?: string | null;
    tanggal: string;
    items: PembelianItem[];
    total_supplier: number;
    diskon_nominal?: number;
    diskon_persen?: number;
    note?: string;
    nomor_nota?: string;
    idempotency_key?: string;
    gudang_id?: string | null;
    return_allocations?: Array<{ pembelian_return_id: string; nominal: number }>;
  }) {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const userId = user?.id ?? null;

      if (!userId) {
        return { data: null, error: { message: 'User not authenticated' } };
      }

      // Validasi input dengan schema Zod terpusat
      const validation = validatePembelianSubmit(data);
      if (!validation.success) {
        return {
          data: null,
          error: { message: validation.error.issues[0]?.message || 'Data pembelian tidak valid' },
        };
      }

      // Kirim harga kotor (harga_beli) + diskon item; server menghitung harga_final & HPP real secara authoritative
      const itemsPayload = data.items.map((item) => ({
        inventory_id: item.inventory_id,
        nama_barang: item.nama_barang,
        qty: item.qty,
        harga: item.harga_beli ?? item.harga_final ?? 0,
        diskon: item.diskon || 0,
        diskon_persen: item.diskon_persen || 0,
        harga_jual: item.harga_jual,
      }));

      const result = await supabase.rpc('tambah_pembelian_batch_v3', {
        p_items: itemsPayload,
        // SQL function accepts NULL::uuid for purchases without a supplier, while generated RPC Args omits nullable when no DEFAULT exists
        p_supplier_id: (data.supplier_id ?? null) as unknown as string,
        p_tanggal: data.tanggal,
        p_user: userId,
        p_idempotency_key: data.idempotency_key,
        p_nomor_nota: data.nomor_nota || undefined,
        p_gudang_id: data.gudang_id || undefined,
        p_diskon_nominal: data.diskon_nominal || 0,
        p_diskon_persen: data.diskon_persen || 0,
        p_total_supplier: data.total_supplier > 0 ? data.total_supplier : undefined,
        p_return_allocations: data.return_allocations || [],
      });

      if (result.error) {
        console.error('RPC Error:', result.error);
        return { data: null, error: { message: result.error.message } };
      }

      return { data: { success: true, pembelian_id: result.data }, error: null };
    } catch (err: any) {
      console.error('Error submitting pembelian:', err);
      return { data: null, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  updateBatch: async (data: UpdateBatchInput) => {
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error('User not authenticated');

      const itemsPayload = data.items.map((item) => ({
        pembelian_item_id: item.pembelian_item_id,
        inventory_id: item.id,
        nama_barang: item.nama_barang,
        qty: item.qty,
        harga: item.harga_beli ?? item.harga_final ?? 0,
        harga_jual: item.harga_jual,
        diskon: item.diskon || 0,
        diskon_persen: item.diskon_persen || 0,
      }));

      const { data: response, error } = await supabase.rpc('update_pembelian_batch_v3', {
        p_pembelian_id: data.pembelian_id,
        p_items: itemsPayload,
        p_supplier_id: (data.supplier_id ?? null) as unknown as string,
        p_tanggal: data.tanggal,
        p_nomor_nota: data.nomor_nota || undefined,
        p_user: user.id,
        p_diskon_nominal: data.diskon_nominal || 0,
        p_diskon_persen: data.diskon_persen || 0,
        p_total_supplier:
          data.total_supplier != null && data.total_supplier > 0 ? data.total_supplier : undefined,
        p_return_allocations: data.return_allocations || [],
      });

      if (error) throw error;
      return { data: response, error: null };
    } catch (error) {
      console.error('Error updating purchase batch:', error);
      return { data: null, error: error as Error };
    }
  },
};
