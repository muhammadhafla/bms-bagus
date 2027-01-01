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
                subtotal_sebelum_diskon: 160000,
                diskon_nominal: 10000,
                diskon_persen: 0,
                total_diskon_item: 5000,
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
      expect(res.data?.[0].selisih).toBe(-10000);
      expect(res.data?.[0].total_diskon).toBe(15000);
      expect(res.data?.[0].total_bruto).toBe(165000);
      expect(chain.or).toHaveBeenCalledWith(
        'nomor_nota.ilike.%N-01  bad%,supplier_nama.ilike.%N-01  bad%',
      );
      expect(chain.eq).toHaveBeenCalledWith('gudang_id', 'g-1');
    });
  });

  describe('purchasesApi.getById', () => {
    it('loads header + gudang + embedded items in 1 query and calculates selisih & discounts', async () => {
      const orderMock = vi.fn();
      const singleMock = vi.fn().mockResolvedValue({
        data: {
          id: 'p-1',
          total_sistem: 50000,
          total_supplier: 45000,
          gudang_id: 'g-2',
          gudang: { id: 'g-2', nama: 'Gudang Cabang', kode_gudang: 'CBG' },
          items: [
            {
              id: 'pi-1',
              nama_barang: 'Kertas',
              qty: 2,
              harga_beli: 25000,
              diskon: 1000,
              sort_order: 2,
              inventory: {
                kode_barcode: 'B-01',
                harga_jual: 30000,
                harga_beli_terakhir: 24000,
              },
            },
            {
              id: 'pi-2',
              nama_barang: 'Pulpen',
              qty: 1,
              harga_beli: 5000,
              diskon: 0,
              sort_order: 1,
              inventory: {
                kode_barcode: 'B-02',
                harga_jual: 7000,
                harga_beli_terakhir: 5000,
              },
            },
            {
              id: 'pi-3',
              nama_barang: 'Map',
              qty: 1,
              harga_beli: 3000,
              diskon: 0,
              sort_order: 2,
              inventory: {
                kode_barcode: 'B-03',
                harga_jual: 4000,
                harga_beli_terakhir: 3000,
              },
            },
          ],
        },
        error: null,
      });
      const chain: Record<string, any> = {};
      chain.eq = () => chain;
      chain.order = orderMock.mockImplementation(() => chain);
      chain.abortSignal = () => chain;
      chain.single = singleMock;

      const selectPembelianMock = vi.fn(() => chain);

      fromMock.mockImplementation((table: string) => {
        if (table === 'pembelian') {
          return {
            select: selectPembelianMock,
          };
        }
        throw new Error(`Unexpected second query on ${table}`);
      });

      const res = await purchasesApi.getById('p-1');
      expect(res.error).toBeNull();
      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(selectPembelianMock).toHaveBeenCalledWith(
        '*, gudang:gudang_id(id, nama, kode_gudang), items:pembelian_items(*, inventory(kode_barcode, harga_jual, harga_beli_terakhir)), return_allocations:pembelian_return_allocations(id, pembelian_return_id, nominal)',
      );
      expect(orderMock).toHaveBeenNthCalledWith(1, 'sort_order', {
        referencedTable: 'items',
        ascending: true,
      });
      expect(orderMock).toHaveBeenNthCalledWith(2, 'id', {
        referencedTable: 'items',
        ascending: true,
      });
      expect(res.data?.gudang?.nama).toBe('Gudang Cabang');
      expect(res.data?.selisih).toBe(-5000);
      expect(res.data?.total_diskon_item).toBe(2000);
      expect(res.data?.potongan_retur).toBe(0);
      expect(res.data?.return_allocations).toEqual([]);
      // Sorted by sort_order ASC with stable ordering on ties (pi-1 stays before pi-3)
      expect(res.data?.items.map((it: any) => it.id)).toEqual(['pi-2', 'pi-1', 'pi-3']);
      expect(res.data?.items[1].barcode).toBe('B-01');

      const errChain: Record<string, any> = {};
      errChain.eq = () => errChain;
      errChain.order = () => errChain;
      errChain.abortSignal = () => errChain;
      errChain.single = vi.fn().mockResolvedValue({ data: null, error: new Error('Not found') });
      fromMock.mockImplementationOnce(() => ({
        select: () => errChain,
      }));
      const errRes = await purchasesApi.getById('missing');
      expect(errRes.data).toBeNull();
      expect(errRes.error?.message).toBe('Not found');
    });
  });

  describe('purchaseApi.submit & updateBatch', () => {
    const validItem = {
      inventory_id: 'inv-1',
      nama_barang: 'Buku',
      qty: 2,
      harga_beli: 10000,
      diskon: 500,
      diskon_persen: 5,
      harga_final: 9500,
      subtotal: 19000,
    };

    it('rejects unauthenticated or invalid payload before calling RPC', async () => {
      getUserMock.mockResolvedValueOnce({ data: { user: null } });
      const unauth = await purchaseApi.submit({
        supplier_id: null,
        tanggal: '2026-11-30',
        items: [validItem],
        total_supplier: 19000,
      });
      expect(unauth.error?.message).toBe('User not authenticated');
      expect(rpcMock).not.toHaveBeenCalled();

      const invalid = await purchaseApi.submit({
        supplier_id: 'not-uuid',
        tanggal: '2026-11-30',
        items: [validItem],
        total_supplier: 19000,
      });
      expect(invalid.data).toBeNull();
      expect(invalid.error?.message).toContain('supplier ID');
      expect(rpcMock).not.toHaveBeenCalled();
    });

    it('submits batch via tambah_pembelian_batch_v3 RPC and updates via update_pembelian_batch_v3', async () => {
      rpcMock.mockResolvedValueOnce({ data: 'pemb-new', error: null });
      const submitRes = await purchaseApi.submit({
        supplier_id: null,
        tanggal: '2026-11-30',
        items: [validItem],
        total_supplier: 18000,
        diskon_nominal: 1000,
        diskon_persen: 0,
        idempotency_key: 'idem-1',
        return_allocations: [{ pembelian_return_id: 'ret-1', nominal: 2000 }],
      });
      expect(submitRes).toEqual({
        data: { success: true, pembelian_id: 'pemb-new' },
        error: null,
      });
      expect(rpcMock).toHaveBeenCalledWith(
        'tambah_pembelian_batch_v3',
        expect.objectContaining({
          p_user: 'user-1',
          p_idempotency_key: 'idem-1',
          p_diskon_nominal: 1000,
          p_diskon_persen: 0,
          p_total_supplier: 18000,
          p_return_allocations: [{ pembelian_return_id: 'ret-1', nominal: 2000 }],
          p_items: [
            expect.objectContaining({
              inventory_id: 'inv-1',
              harga: 10000,
              diskon: 500,
              diskon_persen: 5,
            }),
          ],
        }),
      );

      rpcMock.mockResolvedValueOnce({ data: { updated: true }, error: null });
      const updateRes = await purchaseApi.updateBatch({
        pembelian_id: 'pemb-new',
        supplier_id: null,
        tanggal: '2026-11-30',
        diskon_nominal: 1500,
        diskon_persen: 10,
        total_supplier: 17000,
        return_allocations: [],
        items: [
          {
            id: 'inv-1',
            pembelian_item_id: 'pi-1',
            nama_barang: 'Buku',
            qty: 3,
            harga_beli: 10000,
            harga_final: 9500,
            diskon: 500,
            diskon_persen: 5,
          },
        ],
      });
      expect(updateRes).toEqual({ data: { updated: true }, error: null });
      expect(rpcMock).toHaveBeenCalledWith(
        'update_pembelian_batch_v3',
        expect.objectContaining({
          p_pembelian_id: 'pemb-new',
          p_user: 'user-1',
          p_diskon_nominal: 1500,
          p_diskon_persen: 10,
          p_total_supplier: 17000,
          p_return_allocations: [],
          p_items: [
            expect.objectContaining({
              pembelian_item_id: 'pi-1',
              inventory_id: 'inv-1',
              harga: 10000,
              diskon: 500,
              diskon_persen: 5,
            }),
          ],
        }),
      );
    });
  });
});
