import { supabase } from '../client';
import {
  applyDateRange,
  countExactRows,
  fetchProfileNameMap,
  findProfileIdsByName,
  getPaginationRange,
  requireCurrentUserId,
  runPayrollQuery,
  runPayrollRpc,
  toErrorMessage,
} from './_shared';

export type JenisBanding = 'lupa_pulang' | 'koreksi_masuk' | 'lupa_absen';
export type StatusBanding = 'pending' | 'disetujui' | 'ditolak' | 'dibatalkan';

export interface BandingAbsen {
  id: string;
  user_id: string;
  kehadiran_id: string | null;
  tanggal: string;
  jenis_banding: JenisBanding;
  waktu_masuk_diajukan: string | null;
  waktu_pulang_diajukan: string | null;
  lokasi_id_diajukan: string | null;
  alasan: string;
  bukti_path: string | null;
  waktu_masuk_sebelum: string | null;
  waktu_pulang_sebelum: string | null;
  status_hadir_sebelum: string | null;
  status: StatusBanding;
  waktu_masuk_disetujui: string | null;
  waktu_pulang_disetujui: string | null;
  lokasi_id_disetujui: string | null;
  catatan_admin: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  profiles?: { nama: string } | null;
  reviewer?: { nama: string } | null;
  lokasi_diajukan?: { id: string; nama: string } | null;
  lokasi_disetujui?: { id: string; nama: string } | null;
}

export interface AjukanBandingParams {
  tanggal: string; // YYYY-MM-DD
  jenis_banding: JenisBanding;
  jam_masuk?: string | null; // HH:mm
  jam_pulang?: string | null; // HH:mm
  lokasi_id?: string | null;
  alasan: string;
  bukti_path?: string | null;
}

export interface ReviewBandingParams {
  id: string;
  keputusan: 'disetujui' | 'ditolak';
  jam_masuk?: string | null; // HH:mm
  jam_pulang?: string | null; // HH:mm
  lokasi_id?: string | null;
  catatan_admin?: string | null;
}

export interface PaginatedBandingAbsenParams {
  page?: number;
  limit?: number;
  status?: StatusBanding | 'all';
  search?: string;
  startDate?: string;
  endDate?: string;
  lokasiId?: string;
}

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BUKTI_BYTES = 5 * 1024 * 1024;
const BUCKET_NAME = 'banding-absen';

const BANDING_SELECT = `
  *,
  profiles:profiles!banding_absen_user_id_fkey(nama),
  reviewer:profiles!banding_absen_reviewed_by_fkey(nama),
  lokasi_diajukan:lokasi_kerja!banding_absen_lokasi_diajukan_fkey(id, nama),
  lokasi_disetujui:lokasi_kerja!banding_absen_lokasi_disetujui_fkey(id, nama)
`;

function toTimeWithSeconds(hhmm?: string | null): string | undefined {
  if (!hhmm) return undefined;
  const trimmed = hhmm.trim();
  if (!trimmed) return undefined;
  return trimmed.length === 5 ? `${trimmed}:00` : trimmed;
}

