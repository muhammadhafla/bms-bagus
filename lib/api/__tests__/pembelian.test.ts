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

import { purchasesApi, purchaseApi } from '../pembelian';

describe('purchasesApi & purchaseApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  });

  describe('purchasesApi.getAll', () => {
    it('sanitizes search query, applies filters, and computes selisih', async () => {
      const chain: any = {
        order: vi.fn(() => chain),
        range: vi.fn(() => chain),
        or: vi.fn(() => chain),
        gte: vi.fn(() => chain),
        lte: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        then: (resolve: (v: unknown) => void) =>
          Promise.resolve({
            data: [
              {
                id: 'p-1',
                idempotency_key: 'idem-1',
                supplier_id: null,
                gudang_id: 'g-1',
                tanggal: '2026-11-30',
                total_sistem: 150000,
                total_supplier: 140000,
                created_at: '2026-11-30T00:00:00Z',
                nomor_nota: 'N-01',
              },
            ],
            count: 1,
            error: null,
          }).then(resolve),
      };
      fromMock.mockReturnValue({ select: () => chain });

      const res = await purchasesApi.getAll({
        search: 'N-01,(bad)%',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        gudangId: 'g-1',
      });

      expect(res.error).toBeNull();
      expect(res.total).toBe(1);
      expect(res.data?.[0].selisih).toBe(10000);
      expect(chain.or).toHaveBeenCalledWith(
        'nomor_nota.ilike.%N-01  bad%,supplier_nama.ilike.%N-01  bad%',
      );
      expect(chain.eq).toHaveBeenCalledWith('gudang_id', 'g-1');
    });
  });

  describe('purchasesApi.getById', () => {
    it('loads header + items and calculates selisih', async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === 'pembelian') {
          return {
            select: () => ({
              eq: () => ({
                abortSignal: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: 'p-1', total_sistem: 50000, total_supplier: 45000 },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              abortSignal: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'pi-1',
                    nama_barang: 'Kertas',
                    qty: 2,
                    harga_beli: 25000,
                    inventory: { kode_barcode: 'B-01', harga_jual: 30000, harga_beli_terakhir: 24000 },
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      });

      const res = await purchasesApi.getById('p-1');
      expect(res.error).toBeNull();
      expect(res.data?.selisih).toBe(5000);
      expect(res.data?.items[0].barcode).toBe('B-01');
    });
  });

  describe('purchaseApi.submit & updateBatch', () => {
    const validItem = {
      inventory_id: 'inv-1',
      nama_barang: 'Buku',
      qty: 2,
      harga_beli: 10000,
      diskon: 0,
      harga_final: 10000,
      subtotal: 20000,
    };

    it('rejects unauthenticated or invalid payload before calling RPC', async () => {
      getUserMock.mockResolvedValueOnce({ data: { user: null } });
      const unauth = await purchaseApi.submit({
        supplier_id: null,
        tanggal: '2026-11-30',
        items: [validItem],
        total_supplier: 20000,
      });
      expect(unauth.error?.message).toBe('User not authenticated');
      expect(rpcMock).not.toHaveBeenCalled();

      const invalid = await purchaseApi.submit({
        supplier_id: 'not-uuid',
        tanggal: '2026-11-30',
        items: [validItem],
        total_supplier: 20000,
      });
      expect(invalid.data).toBeNull();
      expect(invalid.error?.message).toContain('supplier ID');
      expect(rpcMock).not.toHaveBeenCalled();
    });

    it('submits batch via tambah_pembelian_batch RPC and updates via update_pembelian_batch', async () => {
      rpcMock.mockResolvedValueOnce({ data: 'pemb-new', error: null });
      const submitRes = await purchaseApi.submit({
        supplier_id: null,
        tanggal: '2026-11-30',
        items: [validItem],
        total_supplier: 20000,
        idempotency_key: 'idem-1',
      });
      expect(submitRes).toEqual({
        data: { success: true, pembelian_id: 'pemb-new' },
        error: null,
      });
      expect(rpcMock).toHaveBeenCalledWith(
        'tambah_pembelian_batch',
        expect.objectContaining({
          p_user: 'user-1',
          p_idempotency_key: 'idem-1',
        }),
      );

      rpcMock.mockResolvedValueOnce({ data: { updated: true }, error: null });
      const updateRes = await purchaseApi.updateBatch({
        pembelian_id: 'pemb-new',
        supplier_id: null,
        tanggal: '2026-11-30',
        items: [{ id: 'inv-1', nama_barang: 'Buku', qty: 3, harga_final: 10000 }],
      });
      expect(updateRes).toEqual({ data: { updated: true }, error: null });
      expect(rpcMock).toHaveBeenCalledWith(
        'update_pembelian_batch',
        expect.objectContaining({ p_pembelian_id: 'pemb-new', p_user: 'user-1' }),
      );
    });
  });
});
