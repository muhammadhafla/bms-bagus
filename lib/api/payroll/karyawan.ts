import { supabase } from '../client';
import type { Database } from '@/types/supabase';
import { requireCurrentUserId, runPayrollQuery } from './_shared';

export interface Karyawan {
  id: string;
  user_id: string;
  jam_masuk: string;
  jam_pulang: string;
  gaji_harian: number;
  denda_telat_per_jam: number;
  lembur_per_jam: number;
  tipe_gaji: 'harian' | 'bulanan';
  gaji_bulanan: number;
  jatah_libur_bulanan: number;
  nama_bank: string | null;
  no_rekening: string | null;
  status_karyawan: 'aktif' | 'nonaktif';
  created_at: string;
  updated_at: string;
  // join dengan profiles
  profiles?: {
    nama: string;
    email?: string;
  } | null;
}

const KARYAWAN_SELECT = '*, profiles!karyawan_user_id_fkey(nama, email)';

export const karyawanApi = {
  /**
   * Mengambil semua data karyawan (Untuk Admin)
   */
  async getAll() {
    return runPayrollQuery<Karyawan[]>(async () => {
      const res = await supabase
        .from('karyawan')
        .select(KARYAWAN_SELECT)
        .order('created_at', { ascending: false });
      return { data: res.data as Karyawan[], error: res.error as Error | null };
    });
  },

  /**
   * Mengambil profil karyawan saat ini (Untuk Karyawan)
   */
  async getMine() {
    return runPayrollQuery<Karyawan>(async () => {
      const userId = await requireCurrentUserId();
      const res = await supabase
        .from('karyawan')
        .select(KARYAWAN_SELECT)
        .eq('user_id', userId)
        .maybeSingle();
      return { data: res.data as Karyawan, error: res.error as Error | null };
    });
  },

  /**
   * Membuat atau Update data Karyawan (Hanya Admin)
   */
  async upsert(payload: Partial<Karyawan> & { user_id: string }) {
    const { profiles: _profiles, ...dbFields } = payload;
    const upsertPayload: Database['public']['Tables']['karyawan']['Insert'] = dbFields;
    return runPayrollQuery<Karyawan>(
      async () => {
        const res = await supabase
          .from('karyawan')
          .upsert(upsertPayload, { onConflict: 'user_id' })
          .select()
          .single();
        return { data: res.data as Karyawan, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },
};