export const bandingAbsenApi = {
  /**
   * Unggah foto bukti ke bucket privat 'banding-absen' ({userId}/{uuid}.{ext})
   */
  async uploadBukti(file: File): Promise<{ path: string | null; error: { message: string } | null }> {
    try {
      if (!ALLOWED_MIME_TYPES.includes(file.type)) {
        return { path: null, error: { message: 'Format foto harus JPG, PNG, atau WebP.' } };
      }
      if (file.size > MAX_BUKTI_BYTES) {
        return { path: null, error: { message: 'Ukuran foto maksimal 5 MB.' } };
      }

      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        return { path: null, error: { message: 'Pengguna tidak terautentikasi.' } };
      }

      const extMap: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      };
      const ext = extMap[file.type] || 'jpg';
      const randomPart =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const filePath = `${userId}/${randomPart}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(filePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        return {
          path: null,
          error: { message: uploadError.message || 'Gagal mengunggah foto bukti.' },
        };
      }

      return { path: filePath, error: null };
    } catch (err) {
      return { path: null, error: { message: toErrorMessage(err, 'Gagal mengunggah foto bukti.') } };
    }
  },

  /**
   * Hapus foto bukti (best-effort cleanup)
   */
  async removeBukti(path: string): Promise<void> {
    if (!path) return;
    try {
      await supabase.storage.from(BUCKET_NAME).remove([path]);
    } catch {
      // Abaikan error cleanup best-effort
    }
  },

  /**
   * Buat signed URL sementara untuk melihat foto bukti privat
   */
  async getBuktiSignedUrl(
    path: string,
  ): Promise<{ url: string | null; error: { message: string } | null }> {
    try {
      const { data, error } = await supabase.storage.from(BUCKET_NAME).createSignedUrl(path, 3600);
      if (error) {
        return { url: null, error: { message: error.message || 'Gagal memuat foto bukti.' } };
      }
      return { url: data?.signedUrl || null, error: null };
    } catch (err) {
      return { url: null, error: { message: toErrorMessage(err, 'Gagal memuat foto bukti.') } };
    }
  },

  /**
   * Ajukan banding absen (Karyawan)
   */
  async ajukan(params: AjukanBandingParams) {
    return runPayrollRpc<BandingAbsen>(
      () =>
        supabase.rpc('ajukan_banding_absen', {
          p_tanggal: params.tanggal,
          p_jenis_banding: params.jenis_banding,
          p_jam_masuk: toTimeWithSeconds(params.jam_masuk),
          p_jam_pulang: toTimeWithSeconds(params.jam_pulang),
          p_lokasi_id: params.lokasi_id ?? undefined,
          p_alasan: params.alasan,
          p_bukti_path: params.bukti_path ?? undefined,
        }),
      { isMutation: true, fallbackMessage: 'Gagal mengajukan banding absen.' },
    );
  },

  /**
   * Batalkan pengajuan banding yang masih pending (Karyawan)
   */
  async batalkan(id: string, buktiPath?: string | null) {
    const result = await runPayrollRpc<BandingAbsen>(
      () => supabase.rpc('batalkan_banding_absen', { p_banding_id: id }),
      { isMutation: true, fallbackMessage: 'Gagal membatalkan pengajuan banding.' },
    );
    if (!result.error && buktiPath) {
      void this.removeBukti(buktiPath);
    }
    return result;
  },

  /**
   * Ambil riwayat banding milik user yang sedang login
   */
  async getMine(limit = 15) {
    return runPayrollQuery<BandingAbsen[]>(
      async () => {
        const userId = await requireCurrentUserId();
        const res = await supabase
          .from('banding_absen')
          .select(
            `
              *,
              reviewer:profiles!banding_absen_reviewed_by_fkey(nama),
              lokasi_diajukan:lokasi_kerja!banding_absen_lokasi_diajukan_fkey(id, nama),
              lokasi_disetujui:lokasi_kerja!banding_absen_lokasi_disetujui_fkey(id, nama)
            `,
          )
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(limit);

        return { data: (res.data || []) as BandingAbsen[], error: res.error as Error | null };
      },
      { fallbackMessage: 'Gagal memuat riwayat banding.' },
    );
  },

  /**
   * Ambil jumlah pengajuan banding pending (untuk badge tab & HRAlerts)
   */
  async getPendingCount(client?: any): Promise<{ count: number; error: Error | null }> {
    return countExactRows('banding_absen', { status: 'pending' }, client);
  },

  /**
   * Ambil daftar banding absen terpaginasi (Admin & Finance)
   */
  async getPaginated(params: PaginatedBandingAbsenParams) {
    const { page = 1, limit = 20, status = 'pending', search, startDate, endDate, lokasiId } = params;

    return runPayrollQuery<{ list: BandingAbsen[]; total: number }>(
      async () => {
        const userIdsFilter = await findProfileIdsByName(search);
        if (userIdsFilter !== null && userIdsFilter.length === 0) {
          return { data: { list: [] as BandingAbsen[], total: 0 }, error: null };
        }

        let query = supabase
          .from('banding_absen')
          .select(BANDING_SELECT, { count: 'exact' })
          .order('created_at', { ascending: false });

        if (userIdsFilter !== null) {
          query = query.in('user_id', userIdsFilter);
        }
        if (status && status !== 'all') {
          query = query.eq('status', status);
        }
        query = applyDateRange(query, startDate, endDate);
        if (lokasiId && lokasiId !== 'all') {
          query = query.or(`lokasi_id_diajukan.eq.${lokasiId},lokasi_id_disetujui.eq.${lokasiId}`);
        }

        const { from, to } = getPaginationRange(page, limit);
        const res = await query.range(from, to);
        if (res.error) return { data: null, error: res.error as Error };

        let listData = (res.data || []) as BandingAbsen[];
        if (listData.length > 0 && listData.some((d) => !d.profiles)) {
          const profileIds = listData.flatMap((d) =>
            [d.user_id, d.reviewed_by].filter((v): v is string => Boolean(v)),
          );
          const profileMap = await fetchProfileNameMap(profileIds, supabase, 'Unknown');
          if (Object.keys(profileMap).length > 0) {
            listData = listData.map((d) => ({
              ...d,
              profiles: d.profiles || profileMap[d.user_id] || null,
              reviewer: d.reviewer || (d.reviewed_by ? profileMap[d.reviewed_by] || null : null),
            }));
          }
        }

        return { data: { list: listData, total: res.count || 0 }, error: null };
      },
      { fallbackMessage: 'Gagal memuat daftar banding absen.' },
    );
  },

  /**
   * Tinjau pengajuan banding (Admin & Finance: 'disetujui' | 'ditolak')
   */
  async review(params: ReviewBandingParams) {
    return runPayrollRpc<BandingAbsen>(
      () =>
        supabase.rpc('review_banding_absen', {
          p_banding_id: params.id,
          p_keputusan: params.keputusan,
          p_jam_masuk: toTimeWithSeconds(params.jam_masuk),
          p_jam_pulang: toTimeWithSeconds(params.jam_pulang),
          p_lokasi_id: params.lokasi_id ?? undefined,
          p_catatan_admin: params.catatan_admin ?? undefined,
        }),
      { isMutation: true, fallbackMessage: 'Gagal meninjau banding absen.' },
    );
  },

  /**
   * Cek apakah sudah ada slip gaji berstatus draft / dibayar pada periode YYYY-MM
   */
  async getSlipStatusForPeriode(
    userId: string,
    periodeBulan: string,
  ): Promise<'draft' | 'dibayar' | null> {
    try {
      const { data, error } = await supabase
        .from('slip_gaji')
        .select('status_pembayaran')
        .eq('user_id', userId)
        .eq('periode_bulan', periodeBulan)
        .maybeSingle();

      if (error || !data) return null;
      return data.status_pembayaran === 'dibayar' ? 'dibayar' : 'draft';
    } catch {
      return null;
    }
  },
};

export const JENIS_BANDING_LABEL: Record<JenisBanding, string> = {
  lupa_pulang: 'Lupa Absen Pulang',
  koreksi_masuk: 'Koreksi Jam Masuk',
  lupa_absen: 'Lupa / Gagal Absen',
};

export function getTodayWibString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
}

export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getDaysDiffWib(dateStr: string, todayStr: string = getTodayWibString()): number {
  const [y1, m1, d1] = dateStr.split('-').map(Number);
  const [y2, m2, d2] = todayStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function formatTimeWibHHmm(isoString?: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh}:${mm}`;
}
