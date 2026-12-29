import { supabase } from './client';
import {
  applyTransactionFilters,
  executeHeadCount,
  executePagedSupabaseList,
  fetchWithAbortTimeout,
  safeSupabaseQuery,
} from './utils';
import { sanitizeSearchQuery } from '@/lib/utils';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function applyPenjualanSearch<T>(query: T, search?: string): T {
  if (!search) return query;
  const cleanSearch = sanitizeSearchQuery(search);
  if (!cleanSearch) return query;
  if (UUID_REGEX.test(cleanSearch)) {
    return (query as { eq: (col: string, val: string) => T }).eq('id', cleanSearch);
  }
  return (query as { ilike: (col: string, val: string) => T }).ilike(
    'nomor_struk',
    `%${cleanSearch}%`,
  );
}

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
      const limit = options?.limit || 10;
      const offset = options?.offset || 0;

      let query = supabase
        .from('penjualan')
        .select(
          'id, idempotency_key, tanggal, total, subtotal_sebelum_diskon, diskon_nominal, diskon_persen, discount_member_amount, payment_method, cash_amount, qris_amount, kembalian, member_id, points_earned, points_redeemed, status, paid_at, created_at, created_by, gudang_id, shift_id, nomor_struk, profiles:created_by(nama, username), members:member_id(name, whatsapp_number), gudang:gudang_id(id, nama, kode_gudang)',
          { count: 'exact' },
        )
        .order(sortBy, { ascending: isAscending })
        .range(offset, offset + limit - 1);

      query = applyPenjualanSearch(query, options?.search);
      query = applyTransactionFilters(query, options);

      return await executePagedSupabaseList<any>(query);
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
      let query = supabase.from('penjualan').select('id', { count: 'exact', head: true });
      query = applyPenjualanSearch(query, options?.search);
      query = applyTransactionFilters(query, options);
      return await executeHeadCount(query);
    } catch (err: any) {
      return { data: 0, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  async getById(id: string, externalSignal?: AbortSignal) {
    return fetchWithAbortTimeout(externalSignal, async (signal) => {
      try {
        const saleResult = await safeSupabaseQuery<any>(() =>
          supabase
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
            .abortSignal(signal)
            .single(),
        );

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
      }
    });
  },
};
