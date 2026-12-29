import { supabase } from './client';
import { safeQuery } from './utils';
import { fetchActivePromosMap, type ActivePromosQueryOptions } from './promo-query';
import { InventoryItem } from '@/types/inventory';

export interface Promo {
  id: string;
  nama: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  status: string;
  is_member_only?: boolean | null;
  created_at: string | null;
  updated_at: string | null;
  created_by?: string | null;
}

export interface PromoItem {
  id: string;
  promosi_id: string;
  inventory_id: string;
  diskon_nominal: number;
  created_at: string | null;
  inventory?: Partial<InventoryItem> | null;
}

const PROMO_COLUMNS =
  'id, nama, tanggal_mulai, tanggal_selesai, status, is_member_only, created_at, updated_at, created_by';

export const promoApi = {
  async getAll() {
    return safeQuery<Promo[]>(async () => {
      const result = await supabase
        .from('promosi')
        .select(PROMO_COLUMNS)
        .order('tanggal_mulai', { ascending: false });
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async getById(id: string) {
    return safeQuery<{ promo: Promo; items: PromoItem[] }>(async () => {
      const promoResult = await supabase
        .from('promosi')
        .select(PROMO_COLUMNS)
        .eq('id', id)
        .single();
      if (promoResult.error) return { data: null, error: promoResult.error as Error };

      const itemsResult = await supabase
        .from('promosi_items')
        .select(
          'id, promosi_id, inventory_id, diskon_nominal, created_at, inventory:inventory_id(id, kode_barcode, nama_barang, harga_jual, stok, unit, is_discontinued)',
        )
        .eq('promosi_id', id);

      if (itemsResult.error) return { data: null, error: itemsResult.error as Error };

      return {
        data: {
          promo: promoResult.data,
          items: itemsResult.data,
        },
        error: null,
      };
    });
  },

  async upsert(promo: Partial<Promo>, items: { inventory_id: string; diskon_nominal: number }[]) {
    return safeQuery<Promo>(async () => {
      if (!promo.nama || !promo.tanggal_mulai || !promo.tanggal_selesai) {
        throw new Error('Nama dan periode promo wajib diisi');
      }

      const { data, error } = await supabase.rpc('upsert_promosi_with_items', {
        p_id: promo.id ?? (null as unknown as string),
        p_nama: promo.nama,
        p_tanggal_mulai: promo.tanggal_mulai,
        p_tanggal_selesai: promo.tanggal_selesai,
        p_status: promo.status || 'aktif',
        p_is_member_only: promo.is_member_only ?? false,
        p_items: items || [],
      });

      if (error) return { data: null, error: error as Error };
      return { data: data as Promo, error: null };
    });
  },

  async delete(id: string) {
    return safeQuery(async () => {
      const { error } = await supabase.from('promosi').delete().eq('id', id);
      return { data: null, error: error as Error | null };
    });
  },

  async getActivePromosMap(options?: ActivePromosQueryOptions): Promise<Record<string, number>> {
    return fetchActivePromosMap(supabase, options);
  },
};
