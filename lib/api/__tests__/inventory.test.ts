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
});
