import { supabase } from '../client';
import type { Database } from '@/types/supabase';
import {
  getPaginationRange,
  requireCurrentUserId,
  runPayrollPaginatedQuery,
  runPayrollQuery,
  toErrorMessage,
} from './_shared';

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

function formatPreviewRows(
  rows: Record<string, any>[],
  search: string,
  sortBy: string,
  sortDir: 'asc' | 'desc',
  offset: number,
  limit: number,
) {
  let previewData = rows;
  if (search) {
    const lowerSearch = search.toLowerCase();
    previewData = previewData.filter((d) =>
      (d.nama_karyawan || d.nama || '').toLowerCase().includes(lowerSearch),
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

  return {
    total: previewData.length,
    data: previewData.slice(offset, offset + limit) as SlipGaji[],
  };
}

export const gajiApi = {
  /**
   * Ambil slip gaji saya (Untuk Karyawan)
   */
  async getMine(params: GetGajiParams = {}): Promise<GajiPaginatedResponse> {
    try {
      const userId = await requireCurrentUserId();
      const { page = 1, limit = 12, sortBy = 'periode_bulan', sortDir = 'desc' } = params;
      const { from, to } = getPaginationRange(page, limit);

      return await runPayrollPaginatedQuery<SlipGaji>(() =>
        supabase
          .from('slip_gaji')
          .select('*, profiles(nama)', { count: 'exact' })
          .eq('user_id', userId)
          .order(sortBy, { ascending: sortDir === 'asc' })
          .range(from, to),
      );
    } catch (err) {
      return { data: null, total: 0, error: { message: toErrorMessage(err) } };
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
        sortDir = 'desc',
      } = params;
      const { from, to } = getPaginationRange(page, limit);

      let query = supabase.from('slip_gaji').select('*, profiles!inner(nama)', { count: 'exact' });
      if (periode) query = query.eq('periode_bulan', periode);
      if (status_pembayaran && status_pembayaran !== 'all') {
        query = query.eq('status_pembayaran', status_pembayaran);
      }
      if (search) query = query.ilike('profiles.nama', `%${search}%`);

      const result = await runPayrollPaginatedQuery<SlipGaji>(() =>
        query.order(sortBy, { ascending: sortDir === 'asc' }).range(from, to),
      );

      let data = result.data || [];
      let total = result.total;
      let isPreview = false;

      if (
        data.length === 0 &&
        periode &&
        (!status_pembayaran || status_pembayaran === 'all' || status_pembayaran === 'draft')
      ) {
        const previewRes = await supabase.rpc('preview_gaji', { p_periode: periode });
        if (previewRes.data && previewRes.data.length > 0) {
          const formatted = formatPreviewRows(
            previewRes.data as Record<string, any>[],
            search,
            sortBy,
            sortDir,
            from,
            limit,
          );
          data = formatted.data;
          total = formatted.total;
          isPreview = true;
        }
      }

      return { data, total, error: result.error, isPreview };
    } catch (err) {
      return {
        data: null,
        total: 0,
        error: { message: toErrorMessage(err) },
        isPreview: false,
      };
    }
  },

  /**
   * Ambil atau generate slip gaji on-demand untuk karyawan tertentu (Admin)
   */
  async getOrGenerateSlip(
    userId: string,
    periode: string,
  ): Promise<{ data: SlipGaji | null; error: { message: string } | null }> {
    try {
      const { data: existing } = await supabase
        .from('slip_gaji')
        .select('*, profiles(nama)')
        .eq('user_id', userId)
        .eq('periode_bulan', periode)
        .maybeSingle();

      if (existing && existing.status_pembayaran === 'dibayar') {
        return { data: existing as SlipGaji, error: null };
      }

      const previewRes = await supabase.rpc('preview_gaji', { p_periode: periode });
      if (previewRes.error) {
        throw new Error(previewRes.error.message || 'Gagal menghitung slip gaji');
      }

      const match = (previewRes.data as any[])?.find((item: any) => item.user_id === userId);
      if (!match) {
        throw new Error('Data slip gaji tidak ditemukan untuk karyawan ini pada periode tersebut.');
      }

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
        .select('*, profiles(nama)')
        .single();

      if (insertError) {
        throw new Error(insertError.message || 'Gagal menyimpan draft slip gaji');
      }

      return { data: savedSlip as SlipGaji, error: null };
    } catch (err) {
      return { data: null, error: { message: toErrorMessage(err) } };
    }
  },

  /**
   * Simpan Slip (Draft) / Generate (Admin)
   */
  async upsertSlip(payload: Partial<SlipGaji> & { user_id: string; periode_bulan: string }) {
    const { profiles: _profiles, ...dbFields } = payload;
    const upsertPayload: Database['public']['Tables']['slip_gaji']['Insert'] = dbFields;
    return runPayrollQuery<SlipGaji>(
      async () => {
        const res = await supabase
          .from('slip_gaji')
          .upsert(upsertPayload, { onConflict: 'user_id, periode_bulan' })
          .select()
          .single();
        return { data: res.data as SlipGaji, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },

  /**
   * Update status pembayaran slip (Admin)
   */
  async updateStatus(id: string, status: 'draft' | 'dibayar') {
    return runPayrollQuery<SlipGaji>(
      async () => {
        const res = await supabase
          .from('slip_gaji')
          .update({
            status_pembayaran: status,
            dibayar_pada: status === 'dibayar' ? new Date().toISOString() : null,
          })
          .eq('id', id)
          .select()
          .single();
        return { data: res.data as SlipGaji, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },

  /**
   * Proses kalkulasi gaji otomatis via RPC (Admin)
   */
  async prosesKalkulasi(periode: string) {
    return runPayrollQuery(
      async () => {
        const res = await supabase.rpc('proses_gaji', { p_periode: periode });
        return { data: res.data, error: res.error as Error | null };
      },
      { isMutation: true },
    );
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
