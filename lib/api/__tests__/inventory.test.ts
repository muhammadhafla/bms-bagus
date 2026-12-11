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
});
