import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  createServerSupabaseClientMock,
  getUserMock,
  profileMaybeSingleMock,
  rpcMock,
} = vi.hoisted(() => ({
  createServerSupabaseClientMock: vi.fn(),
  getUserMock: vi.fn(),
  profileMaybeSingleMock: vi.fn(),
  rpcMock: vi.fn(),
}));

vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

import { GET as exportAnalyticsCsv } from '../_handlers/export/analytics-csv';

const VALID_UUID = '123e4567-e89b-42d3-a456-426614174000';

describe('GET /api/export/analytics/csv', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: VALID_UUID } } });
    profileMaybeSingleMock.mockResolvedValue({
      data: { roles: ['kasir'] },
    });

    createServerSupabaseClientMock.mockResolvedValue({
      auth: { getUser: getUserMock },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: profileMaybeSingleMock,
          }),
        }),
      }),
      rpc: rpcMock,
    });
  });

  it('rejects invalid type or malformed date with 400 and unauthenticated with 401', async () => {
    const badTypeRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=invalid'),
    );
    expect(badTypeRes.status).toBe(400);

    const badDateRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=sales&startDate=07-12-2026'),
    );
    expect(badDateRes.status).toBe(400);

    getUserMock.mockResolvedValueOnce({ data: { user: null } });
    const unauthRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=sales&startDate=2026-12-01'),
    );
    expect(unauthRes.status).toBe(401);
  });

  it('rejects non-admin/finance role with 403', async () => {
    const forbiddenRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=profit'),
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it('streams sanitized UTF-8 BOM CSV for inventory value across multiple chunks', async () => {
    profileMaybeSingleMock.mockResolvedValue({ data: { roles: ['finance'] } });

    const chunk1 = Array.from({ length: 1001 }, (_, idx) => ({
      id: `id-${idx}`,
      barcode: `BR-${idx}`,
      nama_barang: idx === 0 ? '=CMD()' : `Barang ${idx}`,
      kategori: 'ATK',
      stok: 10,
      harga_beli: 5000,
      harga_jual: 7000,
      total_value: 50000,
    }));
    const chunk2 = [
      {
        id: 'id-1001',
        barcode: 'BR-1001',
        nama_barang: 'Barang Terakhir',
        kategori: 'ATK',
        stok: 5,
        harga_beli: 2000,
        harga_jual: 3000,
        total_value: 10000,
      },
    ];

    rpcMock
      .mockResolvedValueOnce({ data: chunk1, error: null })
      .mockResolvedValueOnce({ data: chunk2, error: null });

    const res = await exportAnalyticsCsv(
      new Request(`http://localhost/api/export/analytics/csv?type=value&gudangId=${VALID_UUID}`),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Truncated')).toBe('false');
    expect(rpcMock).toHaveBeenCalledTimes(2);
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'get_inventory_value_paginated', {
      p_gudang_id: VALID_UUID,
      p_page: 1,
      p_limit: 1000,
    });

    const buf = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(buf.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder('utf-8').decode(buf);
    expect(text).toContain("'=CMD()");
    expect(text).toContain('Barang Terakhir');
  });

  it('exports top_items with barcode, kategori, and sortBy param', async () => {
    profileMaybeSingleMock.mockResolvedValue({ data: { roles: ['admin'] } });
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          inventory_id: 'inv-1',
          barcode: '899123',
          nama_barang: 'Pulpen',
          kategori: 'ATK',
          total_qty: 20,
          total_sales: 100000,
          total_profit: 40000,
        },
      ],
      error: null,
    });

    const res = await exportAnalyticsCsv(
      new Request(
        `http://localhost/api/export/analytics/csv?type=top_items&sortBy=profit&gudangId=${VALID_UUID}`,
      ),
    );
    expect(res.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith('get_top_selling_items_v2', {
      p_start_date: undefined,
      p_end_date: undefined,
      p_category_id: undefined,
      p_gudang_id: VALID_UUID,
      p_sort_by: 'profit',
      p_page: 1,
      p_limit: 1000,
    });
    const text = await res.text();
    expect(text).toContain('899123');
    expect(text).toContain('ATK');
  });
});
