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

  it('streams sanitized UTF-8 BOM CSV for inventory value across multiple chunks via v2 RPC', async () => {
    profileMaybeSingleMock.mockResolvedValue({ data: { roles: ['finance'] } });

    const chunk1 = Array.from({ length: 1000 }, (_, idx) => ({
      id: `id-${idx}`,
      barcode: `BR-${idx}`,
      nama_barang: idx === 0 ? '=CMD()' : `Barang ${idx}`,
      kategori: 'ATK',
      stok: 10,
      harga_beli: 5000,
      harga_jual: 7000,
      total_value: 50000,
      total_retail_value: 70000,
      potential_profit: 20000,
    }));
    const chunk2 = [
      {
        id: 'id-1000',
        barcode: 'BR-1000',
        nama_barang: 'Barang Terakhir',
        kategori: 'ATK',
        stok: 5,
        harga_beli: 2000,
        harga_jual: 3000,
        total_value: 10000,
        total_retail_value: 15000,
        potential_profit: 5000,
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
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'get_inventory_value_v2', {
      p_gudang_id: VALID_UUID,
      p_category_id: undefined,
      p_search: undefined,
      p_sort_by: 'value_desc',
      p_page: 1,
      p_limit: 1000,
    });

    const buf = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(buf.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder('utf-8').decode(buf);
    expect(text).toContain("'=CMD()");
    expect(text).toContain('Barang Terakhir');
  });

  it('exports top_items via get_top_selling_items_v4 with sortBy, search, stockFilter, and itemType', async () => {
    profileMaybeSingleMock.mockResolvedValue({ data: { roles: ['admin'] } });
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          inventory_id: 'inv-1',
          barcode: '899123',
          nama_barang: 'Pulpen',
          kategori: 'ATK',
          current_stock: 5,
          total_qty: 20,
          regular_qty: 15,
          complimentary_qty: 5,
          total_sales: 100000,
          total_profit: 40000,
          margin_pct: 40,
          revenue_share_pct: 100,
        },
      ],
      error: null,
    });

    const res = await exportAnalyticsCsv(
      new Request(
        `http://localhost/api/export/analytics/csv?type=top_items&sortBy=profit&gudangId=${VALID_UUID}&search=pulpen&stockFilter=low&itemType=complimentary`,
      ),
    );
    expect(res.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith('get_top_selling_items_v4', {
      p_start_date: undefined,
      p_end_date: undefined,
      p_category_id: undefined,
      p_gudang_id: VALID_UUID,
      p_sort_by: 'profit',
      p_search: 'pulpen',
      p_stock_filter: 'low',
      p_item_type: 'complimentary',
      p_page: 1,
      p_limit: 1000,
    });
    const text = await res.text();
    expect(text).toContain('899123');
    expect(text).toContain('ATK');
    expect(text).toContain('Qty Reguler');
    expect(text).toContain('Qty Pelengkap');
  });

  it('exports stock mutations via get_stock_mutations_v2 with tipe and search filters', async () => {
    profileMaybeSingleMock.mockResolvedValue({ data: { roles: ['admin'] } });
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          created_at: '2026-12-10T04:00:00',
          gudang_nama: 'Pusat',
          barcode: '111',
          nama_barang: 'Kertas A4',
          direction: 'out',
          qty_mutation: -3,
          referensi: 'Stok Opname (Barang Rusak)',
        },
      ],
      error: null,
    });

    const res = await exportAnalyticsCsv(
      new Request(
        'http://localhost/api/export/analytics/csv?type=stock&tipe=ADJUSTMENT&search=kertas',
      ),
    );
    expect(res.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith('get_stock_mutations_v2', {
      p_start_date: undefined,
      p_end_date: undefined,
      p_gudang_id: undefined,
      p_tipe: 'ADJUSTMENT',
      p_search: 'kertas',
      p_page: 1,
      p_limit: 1000,
    });
    const text = await res.text();
    expect(text).toContain('Kertas A4');
  });

  it('exports Insight Bisnis types (branches, members, promos, suppliers)', async () => {
    profileMaybeSingleMock.mockResolvedValue({ data: { roles: ['admin'] } });

    rpcMock
      .mockResolvedValueOnce({
        data: {
          branches: [
            {
              kode_gudang: 'GDG-01',
              nama_gudang: 'Toko Pusat',
              tipe_gudang: 'toko',
              transaction_count: 10,
              atv: 50000,
              gross_sales: 500000,
              return_value: 0,
              net_sales: 500000,
              gross_profit: 150000,
              margin_pct: 30,
              operational_expense: 20000,
              net_operating_profit: 130000,
              return_rate_pct: 0,
              inventory_value: 1000000,
            },
          ],
          central_operational_expense: 5000,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          top_members: [
            {
              name: 'Budi',
              whatsapp_number: '628123',
              tier_name: 'Gold',
              tx_count: 4,
              total_sales: 400000,
              points: 200,
            },
          ],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          campaigns: [
            {
              nama: 'Promo Akhir Tahun',
              status: 'active',
              is_member_only: false,
              tanggal_mulai: '2026-12-01',
              tanggal_selesai: '2026-12-31',
              item_count: 5,
              sold_qty: 20,
              uplift_pct: 15.5,
              net_revenue: 300000,
              discount_given: 30000,
              profit_after_discount: 60000,
              margin_pct: 20,
            },
          ],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          suppliers: [
            {
              supplier_nama: 'PT Sumber Jaya',
              purchase_count: 3,
              gross_purchase_total: 1000000,
              purchase_return_qty: 2,
              purchase_return_total: 50000,
              net_purchase_total: 950000,
              sales_revenue: 1200000,
              gross_profit: 300000,
              margin_pct: 25,
              customer_return_qty: 1,
              customer_return_value: 20000,
              dead_stock_count: 0,
              dead_stock_capital: 0,
            },
          ],
        },
        error: null,
      });

    const branchRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=branches'),
    );
    expect(branchRes.status).toBe(200);
    const branchText = await branchRes.text();
    expect(branchText).toContain('Toko Pusat');
    expect(branchText).toContain('Biaya Pusat / Non-Cabang');

    const memberRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=members'),
    );
    expect(memberRes.status).toBe(200);
    expect(await memberRes.text()).toContain('Budi');

    const promoRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=promos'),
    );
    expect(promoRes.status).toBe(200);
    expect(await promoRes.text()).toContain('Promo Akhir Tahun');

    const supRes = await exportAnalyticsCsv(
      new Request('http://localhost/api/export/analytics/csv?type=suppliers'),
    );
    expect(supRes.status).toBe(200);
    expect(await supRes.text()).toContain('PT Sumber Jaya');
  });
});
