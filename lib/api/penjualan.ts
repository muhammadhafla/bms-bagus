import { supabase } from './client';
import { safeQuery } from './utils';

export interface PenjualanItem {
  inventory_id: string;
  barcode: string;
  nama_barang: string;
  qty: number;
  harga_jual: number;
  diskon: number;
  harga_final: number;
  subtotal: number;
  cost_at_sale: number;
  is_complimentary?: boolean;
}

export interface Penjualan {
  id: string;
  idempotency_key?: string | null;
  tanggal: string;
  items: PenjualanItem[];
  total: number;
  subtotal_sebelum_diskon?: number | null;
  diskon_nominal?: number | null;
  diskon_persen?: number | null;
  discount_member_amount?: number | null;
  payment_method?: string | null;
  cash_amount?: number | null;
  qris_amount?: number | null;
  kembalian?: number | null;
  member_id?: string | null;
  points_earned?: number | null;
  points_redeemed?: number | null;
  status?: string;
  paid_at?: string | null;
  created_by?: string | null;
  gudang_id?: string | null;
  gudang?: {
    id: string;
    nama: string;
    kode_gudang: string;
  } | null;
  profiles?: {
    nama?: string | null;
    username?: string | null;
  } | null;
  members?: {
    name?: string | null;
    whatsapp_number?: string | null;
  } | null;
}

export const penjualanApi = {
  async getAll(options?: {
    limit?: number;
    offset?: number;
    search?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    gudangId?: string;
    shiftId?: string;
  }) {
    try {
      const sortBy = options?.sortBy || 'created_at';
      const isAscending = options?.sortDir === 'asc';

      let query = supabase
        .from('penjualan')
        .select(
          '*, profiles:created_by(nama, username), members:member_id(name, whatsapp_number), gudang:gudang_id(id, nama, kode_gudang)',
          { count: 'exact' },
        )
        .order(sortBy, { ascending: isAscending });

      const limit = options?.limit || 10;
      const offset = options?.offset || 0;
      query = query.range(offset, offset + limit - 1);
      if (options?.search) {
        // Asumsi penjualan memiliki id (atau kolom lain) yang bisa dicari.
        query = query.ilike('id', `%${options.search}%`);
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
      if (options?.shiftId) {
        query = query.eq('shift_id', options.shiftId);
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

      return { data: result.data?.data || [], total: result.data?.count || 0, error: null };
    } catch (err: any) {
      console.error('Error fetching sales:', err);
      return { data: null, total: 0, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  async getCount(options?: {
    search?: string;
    startDate?: string;
    endDate?: string;
    gudangId?: string;
  }) {
    try {
      let query = supabase.from('penjualan').select('*', { count: 'exact', head: true });

      if (options?.search) {
        query = query.ilike('id', `%${options.search}%`);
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

      // head: true → data selalu null, count ada di response.count
      const { count, error } = await query;

      if (error) {
        return { data: 0, error: { message: error.message } };
      }

      return { data: count ?? 0, error: null };
    } catch (err: any) {
      return { data: 0, error: { message: err.message || 'Terjadi kesalahan' } };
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
      const saleResult = await safeQuery<any>(async () => {
        const result = await supabase
          .from('penjualan')
          .select(`
            *,
            profiles:created_by (
              nama,
              username
            ),
            members:member_id (
              name,
              whatsapp_number
            ),
            items:penjualan_items (*)
          `)
          .eq('id', id)
          .abortSignal(controller.signal)
          .single();
        return { data: result.data, error: result.error as Error | null };
      });

      if (saleResult.error) {
        return { data: null, error: { message: saleResult.error.message } };
      }

      const items = Array.isArray(saleResult.data?.items) ? saleResult.data.items : [];

      return {
        data: {
          ...saleResult.data,
          items,
        },
        error: null,
      };
    } catch (err: any) {
      console.error('Error fetching sale detail:', err);
      return { data: null, error: { message: err.message || 'Terjadi kesalahan' } };
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  },
};
