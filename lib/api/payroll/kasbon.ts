import { supabase } from '../client';
import { sanitizeSearchQuery } from '@/lib/utils';
import type { Database } from '@/types/supabase';
import {
  applyDateRange,
  CASHIER_SHIFT_REQUIRED_MESSAGE,
  countExactRows,
  executeCashierDisbursement,
  getPaginationRange,
  insertAndOptionallyDisburseMutasi,
  requireCurrentUserId,
  runPayrollPaginatedQuery,
  runPayrollQuery,
  type CashierDisburseOptions,
} from './_shared';

export interface Kasbon {
  id: string;
  user_id: string;
  tanggal: string;
  nominal: number;
  keterangan: string | null;
  status: 'pending' | 'disetujui' | 'ditolak';
  created_at: string;
  updated_at: string;
  // join
  profiles?: {
    nama: string;
    vw_payroll_saldo?: { total_saldo: number }[];
  } | null;
}

export interface GetKasbonParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  startDate?: string;
  endDate?: string;
}

export interface KasbonPaginatedResponse {
  data: Kasbon[] | null;
  total: number;
  error: { message: string } | null;
}

type KasbonStatusEnum = Database['public']['Enums']['payroll_mutasi_status'];

function buildKasbonBaseQuery(
  sb: typeof supabase,
  selectClause: string,
  params: GetKasbonParams,
  extraFilter?: (q: any) => any,
) {
  const {
    page = 1,
    limit = 20,
    status = 'all',
    sortBy = 'created_at',
    sortDir = 'desc',
    startDate,
    endDate,
  } = params;
  const { from, to } = getPaginationRange(page, limit);

  let query: any = sb
    .from('payroll_mutasi')
    .select(selectClause, { count: 'exact' })
    .eq('jenis', 'debit');

  if (status && status !== 'all') {
    query = query.eq('status', status as KasbonStatusEnum);
  }
  query = applyDateRange(query, startDate, endDate);
  if (extraFilter) query = extraFilter(query);
  return query.order(sortBy, { ascending: sortDir === 'asc' }).range(from, to);
}

async function attachBalancesToKasbon(sb: typeof supabase, items: Kasbon[]): Promise<Kasbon[]> {
  const userIds = Array.from(new Set(items.map((d) => d.user_id)));
  if (userIds.length === 0) return items;

  const { data: balancesData } = await sb
    .from('vw_payroll_saldo')
    .select('user_id, total_saldo')
    .in('user_id', userIds);

  if (!balancesData) return items;
  const balancesMap = new Map(balancesData.map((b) => [b.user_id, b.total_saldo]));
  return items.map((item) => {
    if (!item.profiles) return item;
    return {
      ...item,
      profiles: {
        ...item.profiles,
        vw_payroll_saldo: [{ total_saldo: balancesMap.get(item.user_id) || 0 }],
      },
    };
  });
}

export const kasbonApi = {
  /**
   * Mengambil riwayat kasbon/penarikan saya (Untuk Karyawan)
   */
  async getMine(params: GetKasbonParams = {}): Promise<KasbonPaginatedResponse> {
    try {
      const userId = await requireCurrentUserId();
      const query = buildKasbonBaseQuery(supabase, '*', params, (q) => {
        let next = q.eq('user_id', userId);
        if (params.search) next = next.ilike('keterangan', `%${params.search}%`);
        return next;
      });
      return await runPayrollPaginatedQuery<Kasbon>(() => query);
    } catch (err) {
      return {
        data: null,
        total: 0,
        error: { message: err instanceof Error ? err.message : 'Terjadi kesalahan' },
      };
    }
  },

  /**
   * Mengambil jumlah kasbon berstatus pending (Ringan untuk Badge Counter)
   */
  async getPendingCount(client?: any): Promise<{ count: number; error: Error | null }> {
    return countExactRows('payroll_mutasi', { jenis: 'debit', status: 'pending' }, client);
  },

  /**
   * Mengambil semua kasbon/penarikan (Untuk Admin, bisa filter pending)
   */
  async getAll(params: GetKasbonParams = {}, client?: any): Promise<KasbonPaginatedResponse> {
    const sb: typeof supabase = client || supabase;
    const query = buildKasbonBaseQuery(sb, '*, profiles!inner(nama)', params, (q) => {
      if (params.search) {
        const cleanSearch = sanitizeSearchQuery(params.search);
        if (cleanSearch) {
          return q.or(`keterangan.ilike.%${cleanSearch}%,profiles.nama.ilike.%${cleanSearch}%`);
        }
      }
      return q;
    });

    const result = await runPayrollPaginatedQuery<Kasbon>(() => query);
    if (!result.data || result.data.length === 0) return result;
    return {
      ...result,
      data: await attachBalancesToKasbon(sb, result.data),
    };
  },

  /**
   * Mengajukan kasbon baru (Karyawan)
   */
  async ajukanKasbon(nominal: number, keterangan: string) {
    return runPayrollQuery<Kasbon>(
      async () => {
        const userId = await requireCurrentUserId();
        const payload: Database['public']['Tables']['payroll_mutasi']['Insert'] = {
          user_id: userId,
          jenis: 'debit',
          kategori: 'kasbon',
          nominal,
          keterangan,
          status: 'pending',
        };
        const res = await supabase.from('payroll_mutasi').insert([payload]).select().single();
        return { data: res.data as Kasbon, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },

  /**
   * Membuat kasbon langsung (Admin)
   */
  async createAdmin(
    userId: string,
    nominal: number,
    keterangan: string,
    status: 'pending' | 'disetujui' = 'disetujui',
    options?: CashierDisburseOptions,
  ) {
    return runPayrollQuery<Kasbon>(
      async () => {
        await requireCurrentUserId();
        const shouldDisburseViaCashier = Boolean(
          options?.disburseViaCashier && status === 'disetujui',
        );
        const data = await insertAndOptionallyDisburseMutasi(
          {
            user_id: userId,
            jenis: 'debit',
            kategori: 'kasbon',
            nominal,
            keterangan,
            status,
          },
          shouldDisburseViaCashier,
          options,
          'Gagal mencairkan kasbon melalui laci kasir.',
        );
        return { data: data as Kasbon, error: null };
      },
      { isMutation: true },
    );
  },

  /**
   * Memperbarui status kasbon (Untuk Admin)
   */
  async updateStatus(
    id: string,
    status: 'disetujui' | 'ditolak',
    options?: CashierDisburseOptions,
  ) {
    return runPayrollQuery<Kasbon>(
      async () => {
        await requireCurrentUserId();
        if (status === 'disetujui' && options?.disburseViaCashier) {
          if (!options.shiftId) throw new Error(CASHIER_SHIFT_REQUIRED_MESSAGE);
          const { error: rpcErr } = await executeCashierDisbursement(
            id,
            options.shiftId,
            options.gudangId,
          );
          if (rpcErr) throw rpcErr;
          return { data: { id, status: 'disetujui' } as Kasbon, error: null };
        }

        const res = await supabase
          .from('payroll_mutasi')
          .update({ status })
          .eq('id', id)
          .select()
          .single();
        return { data: res.data as Kasbon, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },
};
