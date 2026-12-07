import { supabase } from '../client';

export type PayrollMutasiJenis = 'kredit' | 'debit';
export type PayrollMutasiKategori = 'gaji' | 'kasbon' | 'pencairan' | 'lainnya';
export type PayrollMutasiStatus = 'pending' | 'disetujui' | 'ditolak';

export interface PayrollMutasi {
  id: string;
  user_id: string;
  tanggal: string;
  jenis: PayrollMutasiJenis;
  kategori: PayrollMutasiKategori;
  nominal: number;
  keterangan: string | null;
  status: PayrollMutasiStatus;
  referensi_id: string | null;
  created_at: string;
  updated_at: string;
  profiles?: {
    nama: string | null;
    avatar_url: string | null;
    roles?: string[] | null;
  };
}

export interface PayrollSaldo {
  user_id: string;
  total_saldo: number;
}

export type PayrollBalanceFilter =
  | 'default'
  | 'dompet'
  | 'kasbon'
  | 'pending'
  | 'nonaktif'
  | 'all';

export type PayrollBalanceSort =
  | 'nama_asc'
  | 'nama_desc'
  | 'saldo_desc'
  | 'saldo_asc';

export interface PayrollBalanceItem {
  id: string;
  nama: string;
  jabatan: string;
  avatar_url: string | null;
  status_karyawan: 'aktif' | 'nonaktif';
  is_karyawan: boolean;
  total_saldo: number;
  pending_count: number;
}

export interface PayrollBalancesDashboardResponse {
  data: PayrollBalanceItem[];
  total: number;
  globalTotalDompet: number;
  globalTotalKasbon: number;
  globalPendingCount: number;
}

