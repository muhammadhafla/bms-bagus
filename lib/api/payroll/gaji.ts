import { supabase } from '../client';
import { safeQuery } from '../utils';
import type { Database } from '@/types/supabase';

export interface SlipGaji {
  id: string;
  user_id: string;
  periode_bulan: string; // YYYY-MM
  total_hari_hadir: number;
  total_jam_telat: number;
  total_jam_lembur: number;
  total_gaji_harian: number;
  total_denda_telat: number;
  total_gaji_lembur: number;
  total_potongan_kasbon: number;
  tipe_gaji: 'harian' | 'bulanan';
  gaji_bulanan: number;
  total_hari_libur: number;
  total_potongan_libur: number;
  total_bonus: number;
  total_potongan_lain: number;
  gaji_bersih: number;
  status_pembayaran: 'draft' | 'dibayar';
  dibayar_pada: string | null;
  created_at: string;
  profiles?: {
    nama: string;
  } | null;
}

export interface GetGajiParams {
  periode?: string; // used for admin mostly
  page?: number;
  limit?: number;
  search?: string;
  status_pembayaran?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export interface GajiPaginatedResponse {
  data: SlipGaji[] | null;
  total: number;
  error: { message: string } | null;
  isPreview?: boolean;
}

export interface PeriodeSlipStats {
  periode: string;
  totalSlips: number;
  draftCount: number;
  dibayarCount: number;
  totalGajiBersih: number;
}

export interface TutupBukuBlockerEmployee {
  userId: string;
  nama: string;
  reason: 'gaji_bersih_negatif' | 'kredit_bulanan_negatif';
  amount: number;
}

export interface TutupBukuPreviewSummary {
  periode: string;
  totalKaryawanAktif: number;
  akanDiprosesCount: number;
  sudahDibayarAktifCount: number;
  slipDibayarTotalCount: number;
  draftExistingCount: number;
  bulananAkanDiprosesCount: number;
  harianAkanDiprosesCount: number;
  estimasiTotalGajiBersih: number;
  estimasiKreditGajiBulanan: number;
  blockers: TutupBukuBlockerEmployee[];
}

export const gajiApi = {
  /**
   * Ambil slip gaji saya (Untuk Karyawan)
   */
  async getMine(params: GetGajiParams = {}): Promise<GajiPaginatedResponse> {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) throw new Error('Not authenticated');

      const {
        page = 1,
        limit = 12,
        sortBy = 'periode_bulan',
        sortDir = 'desc'
      } = params;
      const offset = (page - 1) * limit;

      let query = supabase
        .from('slip_gaji')
        .select(`*, profiles(nama)`, { count: 'exact' })
        .eq('user_id', userId)
        .order(sortBy, { ascending: sortDir === 'asc' })
        .range(offset, offset + limit - 1);

      const result = await safeQuery(async () => {
        const res = await query;
        return { data: { items: res.data as SlipGaji[], total: res.count || 0 } as any, error: res.error as Error | null };
      });
      return { data: result.data?.items || [], total: result.data?.total || 0, error: result.error };
    } catch (err: any) {
      return { data: null, total: 0, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  /**
   * Ambil semua slip berdasarkan periode (Admin)
   */
  async getByPeriode(params: GetGajiParams): Promise<GajiPaginatedResponse> {
    try {
      const {
        periode,
        page = 1,
        limit = 20,
        search = '',
        status_pembayaran = 'all',
        sortBy = 'created_at',
        sortDir = 'desc'
      } = params;
      const offset = (page - 1) * limit;

      let query = supabase
        .from('slip_gaji')
        .select(`*, profiles!inner(nama)`, { count: 'exact' });
      
      if (periode) {
        query = query.eq('periode_bulan', periode);
      }
      
      if (status_pembayaran && status_pembayaran !== 'all') {
        query = query.eq('status_pembayaran', status_pembayaran);
      }

      if (search) {
        query = query.ilike('profiles.nama', `%${search}%`);
      }

      query = query.order(sortBy, { ascending: sortDir === 'asc' });
      query = query.range(offset, offset + limit - 1);

      const result = await safeQuery(async () => {
        const res = await query;
        return { data: { items: res.data as SlipGaji[], total: res.count || 0 } as any, error: res.error as Error | null };
      });
      
      let data = result.data?.items || [];
      let total = result.data?.total || 0;
      let isPreview = false;

      if (data.length === 0 && periode && (!status_pembayaran || status_pembayaran === 'all' || status_pembayaran === 'draft')) {
        const previewRes = await supabase.rpc('preview_gaji', { p_periode: periode });
        if (previewRes.data && previewRes.data.length > 0) {
           let previewData = previewRes.data as any[];
           
           if (search) {
              previewData = previewData.filter((d) =>
                (d.nama_karyawan || d.nama || '').toLowerCase().includes(search.toLowerCase()),
              );
           }
           
           previewData = previewData.map((d) => ({
              ...d,
              profiles: { nama: d.nama_karyawan || d.nama || 'Tanpa Nama' },
           }));

           previewData.sort((a, b) => {
             const valA = a[sortBy];
             const valB = b[sortBy];
             if (valA < valB) return sortDir === 'asc' ? -1 : 1;
             if (valA > valB) return sortDir === 'asc' ? 1 : -1;
             return 0;
           });

           total = previewData.length;
           data = previewData.slice(offset, offset + limit);
           isPreview = true;
        }
      }

      return { data, total, error: result.error, isPreview };
    } catch (err: any) {
      return { data: null, total: 0, error: { message: err.message || 'Terjadi kesalahan' }, isPreview: false };
    }
  },

  /**
   * Ambil atau generate slip gaji on-demand untuk karyawan tertentu (Admin)
   */
  async getOrGenerateSlip(userId: string, periode: string): Promise<{ data: SlipGaji | null; error: { message: string } | null }> {
    try {
      // 1. Cek apakah slip sudah ada di database dan sudah dibayar
      const { data: existing } = await supabase
        .from('slip_gaji')
        .select(`*, profiles(nama)`)
        .eq('user_id', userId)
        .eq('periode_bulan', periode)
        .maybeSingle();

      if (existing && existing.status_pembayaran === 'dibayar') {
        return { data: existing as SlipGaji, error: null };
      }

      // 2. Jika belum ada, panggil RPC preview_gaji untuk mendapatkan kalkulasi
      const previewRes = await supabase.rpc('preview_gaji', { p_periode: periode });
      if (previewRes.error) {
        throw new Error(previewRes.error.message || 'Gagal menghitung slip gaji');
      }

      const match = (previewRes.data as any[])?.find((item: any) => item.user_id === userId);
      if (!match) {
        throw new Error('Data slip gaji tidak ditemukan untuk karyawan ini pada periode tersebut.');
      }

      // 3. Auto-persist sebagai draft ke slip_gaji
      const insertPayload = {
        user_id: match.user_id,
        periode_bulan: match.periode_bulan,
        total_hari_hadir: match.total_hari_hadir,
        total_jam_telat: match.total_jam_telat,
        total_jam_lembur: match.total_jam_lembur,
        total_gaji_harian: match.total_gaji_harian,
        total_denda_telat: match.total_denda_telat,
        total_gaji_lembur: match.total_gaji_lembur,
        total_potongan_kasbon: match.total_potongan_kasbon,
        gaji_bersih: match.gaji_bersih,
        tipe_gaji: match.tipe_gaji,
        gaji_bulanan: match.gaji_bulanan,
        total_hari_libur: match.total_hari_libur,
        total_potongan_libur: match.total_potongan_libur,
        total_bonus: match.total_bonus,
        total_potongan_lain: match.total_potongan_lain,
        status_pembayaran: 'draft' as const,
      };

      const { data: savedSlip, error: insertError } = await supabase
        .from('slip_gaji')
        .upsert(insertPayload, { onConflict: 'user_id, periode_bulan' })
        .select(`*, profiles(nama)`)
        .single();

      if (insertError) {
        throw new Error(insertError.message || 'Gagal menyimpan draft slip gaji');
      }

      return { data: savedSlip as SlipGaji, error: null };
    } catch (err: any) {
      return { data: null, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  /**
   * Simpan Slip (Draft) / Generate (Admin)
   */
  async upsertSlip(payload: Partial<SlipGaji> & { user_id: string, periode_bulan: string }) {
    try {
      const { profiles: _profiles, ...dbFields } = payload;
      const upsertPayload: Database['public']['Tables']['slip_gaji']['Insert'] = dbFields;
      const result = await safeQuery(
        async () => {
          const res = await supabase
            .from('slip_gaji')
            .upsert(upsertPayload, { onConflict: 'user_id, periode_bulan' })
            .select()
            .single();
          return { data: res.data as SlipGaji, error: res.error as Error | null };
        },
        { isMutation: true }
      );
      return result;
    } catch (err: any) {
      return { data: null, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  /**
   * Update status pembayaran slip (Admin)
   */
  async updateStatus(id: string, status: 'draft' | 'dibayar') {
    try {
      const result = await safeQuery(
        async () => {
          const payload = {
            status_pembayaran: status,
            dibayar_pada: status === 'dibayar' ? new Date().toISOString() : null
          };
          const res = await supabase
            .from('slip_gaji')
            .update(payload)
            .eq('id', id)
            .select()
            .single();
          return { data: res.data as SlipGaji, error: res.error as Error | null };
        },
        { isMutation: true }
      );
      return result;
    } catch (err: any) {
      return { data: null, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  /**
   * Proses kalkulasi gaji otomatis via RPC (Admin)
   */
  async prosesKalkulasi(periode: string) {
    try {
      const result = await safeQuery(
        async () => {
          const res = await supabase.rpc('proses_gaji', { p_periode: periode });
          return { data: res.data, error: res.error as Error | null };
        },
        { isMutation: true }
      );
      return result;
    } catch (err: any) {
      return { data: null, error: { message: err.message || 'Terjadi kesalahan' } };
    }
  },

  /**
   * Ringkasan status slip gaji untuk satu periode (strip status di halaman Penggajian & Saldo)
   */
  async getPeriodeSlipStats(periode: string): Promise<PeriodeSlipStats> {
    const { data, error } = await supabase
      .from('slip_gaji')
      .select('status_pembayaran, gaji_bersih')
      .eq('periode_bulan', periode);

    if (error) throw error;

    const rows = data || [];
    let draftCount = 0;
    let dibayarCount = 0;
    let totalGajiBersih = 0;

    for (const row of rows) {
      if (row.status_pembayaran === 'dibayar') {
        dibayarCount += 1;
      } else {
        draftCount += 1;
      }
      totalGajiBersih += Number(row.gaji_bersih ?? 0) || 0;
    }

    return {
      periode,
      totalSlips: rows.length,
      draftCount,
      dibayarCount,
      totalGajiBersih,
    };
  },

  /**
   * Preview dampak Tutup Buku Gaji: gabungkan RPC preview_gaji + status aktual tabel slip_gaji
   * serta deteksi blocker constraint DB (gaji_bersih < 0 / kredit pokok bulanan < 0).
   */
  async getTutupBukuPreview(periode: string): Promise<TutupBukuPreviewSummary> {
    const [previewRes, slipRes] = await Promise.all([
      supabase.rpc('preview_gaji', { p_periode: periode }),
      supabase
        .from('slip_gaji')
        .select('user_id, status_pembayaran')
        .eq('periode_bulan', periode),
    ]);

    if (previewRes.error) {
      throw new Error(previewRes.error.message || 'Gagal menghitung preview gaji');
    }
    if (slipRes.error) {
      throw new Error(slipRes.error.message || 'Gagal memeriksa status slip gaji');
    }

    const existingSlips = slipRes.data || [];
    const statusByUser = new Map<string, string>();
    let slipDibayarTotalCount = 0;

    for (const slip of existingSlips) {
      statusByUser.set(slip.user_id, slip.status_pembayaran);
      if (slip.status_pembayaran === 'dibayar') {
        slipDibayarTotalCount += 1;
      }
    }

    const previewRows = Array.isArray(previewRes.data) ? previewRes.data : [];
    let akanDiprosesCount = 0;
    let sudahDibayarAktifCount = 0;
    let draftExistingCount = 0;
    let bulananAkanDiprosesCount = 0;
    let harianAkanDiprosesCount = 0;
    let estimasiTotalGajiBersih = 0;
    let estimasiKreditGajiBulanan = 0;
    const blockers: TutupBukuBlockerEmployee[] = [];

    for (const row of previewRows) {
      const existingStatus = statusByUser.get(row.user_id);
      if (existingStatus === 'dibayar') {
        sudahDibayarAktifCount += 1;
        continue;
      }
      if (existingStatus === 'draft') {
        draftExistingCount += 1;
      }

      akanDiprosesCount += 1;
      const nama = row.nama_karyawan || 'Tanpa Nama';
      const gajiBersih = Number(row.gaji_bersih ?? 0) || 0;
      const totalGajiHarian = Number(row.total_gaji_harian ?? 0) || 0;
      const totalPotonganLibur = Number(row.total_potongan_libur ?? 0) || 0;

      estimasiTotalGajiBersih += gajiBersih;

      if (row.tipe_gaji === 'bulanan') {
        bulananAkanDiprosesCount += 1;
        const kreditBulanan = totalGajiHarian - totalPotonganLibur;
        estimasiKreditGajiBulanan += kreditBulanan;
        if (kreditBulanan < 0) {
          blockers.push({
            userId: row.user_id,
            nama,
            reason: 'kredit_bulanan_negatif',
            amount: kreditBulanan,
          });
        }
      } else {
        harianAkanDiprosesCount += 1;
      }

      if (gajiBersih < 0) {
        blockers.push({
          userId: row.user_id,
          nama,
          reason: 'gaji_bersih_negatif',
          amount: gajiBersih,
        });
      }
    }

    return {
      periode,
      totalKaryawanAktif: previewRows.length,
      akanDiprosesCount,
      sudahDibayarAktifCount,
      slipDibayarTotalCount,
      draftExistingCount,
      bulananAkanDiprosesCount,
      harianAkanDiprosesCount,
      estimasiTotalGajiBersih,
      estimasiKreditGajiBulanan,
      blockers,
    };
  },
};
