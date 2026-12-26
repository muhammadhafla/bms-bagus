import { supabase } from '../client';
import { runPayrollQuery } from './_shared';

export interface LokasiKerja {
  id: string;
  nama: string;
  latitude: number;
  longitude: number;
  radius_meter: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export const lokasiKerjaApi = {
  /**
   * Get all active lokasi_kerja
   */
  async getActive() {
    return runPayrollQuery<LokasiKerja[]>(async () => {
      const res = await supabase
        .from('lokasi_kerja')
        .select('*')
        .eq('is_active', true)
        .order('nama', { ascending: true });
      return { data: res.data as LokasiKerja[], error: res.error as Error | null };
    });
  },

  /**
   * Admin: Get all lokasi_kerja
   */
  async getAll() {
    return runPayrollQuery<LokasiKerja[]>(async () => {
      const res = await supabase
        .from('lokasi_kerja')
        .select('*')
        .order('nama', { ascending: true });
      return { data: res.data as LokasiKerja[], error: res.error as Error | null };
    });
  },

  /**
   * Admin: Create lokasi_kerja
   */
  async create(payload: Omit<LokasiKerja, 'id' | 'created_at' | 'updated_at'>) {
    return runPayrollQuery<LokasiKerja>(
      async () => {
        const res = await supabase.from('lokasi_kerja').insert([payload]).select().single();
        return { data: res.data as LokasiKerja, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },

  /**
   * Admin: Update lokasi_kerja
   */
  async update(id: string, payload: Partial<LokasiKerja>) {
    return runPayrollQuery<LokasiKerja>(
      async () => {
        const res = await supabase
          .from('lokasi_kerja')
          .update(payload)
          .eq('id', id)
          .select()
          .single();
        return { data: res.data as LokasiKerja, error: res.error as Error | null };
      },
      { isMutation: true },
    );
  },
};
