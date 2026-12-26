import { format } from 'date-fns';
import { supabase } from '../client';
import type { Database } from '@/types/supabase';
import {
  applyDateRange,
  countExactRows,
  findProfileIdsByName,
  getPaginationRange,
  hydrateProfilesFallback,
  requireCurrentUserId,
  runPayrollQuery,
  runPayrollRpc,
} from './_shared';

export interface Kehadiran {
  id: string;
  user_id: string;
  tanggal: string;
  waktu_masuk: string | null;
  waktu_pulang: string | null;
  waktu_pulang_aktual?: string | null;
  status_hadir: 'hadir' | 'izin' | 'sakit' | 'alpha' | 'off';
  menit_kerja: number;
  menit_telat: number;
  menit_lembur_aktual: number;
  menit_lembur_disetujui: number | null;
  status_lembur: 'tidak_ada' | 'pending' | 'disetujui' | 'ditolak';
  status_pulang_awal?: 'tidak_ada' | 'pending' | 'disetujui_penuh' | 'disetujui_durasi' | 'ditolak';
  alasan_pulang_awal?: string | null;
  menit_pulang_awal?: number;
  catatan_admin?: string | null;
  created_at: string;
  lat_masuk?: number | null;
  lng_masuk?: number | null;
  accuracy_masuk?: number | null;
  lat_pulang?: number | null;
  lng_pulang?: number | null;
  accuracy_pulang?: number | null;
  lokasi_masuk_id?: string | null;
  lokasi_pulang_id?: string | null;
  lokasi_masuk?: {
    id: string;
    nama: string;
  } | null;
  lokasi_pulang?: {
    id: string;
    nama: string;
  } | null;
  profiles?: {
    nama: string;
  } | null;
}

export interface TodaySummary {
  tanggal: string;
  total_aktif: number;
  hadir_tepat: number;
  hadir_telat: number;
  total_hadir: number;
  izin: number;
  sakit: number;
  off: number;
  pending_lembur: number;
  pending_pulang_awal?: number;
  total_pulang_awal?: number;
  belum_hadir: number;
}

export interface PaginatedKehadiranParams {
  page?: number;
  limit?: number;
  search?: string;
  startDate?: string;
  endDate?: string;
  statusHadir?: string;
  lokasiId?: string;
  statusLembur?: string;
  statusPulangAwal?: string;
}

const KEHADIRAN_PERSONAL_SELECT = `
  *,
  lokasi_masuk:lokasi_kerja!kehadiran_lokasi_masuk_id_fkey(id, nama),
  lokasi_pulang:lokasi_kerja!kehadiran_lokasi_pulang_id_fkey(id, nama)
`;

const KEHADIRAN_ADMIN_SELECT = `
  *,
  profiles:profiles!kehadiran_user_id_fkey(nama),
  lokasi_masuk:lokasi_kerja!kehadiran_lokasi_masuk_id_fkey(id, nama),
  lokasi_pulang:lokasi_kerja!kehadiran_lokasi_pulang_id_fkey(id, nama)
`;

function applyKehadiranFilters<
  Q extends {
    gte: (col: string, val: string) => Q;
    lte: (col: string, val: string) => Q;
    eq: (col: string, val: string) => Q;
    or: (filters: string) => Q;
  },
>(
  query: Q,
  filters: Pick<
    PaginatedKehadiranParams,
    'startDate' | 'endDate' | 'statusHadir' | 'lokasiId' | 'statusLembur' | 'statusPulangAwal'
  >,
): Q {
  let next = applyDateRange(query, filters.startDate, filters.endDate);
  if (filters.statusHadir && filters.statusHadir !== 'all') {
    next = next.eq('status_hadir', filters.statusHadir);
  }
  if (filters.statusLembur && filters.statusLembur !== 'all') {
    next = next.eq('status_lembur', filters.statusLembur);
  }
  if (filters.statusPulangAwal && filters.statusPulangAwal !== 'all') {
    next = next.eq('status_pulang_awal', filters.statusPulangAwal);
  }
  if (filters.lokasiId && filters.lokasiId !== 'all') {
    next = next.or(`lokasi_masuk_id.eq.${filters.lokasiId},lokasi_pulang_id.eq.${filters.lokasiId}`);
  }
  return next;
}

async function fetchPendingKehadiran(statusColumn: 'status_lembur' | 'status_pulang_awal') {
  return runPayrollQuery<Kehadiran[]>(async () => {
    const res = await supabase
      .from('kehadiran')
      .select(KEHADIRAN_ADMIN_SELECT)
      .eq(statusColumn, 'pending')
      .order('tanggal', { ascending: false });

    if (res.error) return { data: null, error: res.error as Error };
    const listData = await hydrateProfilesFallback((res.data || []) as Kehadiran[]);
    return { data: listData, error: null };
  });
}

