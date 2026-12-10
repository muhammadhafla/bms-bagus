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

import { gudangApi, transferStokApi, pengeluaranGudangApi } from '../warehouse';

describe('warehouseApi (gudang, transferStok, pengeluaranGudang)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  });

  it('gudangApi.getAll filters activeOnly when requested', async () => {
    const eqMock = vi.fn().mockResolvedValue({ data: [{ id: 'g-1', is_active: true }], error: null });
    const order2Mock = vi.fn().mockReturnValue({ eq: eqMock });
    fromMock.mockReturnValue({
      select: () => ({
        order: () => ({ order: order2Mock }),
      }),
    });

    const res = await gudangApi.getAll({ activeOnly: true });
    expect(res.error).toBeNull();
    expect(eqMock).toHaveBeenCalledWith('is_active', true);
  });

  describe('transferStokApi', () => {
    it('creates transfer via create_transfer_stok_batch_v2 RPC with pembelian_id and falls back when PGRST202', async () => {
      rpcMock.mockResolvedValueOnce({ data: { id: 'trf-rpc' }, error: null });
      const rpcRes = await transferStokApi.create(
        {
          gudang_asal_id: 'g-1',
          gudang_tujuan_id: 'g-2',
          pembelian_id: 'pemb-99',
          items: [{ inventory_id: 'inv-1', qty_kirim: 3 }],
        },
        'user-1',
      );
      expect(rpcRes).toEqual({ data: { id: 'trf-rpc' }, error: null });
      expect(rpcMock).toHaveBeenCalledWith(
        'create_transfer_stok_batch_v2',
        expect.objectContaining({
          p_gudang_asal_id: 'g-1',
          p_gudang_tujuan_id: 'g-2',
          p_pembelian_id: 'pemb-99',
        }),
      );

      rpcMock
        .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } })
        .mockResolvedValueOnce({ data: 'TRF/2026/001', error: null });

      const insertHeaderMock = vi.fn(() => ({
        select: () => ({
          single: vi.fn().mockResolvedValue({ data: { id: 'trf-fb', status: 'DRAFT' }, error: null }),
        }),
      }));
      const insertItemsMock = vi.fn().mockResolvedValue({ error: null });
      fromMock.mockImplementation((table: string) => {
        if (table === 'transfer_stok') {
          return {
            insert: insertHeaderMock,
          };
        }
        if (table === 'transfer_stok_items') {
          return { insert: insertItemsMock };
        }
        return {};
      });

      const fbRes = await transferStokApi.create(
        {
          gudang_asal_id: 'g-1',
          gudang_tujuan_id: 'g-2',
          pembelian_id: 'pemb-99',
          items: [{ inventory_id: 'inv-1', qty_kirim: 5 }],
        },
        'user-1',
      );
      expect(fbRes.data?.id).toBe('trf-fb');
      expect(insertHeaderMock).toHaveBeenCalledWith(
        expect.objectContaining({
          pembelian_id: 'pemb-99',
        }),
      );
      expect(insertItemsMock).toHaveBeenCalledWith([
        { transfer_id: 'trf-fb', inventory_id: 'inv-1', qty_kirim: 5, qty_terima: 0, catatan: undefined },
      ]);
    });

    it('fetches transfers linked to a pembelian via getByPembelianId', async () => {
      const orderMock = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'trf-1',
            nomor_transfer: 'TRF/001',
            pembelian_id: 'pemb-1',
            status: 'IN_TRANSIT',
            items: [
              { id: 'ti-1', inventory_id: 'inv-1', qty_kirim: 4, qty_terima: 0 },
              { id: 'ti-2', inventory_id: 'inv-2', qty_kirim: 6, qty_terima: 0 },
            ],
          },
        ],
        error: null,
      });
      const eqMock = vi.fn().mockReturnValue({ order: orderMock });
      fromMock.mockReturnValue({
        select: () => ({ eq: eqMock }),
      });

      const res = await transferStokApi.getByPembelianId('pemb-1');
      expect(res.error).toBeNull();
      expect(eqMock).toHaveBeenCalledWith('pembelian_id', 'pemb-1');
      expect(res.data?.[0].total_items).toBe(2);
      expect(res.data?.[0].total_qty_kirim).toBe(10);
    });

    it('calls kirim, terima, and cancel properly', async () => {
      rpcMock.mockResolvedValue({ data: { success: true, status: 'DIKIRIM' }, error: null });
      const kirimRes = await transferStokApi.kirim('trf-1', '  ');
      expect(kirimRes.error).toBeNull();
      expect(rpcMock).toHaveBeenCalledWith('kirim_transfer_stok', {
        p_transfer_id: 'trf-1',
        p_user: undefined,
      });

      await transferStokApi.terima('trf-1', [{ inventory_id: 'inv-1', qty_terima: 4 }], 'u-2');
      expect(rpcMock).toHaveBeenCalledWith('terima_transfer_stok', {
        p_transfer_id: 'trf-1',
        p_items: [{ inventory_id: 'inv-1', qty_terima: 4 }],
        p_user: 'u-2',
      });

      const eqStatusMock = vi.fn().mockResolvedValue({ error: null });
      fromMock.mockReturnValue({
        update: () => ({
          eq: () => ({ eq: eqStatusMock }),
        }),
      });
      const cancelRes = await transferStokApi.cancel('trf-1', 'Salah input');
      expect(cancelRes.error).toBeNull();
      expect(eqStatusMock).toHaveBeenCalledWith('status', 'DRAFT');
    });
  });

  describe('pengeluaranGudangApi', () => {
    it('creates, approves, and rejects via RPCs with auth guard on create', async () => {
      getUserMock.mockResolvedValueOnce({ data: { user: null } });
      const unauth = await pengeluaranGudangApi.create({
        gudang_id: 'g-1',
        tipe: 'RUSAK',
        items: [{ inventory_id: 'inv-1', qty: 1 }],
      });
      expect(unauth.error?.message).toBe('User not authenticated');

      rpcMock.mockResolvedValueOnce({ data: 'out-1', error: null });
      const created = await pengeluaranGudangApi.create(
        {
          gudang_id: 'g-1',
          tipe: 'RUSAK',
          items: [{ inventory_id: 'inv-1', qty: 2 }],
        },
        'u-admin',
      );
      expect(created).toEqual({ data: 'out-1', error: null });

      rpcMock.mockResolvedValueOnce({ data: { success: true, status: 'APPROVED' }, error: null });
      await pengeluaranGudangApi.approve('out-1', 'u-admin');
      expect(rpcMock).toHaveBeenCalledWith('approve_pengeluaran_gudang', {
        p_pengeluaran_id: 'out-1',
        p_user: 'u-admin',
      });

      rpcMock.mockResolvedValueOnce({ data: { success: true, status: 'REJECTED' }, error: null });
      await pengeluaranGudangApi.reject('out-1', '', 'u-admin');
      expect(rpcMock).toHaveBeenCalledWith('reject_pengeluaran_gudang', {
        p_pengeluaran_id: 'out-1',
        p_note: 'Ditolak oleh admin/supervisor',
        p_user: 'u-admin',
      });
    });
  });
});
