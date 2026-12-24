import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { fetchActivePromosMap } from '../promo-query';

function createPromoMockClient(responses: Array<{ data: unknown; error: unknown }>) {
  const calls: Array<Record<string, unknown>> = [];
  let callIndex = 0;

  const from = vi.fn(() => {
    const record: Record<string, unknown> = {};
    calls.push(record);
    const response = responses[Math.min(callIndex++, responses.length - 1)];

    const builder = {
      select: vi.fn((cols: string) => {
        record.select = cols;
        return builder;
      }),
      eq: vi.fn((col: string, val: unknown) => {
        record[`eq:${col}`] = val;
        return builder;
      }),
      lte: vi.fn((col: string, val: unknown) => {
        record[`lte:${col}`] = val;
        return builder;
      }),
      gte: vi.fn((col: string, val: unknown) => {
        record[`gte:${col}`] = val;
        return builder;
      }),
      gt: vi.fn((col: string, val: unknown) => {
        record[`gt:${col}`] = val;
        return builder;
      }),
      in: vi.fn((col: string, vals: unknown) => {
        record[`in:${col}`] = vals;
        return builder;
      }),
      then: (resolve: (value: unknown) => unknown, reject: (reason?: unknown) => unknown) =>
        Promise.resolve(response).then(resolve, reject),
    };

    return builder;
  });

  return {
    client: { from } as unknown as SupabaseClient<Database>,
    from,
    calls,
  };
}

describe('fetchActivePromosMap', () => {
  it('returns empty map without querying when inventoryIds is empty', async () => {
    const { client, from } = createPromoMockClient([]);
    const result = await fetchActivePromosMap(client, { inventoryIds: [] });
    expect(result).toEqual({});
    expect(from).not.toHaveBeenCalled();
  });

  it('filters active non-member promos with diskon_nominal > 0 and picks max per item', async () => {
    const nowIso = '2026-12-24T02:00:00.000Z';
    const { client, calls } = createPromoMockClient([
      {
        data: [
          { inventory_id: 'item-1', diskon_nominal: 10000 },
          { inventory_id: 'item-1', diskon_nominal: 20900 },
          { inventory_id: 'item-2', diskon_nominal: 0 },
        ],
        error: null,
      },
    ]);

    const result = await fetchActivePromosMap(client, {
      inventoryIds: ['item-1', 'item-2', 'item-1'],
      nowIso,
    });

    expect(result).toEqual({ 'item-1': 20900 });
    expect(calls).toHaveLength(1);
    expect(calls[0]['eq:promosi.status']).toBe('aktif');
    expect(calls[0]['eq:promosi.is_member_only']).toBe(false);
    expect(calls[0]['lte:promosi.tanggal_mulai']).toBe(nowIso);
    expect(calls[0]['gte:promosi.tanggal_selesai']).toBe(nowIso);
    expect(calls[0]['gt:diskon_nominal']).toBe(0);
    expect(calls[0]['in:inventory_id']).toEqual(['item-1', 'item-2']);
  });

  it('chunks inventoryIds beyond 150 items across parallel queries', async () => {
    const ids = Array.from({ length: 155 }, (_, i) => `item-${i}`);
    const { client, calls } = createPromoMockClient([
      { data: [{ inventory_id: 'item-0', diskon_nominal: 5000 }], error: null },
      { data: [{ inventory_id: 'item-154', diskon_nominal: 8000 }], error: null },
    ]);

    const result = await fetchActivePromosMap(client, { inventoryIds: ids });

    expect(calls).toHaveLength(2);
    expect((calls[0]['in:inventory_id'] as string[]).length).toBe(150);
    expect((calls[1]['in:inventory_id'] as string[]).length).toBe(5);
    expect(result).toEqual({ 'item-0': 5000, 'item-154': 8000 });
  });

  it('throws on Supabase query errors (fail-closed)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client } = createPromoMockClient([
      { data: null, error: new Error('network error') },
    ]);

    await expect(fetchActivePromosMap(client, { inventoryIds: ['item-1'] })).rejects.toThrow(
      'network error',
    );
    consoleSpy.mockRestore();
  });
});
