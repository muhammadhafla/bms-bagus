import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpcMock, fromMock, getUserMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  getUserMock: vi.fn(),
}));

vi.mock('../client', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
    auth: { getUser: getUserMock },
  },
}));

import { inventoryApi } from '../inventory';

describe('inventoryApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  });

  it('returns empty array early for getByIds([]) and deleteBatch([])', async () => {
    expect(await inventoryApi.getByIds([])).toEqual({ data: [], error: null });
    expect(await inventoryApi.deleteBatch([])).toEqual({
      data: { success: true, deleted_count: 0 },
      error: null,
    });
    expect(fromMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('getPaginated sanitizes search, resolves categoryName, and returns pagination metadata', async () => {
    const chain: any = {
      order: vi.fn(() => chain),
      range: vi.fn(() => chain),
      or: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      then: (resolve: (v: unknown) => void) =>
        Promise.resolve({ data: [{ id: 'inv-1' }], count: 25, error: null }).then(resolve),
    };

    const clientStub = {
      rpc: rpcMock,
      from: (table: string) => {
        if (table === 'kategori') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'cat-99' } }),
              }),
            }),
          };
        }
        return { select: () => chain };
      },
    } as any;

    const res = await inventoryApi.getPaginated(
      {
        page: 2,
        limit: 10,
        search: 'Buku,(Tulis)%',
        activeStatus: 'active',
        categoryName: 'ATK',
      },
      clientStub,
    );

    expect(res.error).toBeNull();
    expect(res.total).toBe(25);
    expect(res.hasMore).toBe(true);
    expect(chain.or).toHaveBeenCalledWith(
      'nama_barang.ilike.%buku  tulis%,kode_barcode.ilike.%buku  tulis%',
    );
    expect(chain.eq).toHaveBeenCalledWith('is_discontinued', false);
    expect(chain.eq).toHaveBeenCalledWith('id_kategori', 'cat-99');
  });

  it('validates input on create() and update(), and checks auth on create()', async () => {
    const badCreate = await inventoryApi.create({ nama_barang: '' });
    expect(badCreate.data).toBeNull();
    expect(badCreate.error?.message).toContain('Nama barang');

    getUserMock.mockResolvedValueOnce({ data: { user: null } });
    const unauthCreate = await inventoryApi.create({ nama_barang: 'Pulpen' });
    expect(unauthCreate.error?.message).toBe('User not authenticated');

    const badUpdate = await inventoryApi.update('inv-1', { minimum_stock: 1.5 });
    expect(badUpdate.data).toBeNull();
    expect(badUpdate.error?.message).toContain('bilangan bulat');
  });

  it('guards mergeDuplicates input and calls merge_duplicate_inventory RPC', async () => {
    const emptySrc = await inventoryApi.mergeDuplicates([], 'target-1');
    expect(emptySrc.error?.message).toContain('tidak boleh kosong');

    const emptyTarget = await inventoryApi.mergeDuplicates(['src-1'], '');
    expect(emptyTarget.error?.message).toContain('Barang tujuan');

    rpcMock.mockResolvedValueOnce({ data: { merged: 1 }, error: null });
    const ok = await inventoryApi.mergeDuplicates(['src-1'], 'target-1');
    expect(ok).toEqual({ data: { merged: 1 }, error: null });
    expect(rpcMock).toHaveBeenCalledWith('merge_duplicate_inventory', {
      p_source_ids: ['src-1'],
      p_target_id: 'target-1',
    });
  });

  it('guards empty ids and calls set_inventory_discontinued_batch RPC', async () => {
    expect(await inventoryApi.setDiscontinuedBatch([], true)).toEqual({
      data: {
        success: true,
        updated_count: 0,
        skipped_count: 0,
        is_discontinued: true,
      },
      error: null,
    });
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValueOnce({
      data: {
        success: true,
        updated_count: 2,
        skipped_count: 0,
        is_discontinued: true,
      },
      error: null,
    });

    const resDiscontinue = await inventoryApi.setDiscontinuedBatch(
      ['inv-1', 'inv-2'],
      true,
    );
    expect(resDiscontinue).toEqual({
      data: {
        success: true,
        updated_count: 2,
        skipped_count: 0,
        is_discontinued: true,
      },
      error: null,
    });
    expect(rpcMock).toHaveBeenCalledWith('set_inventory_discontinued_batch', {
      p_ids: ['inv-1', 'inv-2'],
      p_is_discontinued: true,
    });

    rpcMock.mockResolvedValueOnce({
      data: {
        success: true,
        updated_count: 1,
        skipped_count: 1,
        is_discontinued: false,
      },
      error: null,
    });

    const resReactivate = await inventoryApi.setDiscontinuedBatch(
      ['inv-1', 'inv-2'],
      false,
    );
    expect(resReactivate.data?.is_discontinued).toBe(false);
    expect(rpcMock).toHaveBeenCalledWith('set_inventory_discontinued_batch', {
      p_ids: ['inv-1', 'inv-2'],
      p_is_discontinued: false,
    });
  });

  it('getPaginated supports multi-category include/exclude and search -kata negation', async () => {
    const chain: any = {
      order: vi.fn(() => chain),
      range: vi.fn(() => chain),
      or: vi.fn(() => chain),
      not: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      in: vi.fn(() => chain),
      then: (resolve: (v: unknown) => void) =>
        Promise.resolve({ data: [{ id: 'inv-2' }], count: 1, error: null }).then(resolve),
    };

    const clientStub = {
      rpc: rpcMock,
      from: (table: string) => {
        if (table === 'kategori') {
          return {
            select: () => ({
              in: () =>
                Promise.resolve({
                  data: [{ id: 'cat-1' }, { id: 'cat-2' }],
                  error: null,
                }),
            }),
          };
        }
        return { select: () => chain };
      },
    } as any;

    const excludeRes = await inventoryApi.getPaginated(
      {
        page: 1,
        limit: 25,
        search: 'beras -ketan',
        categoryNames: ['Minuman', 'Snack'],
        categoryMode: 'exclude',
      },
      clientStub,
    );

    expect(excludeRes.error).toBeNull();
    expect(excludeRes.data).toHaveLength(1);
    expect(chain.or).toHaveBeenCalledWith(
      'nama_barang.ilike.%beras%,kode_barcode.ilike.%beras%',
    );
    expect(chain.not).toHaveBeenCalledWith('nama_barang', 'ilike', '%ketan%');
    expect(chain.or).toHaveBeenCalledWith(
      'kode_barcode.is.null,kode_barcode.not.ilike.%ketan%',
    );
    expect(chain.or).toHaveBeenCalledWith(
      'id_kategori.is.null,id_kategori.not.in.(cat-1,cat-2)',
    );

    vi.clearAllMocks();

    await inventoryApi.getPaginated(
      {
        categoryIds: ['cat-1', 'cat-2'],
        categoryMode: 'include',
      },
      clientStub,
    );

    expect(chain.in).toHaveBeenCalledWith('id_kategori', ['cat-1', 'cat-2']);
  });

  it('getPaginated returns empty result immediately when include categoryNames resolve to no IDs', async () => {
    const selectSpy = vi.fn();
    const clientStub = {
      rpc: rpcMock,
      from: (table: string) => {
        if (table === 'kategori') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: null }),
              }),
            }),
          };
        }
        return { select: selectSpy };
      },
    } as any;

    const res = await inventoryApi.getPaginated(
      {
        categoryNames: ['KategoriTidakAda'],
        categoryMode: 'include',
      },
      clientStub,
    );

    expect(res).toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      hasMore: false,
      error: null,
    });
    expect(selectSpy).not.toHaveBeenCalled();
  });

  it('getLowStockCount respects exclude categoryMode and search -kata negation', async () => {
    const rpcChain: any = {
      or: vi.fn(() => rpcChain),
      not: vi.fn(() => rpcChain),
      eq: vi.fn(() => rpcChain),
      in: vi.fn(() => rpcChain),
      then: (resolve: (v: unknown) => void) =>
        Promise.resolve({ count: 7, error: null }).then(resolve),
    };
    rpcMock.mockReturnValueOnce(rpcChain);

    const count = await inventoryApi.getLowStockCount({
      search: '-ketan',
      categoryIds: ['cat-1', 'cat-2'],
      categoryMode: 'exclude',
    });

    expect(count).toBe(7);
    expect(rpcMock).toHaveBeenCalledWith(
      'get_low_stock_items',
      {},
      { count: 'exact', head: true },
    );
    expect(rpcChain.not).toHaveBeenCalledWith('nama_barang', 'ilike', '%ketan%');
    expect(rpcChain.or).toHaveBeenCalledWith(
      'kode_barcode.is.null,kode_barcode.not.ilike.%ketan%',
    );
    expect(rpcChain.or).toHaveBeenCalledWith(
      'id_kategori.is.null,id_kategori.not.in.(cat-1,cat-2)',
    );
  });

  it('uses category-prefixed auto barcode fallback on create when kode_barcode is empty or whitespace', async () => {
    let insertedPayload: any = null;
    fromMock.mockReturnValueOnce({
      insert: (payload: any) => {
        insertedPayload = payload;
        return {
          select: () => ({
            single: vi.fn().mockResolvedValue({ data: { id: 'inv-new', ...payload }, error: null }),
          }),
        };
      },
    });

    await inventoryApi.create({
      nama_barang: 'Pulpen Gel',
      kode_barcode: '   ',
      kategori: 'Alat Tulis Kantor',
    });

    expect(insertedPayload.kode_barcode).toMatch(/^ATK-[0-9A-HJ-NP-Z]{8}$/);
  });

  it('generates unique category-prefixed barcodes in createBatch and upsertBatch', async () => {
    let batchInsertPayload: any[] = [];
    fromMock.mockReturnValueOnce({
      insert: (payload: any[]) => {
        batchInsertPayload = payload;
        return {
          select: vi.fn().mockResolvedValue({ data: payload, error: null }),
        };
      },
    });

    await inventoryApi.createBatch([
      { nama_barang: 'Item 1', kategori: 'Umum', harga_beli: 1000, harga_jual: 2000 },
      { nama_barang: 'Item 2', kategori: 'Sandal', harga_beli: 1000, harga_jual: 2000 },
      { nama_barang: 'Item 3', kode_barcode: '8990001', kategori: 'Sandal', harga_beli: 1000, harga_jual: 2000 },
    ]);

    expect(batchInsertPayload[0].kode_barcode).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    expect(batchInsertPayload[1].kode_barcode).toMatch(/^SA-[0-9A-HJ-NP-Z]{8}$/);
    expect(batchInsertPayload[2].kode_barcode).toBe('8990001');
    expect(new Set(batchInsertPayload.map((r) => r.kode_barcode)).size).toBe(3);

    let upsertPayload: any[] = [];
    fromMock.mockReturnValueOnce({
      upsert: (payload: any[]) => {
        upsertPayload = payload;
        return {
          select: vi.fn().mockResolvedValue({ data: payload, error: null }),
        };
      },
    });

    await inventoryApi.upsertBatch([
      { nama_barang: 'Upsert 1', kategori: 'Alat Tulis', harga_beli: 1000, harga_jual: 2000 },
      { nama_barang: 'Upsert 2', harga_beli: 1000, harga_jual: 2000 },
    ]);

    expect(upsertPayload[0].kode_barcode).toMatch(/^AT-[0-9A-HJ-NP-Z]{8}$/);
    expect(upsertPayload[1].kode_barcode).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    expect(new Set(upsertPayload.map((r) => r.kode_barcode)).size).toBe(2);
  });

  it('getPurchaseHistory sorts globally across pages, normalizes legacy subtotals, computes margin/filters/chartPoints', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T03:00:00Z'));

    try {
      const mockHeaders = [
        {
          id: 'pb-apr',
          tanggal: '2026-04-30',
          created_at: '2026-04-30 09:52:02.089555',
          supplier_nama: 'BERLIN',
          nomor_nota: null,
          pembelian_items: [
            {
              id: 'pi-apr',
              qty: 12,
              harga_beli: 9916,
              diskon: null,
              diskon_persen: 0,
              harga_final: 118992,
            },
          ],
        },
        {
          id: 'pb-dec-23',
          tanggal: '2026-12-23',
          created_at: '2026-12-23 10:40:43.740174',
          supplier_nama: 'TAN Pekalongan',
          nomor_nota: '011-012',
          pembelian_items: [
            {
              id: 'pi-dec-23',
              qty: 12,
              harga_beli: 11250,
              diskon: 0,
              diskon_persen: 0,
              harga_final: 11250,
            },
          ],
        },
        {
          id: 'pb-aug-dup',
          tanggal: '2026-08-23',
          created_at: '2026-08-29 08:40:05.427506',
          supplier_nama: 'BERLIN',
          nomor_nota: '2591',
          pembelian_items: [
            {
              id: 'pi-aug-a',
              qty: 12,
              harga_beli: 10750,
              diskon: 0,
              diskon_persen: 0,
              harga_final: 10750,
            },
            {
              id: 'pi-aug-b',
              qty: 6,
              harga_beli: 10800,
              diskon: 0,
              diskon_persen: 0,
              harga_final: 10800,
            },
          ],
        },
      ];

      const pembelianChain: any = {
        select: vi.fn(() => pembelianChain),
        eq: vi.fn(() => pembelianChain),
        order: vi.fn(() => pembelianChain),
        limit: vi.fn().mockResolvedValue({ data: mockHeaders, error: null }),
      };

      const inventoryChain: any = {
        select: vi.fn(() => inventoryChain),
        eq: vi.fn(() => inventoryChain),
        maybeSingle: vi.fn().mockResolvedValue({ data: { harga_jual: 15000 }, error: null }),
      };

      fromMock.mockImplementation((table: string) =>
        table === 'inventory' ? inventoryChain : pembelianChain,
      );

      const page1 = await inventoryApi.getPurchaseHistory('inv-swallow', { page: 1, limit: 2 });
      expect(fromMock).toHaveBeenCalledWith('pembelian');
      expect(fromMock).toHaveBeenCalledWith('inventory');
      expect(pembelianChain.eq).toHaveBeenCalledWith('pembelian_items.inventory_id', 'inv-swallow');
      expect(pembelianChain.order).toHaveBeenNthCalledWith(1, 'tanggal', { ascending: false });
      expect(pembelianChain.order).toHaveBeenNthCalledWith(2, 'created_at', { ascending: false });

      expect(page1.error).toBeNull();
      expect(page1.data?.count).toBe(4);
      expect(page1.data?.totalPages).toBe(2);
      expect(page1.data?.data.map((r) => r.id)).toEqual(['pi-dec-23', 'pi-aug-b']);
      expect(page1.data?.data[0].price_delta).toBe(450); // 11250 - 10800 across entries
      expect(page1.data?.data[0].nomor_nota).toBe('011-012');
      // Weighted avg = (11250*12 + 10800*6 + 10750*12 + 9916*12) / 42 = 447792 / 42 = 10662
      expect(page1.data?.summary).toMatchObject({
        total_count: 4,
        filtered_count: 4,
        latest_price: 11250,
        latest_supplier: 'TAN Pekalongan',
        min_price: 9916,
        min_supplier: 'BERLIN',
        max_price: 11250,
        weighted_avg_price: 10662,
        selling_price: 15000,
        margin_amount: 3750,
        margin_pct: 25,
        has_price_variation: true,
        legacy_normalized_count: 1,
        available_suppliers: ['BERLIN', 'TAN Pekalongan'],
        truncated: false,
      });
      // Chart points are chronological ascending (oldest -> newest)
      expect(page1.data?.chartPoints.map((p) => p.id)).toEqual([
        'pi-apr',
        'pi-aug-a',
        'pi-aug-b',
        'pi-dec-23',
      ]);

      const page2 = await inventoryApi.getPurchaseHistory('inv-swallow', { page: 2, limit: 2 });
      expect(page2.data?.data.map((r) => r.id)).toEqual(['pi-aug-a', 'pi-apr']);
      expect(page2.data?.data[1].is_legacy_normalized).toBe(true);
      expect(page2.data?.data[1].harga_final).toBe(9916);
      expect(page2.data?.data[1].raw_harga_final).toBe(118992);
      expect(page2.data?.data[0].price_delta).toBe(834); // 10750 - 9916

      const supplierOnly = await inventoryApi.getPurchaseHistory('inv-swallow', {
        supplier: 'BERLIN',
      });
      expect(supplierOnly.data?.count).toBe(3);
      expect(supplierOnly.data?.summary.total_count).toBe(4);
      expect(supplierOnly.data?.summary.filtered_count).toBe(3);
      expect(supplierOnly.data?.summary.available_suppliers).toEqual(['BERLIN', 'TAN Pekalongan']);
      expect(supplierOnly.data?.summary.latest_price).toBe(10800);
      expect(supplierOnly.data?.data[0].price_delta).toBe(50); // 10800 - 10750 within BERLIN

      const last30d = await inventoryApi.getPurchaseHistory('inv-swallow', { range: '30d' });
      expect(last30d.data?.count).toBe(1);
      expect(last30d.data?.data[0].id).toBe('pi-dec-23');

      const cheapest = await inventoryApi.getPurchaseHistory('inv-swallow', {
        page: 1,
        limit: 2,
        sort: 'cheapest',
      });
      expect(cheapest.data?.data.map((r) => r.id)).toEqual(['pi-apr', 'pi-aug-a']);

      const oldest = await inventoryApi.getPurchaseHistory('inv-swallow', {
        page: 1,
        limit: 2,
        sort: 'oldest',
      });
      expect(oldest.data?.data.map((r) => r.id)).toEqual(['pi-apr', 'pi-aug-a']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('getPurchaseHistory degrades gracefully when inventory harga_jual lookup fails and returns error when pembelian fails', async () => {
    const pembelianOk: any = {
      select: vi.fn(() => pembelianOk),
      eq: vi.fn(() => pembelianOk),
      order: vi.fn(() => pembelianOk),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'pb-1',
            tanggal: '2026-12-23',
            created_at: '2026-12-23 10:00:00',
            supplier_nama: 'BERLIN',
            nomor_nota: null,
            pembelian_items: [
              { id: 'pi-1', qty: 2, harga_beli: 10000, diskon: 0, diskon_persen: 0, harga_final: 10000 },
            ],
          },
        ],
        error: null,
      }),
    };
    const inventoryErr: any = {
      select: vi.fn(() => inventoryErr),
      eq: vi.fn(() => inventoryErr),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'missing' } }),
    };
    fromMock.mockImplementation((table: string) =>
      table === 'inventory' ? inventoryErr : pembelianOk,
    );

    const okRes = await inventoryApi.getPurchaseHistory('inv-no-margin');
    expect(okRes.error).toBeNull();
    expect(okRes.data?.summary.selling_price).toBeNull();
    expect(okRes.data?.summary.margin_pct).toBeNull();

    const pembelianFail: any = {
      select: vi.fn(() => pembelianFail),
      eq: vi.fn(() => pembelianFail),
      order: vi.fn(() => pembelianFail),
      limit: vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } }),
    };
    fromMock.mockImplementation((table: string) =>
      table === 'inventory' ? inventoryErr : pembelianFail,
    );

    const errRes = await inventoryApi.getPurchaseHistory('inv-err');
    expect(errRes.data).toBeNull();
    expect(errRes.error?.message).toBe('boom');
  });

  it('getPreviousPurchasePrices deduplicates ids, calls RPC, coerces numbers, and guards empty input', async () => {
    const emptyRes = await inventoryApi.getPreviousPurchasePrices(['  ', ''], {
      beforeTanggal: '2026-12-23',
    });
    expect(emptyRes).toEqual({ data: {}, error: null });
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValueOnce({
      data: [
        {
          inventory_id: 'inv-1',
          last_pembelian_id: 'pb-prev',
          last_tanggal: '2026-12-09',
          last_created_at: '2026-12-10 03:29:53',
          last_supplier_nama: 'BERLIN',
          last_nomor_nota: null,
          last_harga_final: '10834',
          last_qty: '12',
          min_harga_final: '9916',
          max_harga_final: '10834',
          purchase_count: '10',
        },
      ],
      error: null,
    });

    const okRes = await inventoryApi.getPreviousPurchasePrices(['inv-1', 'inv-1', ' '], {
      beforeTanggal: '2026-12-23',
      beforeCreatedAt: '2026-12-23 10:40:43',
      excludePembelianId: 'pb-curr',
    });

    expect(rpcMock).toHaveBeenCalledWith('get_previous_purchase_prices', {
      p_inventory_ids: ['inv-1'],
      p_before_tanggal: '2026-12-23',
      p_before_created_at: '2026-12-23 10:40:43',
      p_exclude_pembelian_id: 'pb-curr',
    });
    expect(okRes.error).toBeNull();
    expect(okRes.data?.['inv-1']).toMatchObject({
      last_harga_final: 10834,
      min_harga_final: 9916,
      max_harga_final: 10834,
      purchase_count: 10,
      last_supplier_nama: 'BERLIN',
    });

    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'rpc fail' } });
    const failRes = await inventoryApi.getPreviousPurchasePrices(['inv-1'], {
      beforeTanggal: '2026-12-23',
    });
    expect(failRes.data).toBeNull();
    expect(failRes.error?.message).toBe('rpc fail');
  });
});
