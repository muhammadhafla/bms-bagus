import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { supabase } from './client';
import { safeQuery } from './utils';
import type {
  ComplimentaryRuleItem,
  ComplimentaryParentRef,
  BulkComplimentaryResult,
} from '@/types/inventory';

export type ComplimentaryBulkMode = 'upsert' | 'replace' | 'clear';

export interface ComplimentaryRuleInput {
  child_inventory_id: string;
  qty: number;
}

const COMP_CHILD_SELECT =
  'id, parent_inventory_id, child_inventory_id, qty, is_active, child:inventory!inventory_complimentary_items_child_inventory_id_fkey(id, nama_barang, kode_barcode, harga_jual, stok, is_discontinued)';

const COMP_PARENT_SELECT =
  'id, parent_inventory_id, qty, is_active, parent:inventory!inventory_complimentary_items_parent_inventory_id_fkey(id, nama_barang, kode_barcode)';

export async function attachComplimentaryItems<
  T extends { id: string; has_complimentary_items?: boolean | null; complimentary_items?: ComplimentaryRuleItem[] },
>(sb: SupabaseClient<Database>, items: T[]): Promise<T[]> {
  const parentIds = items
    .filter((item) => Boolean(item.has_complimentary_items))
    .map((item) => item.id);

  if (parentIds.length === 0) return items;

  const { data, error } = await sb
    .from('inventory_complimentary_items')
    .select(COMP_CHILD_SELECT)
    .in('parent_inventory_id', parentIds)
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  if (error || !data) return items;

  const grouped = new Map<string, ComplimentaryRuleItem[]>();
  for (const row of data as unknown as ComplimentaryRuleItem[]) {
    const existing = grouped.get(row.parent_inventory_id);
    if (existing) {
      existing.push(row);
    } else {
      grouped.set(row.parent_inventory_id, [row]);
    }
  }

  return items.map((item) => ({
    ...item,
    complimentary_items: grouped.get(item.id) || [],
  }));
}

export const complimentaryApi = {
  async getByParentId(parentId: string) {
    return safeQuery<ComplimentaryRuleItem[]>(async () => {
      const result = await supabase
        .from('inventory_complimentary_items')
        .select(COMP_CHILD_SELECT)
        .eq('parent_inventory_id', parentId)
        .eq('is_active', true)
        .order('created_at', { ascending: true });

      return {
        data: (result.data as unknown as ComplimentaryRuleItem[]) || [],
        error: result.error as Error | null,
      };
    });
  },

  async getParentReferences(childId: string) {
    return safeQuery<ComplimentaryParentRef[]>(async () => {
      const result = await supabase
        .from('inventory_complimentary_items')
        .select(COMP_PARENT_SELECT)
        .eq('child_inventory_id', childId)
        .eq('is_active', true)
        .order('created_at', { ascending: true });

      return {
        data: (result.data as unknown as ComplimentaryParentRef[]) || [],
        error: result.error as Error | null,
      };
    });
  },

  async bulkSet(
    parentIds: string[],
    mode: ComplimentaryBulkMode,
    items: ComplimentaryRuleInput[] = [],
  ) {
    if (!parentIds || parentIds.length === 0) {
      return {
        data: null,
        error: new Error('Pilih minimal satu barang utama'),
      };
    }

    if (mode !== 'clear' && (!items || items.length === 0)) {
      return {
        data: null,
        error: new Error('Pilih minimal satu item pelengkap gratis'),
      };
    }

    return safeQuery<BulkComplimentaryResult>(
      async () => {
        const normalizedItems = items.map((item) => ({
          child_inventory_id: item.child_inventory_id,
          qty: Math.max(1, Math.floor(Number(item.qty) || 1)),
        }));

        const res = await supabase.rpc('bulk_set_complimentary_items', {
          p_parent_ids: parentIds,
          p_mode: mode,
          p_items: normalizedItems as unknown as Database['public']['Tables']['inventory']['Row'] extends never
            ? never
            : any,
        });

        return {
          data: res.data as unknown as BulkComplimentaryResult | null,
          error: res.error as Error | null,
        };
      },
      { isMutation: true },
    );
  },

  async syncForParent(parentId: string, items: ComplimentaryRuleInput[]) {
    return this.bulkSet([parentId], items.length === 0 ? 'clear' : 'replace', items);
  },
};
