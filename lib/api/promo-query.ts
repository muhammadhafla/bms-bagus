import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import {
  buildActivePromosMap,
  chunkArray,
  dedupeIds,
  PROMO_QUERY_CHUNK_SIZE,
  type PromoItemRow,
} from '@/lib/utils/label-pricing';

export interface ActivePromosQueryOptions {
  inventoryIds?: readonly string[];
  includeMemberOnly?: boolean;
  nowIso?: string;
}

/**
 * Queries active promotions using the caller-provided Supabase client
 * (safe for both browser and server/admin clients).
 * Throws on Supabase errors so print flows fail closed.
 */
export async function fetchActivePromosMap(
  client: SupabaseClient<Database>,
  options?: ActivePromosQueryOptions,
): Promise<Record<string, number>> {
  const hasScopedIds = options?.inventoryIds !== undefined;
  const uniqueIds = hasScopedIds ? dedupeIds(options.inventoryIds ?? []) : [];

  if (hasScopedIds && uniqueIds.length === 0) {
    return {};
  }

  const nowIso = options?.nowIso ?? new Date().toISOString();
  const includeMemberOnly = options?.includeMemberOnly ?? false;

  const runQuery = async (idsChunk?: string[]): Promise<PromoItemRow[]> => {
    let query = client
      .from('promosi_items')
      .select(
        'inventory_id, diskon_nominal, promosi!inner(status, is_member_only, tanggal_mulai, tanggal_selesai)',
      )
      .eq('promosi.status', 'aktif')
      .lte('promosi.tanggal_mulai', nowIso)
      .gte('promosi.tanggal_selesai', nowIso)
      .gt('diskon_nominal', 0);

    if (!includeMemberOnly) {
      query = query.eq('promosi.is_member_only', false);
    }

    if (idsChunk && idsChunk.length > 0) {
      query = query.in('inventory_id', idsChunk);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching active promos:', error);
      throw error;
    }

    return (data ?? []) as PromoItemRow[];
  };

  if (!hasScopedIds) {
    const rows = await runQuery();
    return buildActivePromosMap(rows);
  }

  const chunks = chunkArray(uniqueIds, PROMO_QUERY_CHUNK_SIZE);
  const results = await Promise.all(chunks.map((chunk) => runQuery(chunk)));
  return buildActivePromosMap(results.flat());
}