export interface EmployeeProfileSummary {
  id: string;
  nama: string | null;
  avatar_url: string | null;
  roles: string[] | null;
  status_karyawan: 'aktif' | 'nonaktif' | null;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function toWibRangeStart(dateStr: string): string {
  return DATE_ONLY_REGEX.test(dateStr) ? `${dateStr}T00:00:00+07:00` : dateStr;
}

export function toWibRangeEnd(dateStr: string): string {
  return DATE_ONLY_REGEX.test(dateStr) ? `${dateStr}T23:59:59.999+07:00` : dateStr;
}

function formatJabatan(roles?: string[] | null): string {
  if (!roles || roles.length === 0) return 'Staff';
  if (roles.includes('admin')) return 'Admin';
  const roleMap: Record<string, string> = {
    kepala_cabang: 'Kepala Cabang',
    kepala_gudang: 'Kepala Cabang',
    staff_gudang: 'Staf Gudang',
    kasir: 'Kasir',
    finance: 'Finance',
    staff: 'Staff',
  };
  return roles.map((r) => roleMap[r] || r).join(', ');
}

export const mutasiApi = {
  // Get all mutasi for the current user
  async getMine(params?: { page?: number; limit?: number }) {
    const page = params?.page || 1;
    const limit = params?.limit || 20;
    const offset = (page - 1) * limit;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error, count } = await supabase
      .from('payroll_mutasi')
      .select('*, profiles(nama, avatar_url, roles)', { count: 'exact' })
      .eq('user_id', user.id)
      .order('tanggal', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;
    return { data: data as PayrollMutasi[], total: count || 0 };
  },

  // Get current user mutasi by date range
  async getMyMutasiByRange(startDate: string, endDate: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('payroll_mutasi')
      .select('*')
      .eq('user_id', user.id)
      .gte('tanggal', toWibRangeStart(startDate))
      .lte('tanggal', toWibRangeEnd(endDate))
      .order('tanggal', { ascending: false });

    if (error) throw error;
    return { data: data as PayrollMutasi[] };
  },

  // Get mutasi for a specific user by date range (Admin only)
  async getByUserIdByRange(userId: string, startDate: string, endDate: string) {
    const { data, error } = await supabase
      .from('payroll_mutasi')
      .select('*')
      .eq('user_id', userId)
      .gte('tanggal', toWibRangeStart(startDate))
      .lte('tanggal', toWibRangeEnd(endDate))
      .order('tanggal', { ascending: false });

    if (error) throw error;
    return data as PayrollMutasi[];
  },

  // Get employee profile independently from mutasi list (Admin/Finance)
  async getEmployeeProfile(userId: string): Promise<EmployeeProfileSummary | null> {
    const [{ data: profile, error: profileErr }, { data: karyawan }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, nama, avatar_url, roles')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('karyawan')
        .select('status_karyawan')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

    if (profileErr) throw profileErr;
    if (!profile) return null;

    return {
      id: profile.id,
      nama: profile.nama,
      avatar_url: profile.avatar_url,
      roles: profile.roles,
      status_karyawan:
        karyawan?.status_karyawan === 'aktif' || karyawan?.status_karyawan === 'nonaktif'
          ? karyawan.status_karyawan
          : null,
    };
  },

  // Get mutasi for a specific user (Admin only)
  async getByUserId(userId: string, params?: { page?: number; limit?: number }) {
    const page = params?.page || 1;
    const limit = params?.limit || 20;
    const offset = (page - 1) * limit;

    const { data, error, count } = await supabase
      .from('payroll_mutasi')
      .select('*, profiles(nama, avatar_url, roles)', { count: 'exact' })
      .eq('user_id', userId)
      .order('tanggal', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;
    return { data: data as PayrollMutasi[], total: count || 0 };
  },

  // Get current user's saldo
  async getMySaldo() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('vw_payroll_saldo')
      .select('total_saldo')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) throw error;
    return (data?.total_saldo as number) || 0;
  },

  // Get saldo for a specific user (Admin only)
  async getSaldoByUserId(userId: string) {
    const { data, error } = await supabase
      .from('vw_payroll_saldo')
      .select('total_saldo')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    return (data?.total_saldo as number) || 0;
  },

  // Get all users' balances + global totals (Dashboard Keuangan)
  async getAllBalances(params?: {
    search?: string;
    filter?: PayrollBalanceFilter;
    sort?: PayrollBalanceSort;
    page?: number;
    limit?: number;
  }): Promise<PayrollBalancesDashboardResponse> {
    const page = params?.page || 1;
    const limit = params?.limit || 20;

    const { data, error } = await supabase.rpc('get_payroll_balances_dashboard', {
      p_search: params?.search?.trim() || undefined,
      p_filter: params?.filter || 'default',
      p_sort: params?.sort || 'nama_asc',
      p_page: page,
      p_limit: limit,
    });

    if (error) throw error;

    const payload = (data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : {}) as Record<string, unknown>;
    const rawItems = Array.isArray(payload.items) ? payload.items : [];

    const mapped: PayrollBalanceItem[] = rawItems.map((raw) => {
      const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const roles = Array.isArray(item.roles) ? (item.roles as string[]) : null;
      return {
        id: String(item.id || ''),
        nama: typeof item.nama === 'string' && item.nama.trim() ? item.nama : 'Tanpa Nama',
        jabatan: formatJabatan(roles),
        avatar_url: typeof item.avatar_url === 'string' ? item.avatar_url : null,
        status_karyawan: item.status_karyawan === 'aktif' ? 'aktif' : 'nonaktif',
        is_karyawan: Boolean(item.is_karyawan),
        total_saldo: Number(item.total_saldo ?? 0) || 0,
        pending_count: Number(item.pending_count ?? 0) || 0,
      };
    });

    return {
      data: mapped,
      total: Number(payload.total_count ?? 0) || 0,
      globalTotalDompet: Number(payload.global_total_dompet ?? 0) || 0,
      globalTotalKasbon: Number(payload.global_total_kasbon ?? 0) || 0,
      globalPendingCount: Number(payload.global_pending_count ?? 0) || 0,
    };
  },

  // Submit withdrawal / kasbon (Non-Admin)
  async requestPenarikan(nominal: number, keterangan: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('payroll_mutasi')
      .insert({
        user_id: user.id,
        jenis: 'debit',
        kategori: 'kasbon',
        nominal,
        keterangan,
        status: 'pending'
      })
      .select()
      .single();

    if (error) throw error;

    // Notifikasi push pengajuan kasbon ditangani oleh trigger DB pg_net (notify_admin_on_kasbon)
    return data;
  },

  // Approve withdrawal / pencairan (Admin)
  async approvePenarikan(id: string, options?: { disburseViaCashier?: boolean; gudangId?: string | null; shiftId?: string | null }) {
    if (options?.disburseViaCashier) {
      if (!options.shiftId) {
        throw new Error('Pilih shift kasir aktif terlebih dahulu untuk pencairan tunai laci.');
      }
      const { data, error } = await (supabase.rpc as any)('disburse_payroll_via_cashier', {
        p_mutasi_id: id,
        p_shift_id: options.shiftId,
        p_gudang_id: options.gudangId || null,
      });
      if (error) throw error;
      return data;
    }

    const { data, error } = await supabase
      .from('payroll_mutasi')
      .update({ status: 'disetujui' })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data;
  },
  
  // Reject withdrawal
  async rejectPenarikan(id: string) {
    const { data, error } = await supabase
      .from('payroll_mutasi')
      .update({ status: 'ditolak' })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Direct Payout / Kasbon by Admin
  async insertMutasi(args: {
    user_id: string;
    jenis: PayrollMutasiJenis;
    kategori: PayrollMutasiKategori;
    nominal: number;
    keterangan: string;
    status?: PayrollMutasiStatus;
    disburseViaCashier?: boolean;
    gudangId?: string | null;
    shiftId?: string | null;
  }) {
    const { disburseViaCashier, gudangId, shiftId, ...payload } = args;
    const targetStatus = payload.status || 'disetujui';
    const shouldDisburseViaCashier = Boolean(disburseViaCashier && targetStatus === 'disetujui');

    if (shouldDisburseViaCashier && !shiftId) {
      throw new Error('Pilih shift kasir aktif terlebih dahulu untuk pencairan tunai laci.');
    }

    const { data, error } = await supabase
      .from('payroll_mutasi')
      .insert({
        ...payload,
        status: shouldDisburseViaCashier ? 'pending' : targetStatus
      })
      .select()
      .single();

    if (error) throw error;

    if (shouldDisburseViaCashier && data?.id && shiftId) {
      const { error: rpcErr } = await (supabase.rpc as any)('disburse_payroll_via_cashier', {
        p_mutasi_id: data.id,
        p_shift_id: shiftId,
        p_gudang_id: gudangId || null,
      });
      if (rpcErr) {
        await supabase.from('payroll_mutasi').delete().eq('id', data.id);
        throw new Error(rpcErr.message || 'Gagal mencairkan mutasi melalui laci kasir.');
      }
      data.status = 'disetujui';
    }

    return data;
  }
};