async function updateLemburStatus(
  id: string,
  menit_lembur_disetujui: number,
  status_lembur: 'disetujui' | 'ditolak',
) {
  return runPayrollQuery<Kehadiran>(
    async () => {
      const res = await supabase
        .from('kehadiran')
        .update({ menit_lembur_disetujui, status_lembur })
        .eq('id', id)
        .select()
        .single();
      return { data: res.data as Kehadiran, error: res.error as Error | null };
    },
    { isMutation: true },
  );
}

export const kehadiranApi = {
  /**
   * Cek status absensi hari ini (Apakah sudah absen masuk?)
   */
  async getTodayStatus() {
    return runPayrollQuery<Kehadiran | null>(async () => {
      const userId = await requireCurrentUserId();
      const dateStr = format(new Date(), 'yyyy-MM-dd');
      const res = await supabase
        .from('kehadiran')
        .select(KEHADIRAN_PERSONAL_SELECT)
        .eq('user_id', userId)
        .eq('tanggal', dateStr)
        .maybeSingle();
      return { data: res.data as Kehadiran | null, error: res.error as Error | null };
    });
  },

  /**
   * Absen Masuk dengan validasi GPS & Timezone WIB
   */
  async absenMasuk(
    lat: number,
    lng: number,
    accuracy?: number | null,
    status_hadir: 'hadir' | 'izin' | 'sakit' | 'alpha' | 'off' = 'hadir',
  ) {
    return runPayrollRpc<Kehadiran>(
      () =>
        supabase.rpc('absen_masuk_with_gps', {
          p_lat: lat,
          p_lng: lng,
          p_accuracy: accuracy ?? undefined,
          p_status_hadir: status_hadir,
        }),
      { isMutation: true, fallbackMessage: 'Terjadi kesalahan atau di luar area kerja' },
    );
  },

  /**
   * Absen Pulang dengan validasi GPS & Kalkulasi Server-Side
   */
  async absenPulang(
    id: string,
    lat: number,
    lng: number,
    accuracy?: number | null,
    alasanPulangAwal?: string | null,
  ) {
    return runPayrollRpc<Kehadiran>(
      () =>
        supabase.rpc('absen_pulang_with_gps', {
          p_kehadiran_id: id,
          p_lat: lat,
          p_lng: lng,
          p_accuracy: accuracy ?? undefined,
          p_alasan_pulang_awal: alasanPulangAwal ?? undefined,
        }),
      { isMutation: true, fallbackMessage: 'Terjadi kesalahan atau di luar area kerja' },
    );
  },

  /**
   * Ambil histori pribadi
   */
  async getMine(limit = 7) {
    return runPayrollQuery<Kehadiran[]>(async () => {
      const userId = await requireCurrentUserId();
      const res = await supabase
        .from('kehadiran')
        .select(KEHADIRAN_PERSONAL_SELECT)
        .eq('user_id', userId)
        .order('tanggal', { ascending: false })
        .limit(limit);
      return { data: res.data as Kehadiran[], error: res.error as Error | null };
    });
  },

  /**
   * Ambil lembur butuh tinjauan (Admin)
   */
  async getPendingLembur() {
    return fetchPendingKehadiran('status_lembur');
  },

  /**
   * Ambil daftar pulang awal yang butuh tinjauan (Admin)
   */
  async getPendingPulangAwal() {
    return fetchPendingKehadiran('status_pulang_awal');
  },

  /**
   * Ambil jumlah lembur yang butuh tinjauan (Ringan untuk Badge Counter)
   */
  async getPendingLemburCount(client?: any): Promise<{ count: number; error: Error | null }> {
    return countExactRows('kehadiran', { status_lembur: 'pending' }, client);
  },

  /**
   * Ambil jumlah pulang awal yang butuh tinjauan (Ringan untuk Badge Counter)
   */
  async getPendingPulangAwalCount(client?: any): Promise<{ count: number; error: Error | null }> {
    return countExactRows('kehadiran', { status_pulang_awal: 'pending' }, client);
  },

  /**
   * Review Pulang Awal (Admin: 'hitung_penuh' | 'sesuai_durasi' | 'ditolak')
   */
  async reviewPulangAwal(
    id: string,
    keputusan: 'hitung_penuh' | 'sesuai_durasi' | 'ditolak',
    catatan?: string,
  ) {
    return runPayrollRpc<Kehadiran>(
      () =>
        supabase.rpc('review_pulang_awal', {
          p_kehadiran_id: id,
          p_keputusan: keputusan,
          p_catatan_admin: catatan ?? undefined,
        }),
      { isMutation: true, fallbackMessage: 'Terjadi kesalahan saat mereview kepulangan awal' },
    );
  },

  /**
   * Bulk Review Pulang Awal (Admin)
   */
  async bulkReviewPulangAwal(ids: string[], keputusan: 'hitung_penuh' | 'sesuai_durasi') {
    return runPayrollRpc<number>(
      () =>
        supabase.rpc('bulk_review_pulang_awal', {
          p_ids: ids,
          p_keputusan: keputusan,
        }),
      { isMutation: true, fallbackMessage: 'Terjadi kesalahan saat mereview massal' },
    );
  },

  /**
   * Approve Lembur Single (Admin)
   */
  async approveLembur(id: string, menit_disetujui: number) {
    return updateLemburStatus(id, menit_disetujui, 'disetujui');
  },

  /**
   * Reject Lembur Single (Admin)
   */
  async rejectLembur(id: string) {
    return updateLemburStatus(id, 0, 'ditolak');
  },

  /**
   * Review Lembur (Admin: 'disetujui' | 'ditolak')
   */
  async reviewLembur(id: string, keputusan: 'disetujui' | 'ditolak', menitDisetujui?: number) {
    if (keputusan === 'ditolak') {
      return this.rejectLembur(id);
    }
    return this.approveLembur(id, menitDisetujui ?? 0);
  },

  /**
   * Bulk Approve Lembur (Admin)
   */
  async bulkApproveLembur(ids: string[]) {
    return runPayrollRpc<number>(
      () => supabase.rpc('bulk_approve_lembur', { p_ids: ids }),
      { isMutation: true, fallbackMessage: 'Terjadi kesalahan saat approve lembur massal' },
    );
  },

  /**
   * Ambil ringkasan statistik kehadiran hari ini (Live Summary Admin)
   */
  async getTodaySummary() {
    return runPayrollRpc<TodaySummary | null>(
      () => supabase.rpc('get_today_kehadiran_summary'),
      { fallbackMessage: 'Terjadi kesalahan saat memuat ringkasan' },
    );
  },

  /**
   * Ambil data kehadiran dengan Server-Side Pagination & Filtering (Admin)
   */
  async getPaginated(params: PaginatedKehadiranParams) {
    const {
      page = 1,
      limit = 20,
      search,
      startDate,
      endDate,
      statusHadir,
      lokasiId,
      statusLembur,
      statusPulangAwal,
    } = params;

    return runPayrollQuery<{ list: Kehadiran[]; total: number }>(async () => {
      const userIdsFilter = await findProfileIdsByName(search);
      if (userIdsFilter !== null && userIdsFilter.length === 0) {
        return { data: { list: [], total: 0 }, error: null };
      }

      let query = supabase
        .from('kehadiran')
        .select(KEHADIRAN_ADMIN_SELECT, { count: 'exact' })
        .order('tanggal', { ascending: false })
        .order('created_at', { ascending: false });

      if (userIdsFilter !== null) {
        query = query.in('user_id', userIdsFilter);
      }

      query = applyKehadiranFilters(query, {
        startDate,
        endDate,
        statusHadir,
        lokasiId,
        statusLembur,
        statusPulangAwal,
      });

      const { from, to } = getPaginationRange(page, limit);
      const res = await query.range(from, to);
      if (res.error) return { data: null, error: res.error as Error };

      const listData = await hydrateProfilesFallback((res.data || []) as Kehadiran[]);
      return { data: { list: listData, total: res.count || 0 }, error: null };
    });
  },

  /**
   * Ambil semua data kehadiran berdasarkan rentang tanggal untuk Ekspor (Admin)
   */
  async getAll(
    startDate?: string,
    endDate?: string,
    lokasiId?: string,
    statusHadir?: string,
    statusPulangAwal?: string,
  ) {
    return runPayrollQuery<Kehadiran[]>(async () => {
      let query = supabase
        .from('kehadiran')
        .select(KEHADIRAN_ADMIN_SELECT)
        .order('tanggal', { ascending: false })
        .order('created_at', { ascending: false });

      query = applyKehadiranFilters(query, {
        startDate,
        endDate,
        statusHadir,
        lokasiId,
        statusPulangAwal,
      });

      const res = await query;
      if (res.error) return { data: null, error: res.error as Error };
      const listData = await hydrateProfilesFallback((res.data || []) as Kehadiran[]);
      return { data: listData, error: null };
    });
  },

  /**
   * Update data kehadiran secara spesifik (Admin)
   */
  async updateKehadiran(id: string, payload: Partial<Kehadiran>) {
    const { profiles: _profiles, lokasi_masuk: _lm, lokasi_pulang: _lp, ...dbFields } = payload;
    const updatePayload: Database['public']['Tables']['kehadiran']['Update'] = dbFields;
    return runPayrollQuery<Kehadiran>(
      async () => {
        const res = await supabase
          .from('kehadiran')
          .update(updatePayload)
          .eq('id', id)
          .select()
          .single();
        return { data: res.data as Kehadiran, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },

  /**
   * Buat entri kehadiran baru (Admin)
   */
  async createKehadiran(payload: Omit<Kehadiran, 'id' | 'created_at' | 'profiles'>) {
    const { lokasi_masuk: _lm, lokasi_pulang: _lp, ...dbFields } = payload;
    const insertPayload: Database['public']['Tables']['kehadiran']['Insert'] = dbFields;
    return runPayrollQuery<Kehadiran>(
      async () => {
        const res = await supabase
          .from('kehadiran')
          .insert([insertPayload])
          .select()
          .single();
        return { data: res.data as Kehadiran, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },
};
