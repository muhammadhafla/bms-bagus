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

import { kasApi } from '../kas';
import { stockAdjustmentApi } from '../stockAdjustment';

describe('kasApi & stockAdjustmentApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'admin-1' } } });
  });

  describe('kasApi.getSummary', () => {
    it('returns RPC summary directly when get_kas_summary succeeds', async () => {
      rpcMock.mockResolvedValueOnce({
        data: { pemasukan: '500000', pengeluaran: '120000', saldo: '380000' },
        error: null,
      });

      const res = await kasApi.getSummary({
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        gudangId: 'g-1',
      });
      expect(res).toEqual({
        pemasukan: 500000,
        pengeluaran: 120000,
        saldo: 380000,
        error: null,
      });
    });

    it('fails closed (no client-side fallback truncation) when RPC fails', async () => {
      const rpcErr = new Error('RPC missing');
      rpcMock.mockResolvedValueOnce({ data: null, error: rpcErr });

      const res = await kasApi.getSummary({});
      expect(res).toEqual({
        pemasukan: 0,
        pengeluaran: 0,
        saldo: 0,
        error: rpcErr,
      });
      expect(fromMock).not.toHaveBeenCalled();
    });
  });

  describe('kasApi.getCurrentShiftBalance', () => {
    it('uses get_current_shift_balance RPC server-side', async () => {
      rpcMock.mockResolvedValueOnce({
        data: { pemasukan: '250000', pengeluaran: '50000', saldo: '200000' },
        error: null,
      });

      const res = await kasApi.getCurrentShiftBalance('u-1');
      expect(rpcMock).toHaveBeenCalledWith('get_current_shift_balance', { p_user_id: 'u-1' });
      expect(res).toEqual({
        pemasukan: 250000,
        pengeluaran: 50000,
        saldo: 200000,
        error: null,
      });
    });
  });

  describe('kasApi.getShiftSummary', () => {
    it('groups shift totals by userId and gudangId', async () => {
      const chain: any = {
        gte: vi.fn(() => chain),
        lte: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        then: (resolve: (v: unknown) => void) =>
          Promise.resolve({
            data: [
              {
                tipe: 'JUAL',
                jumlah: 80000,
                created_by: 'u-1',
                created_at: '2026-11-30T08:00:00Z',
                gudang_id: 'g-1',
                profiles: { nama: 'Rina' },
                gudang: { id: 'g-1', nama: 'Pusat', kode_gudang: 'PST' },
              },
              {
                tipe: 'TARIK',
                jumlah: 20000,
                created_by: 'u-1',
                created_at: '2026-11-30T09:00:00Z',
                gudang_id: 'g-1',
                profiles: { nama: 'Rina' },
                gudang: { id: 'g-1', nama: 'Pusat', kode_gudang: 'PST' },
              },
            ],
            error: null,
          }).then(resolve),
      };
      fromMock.mockReturnValue({ select: () => chain });

      const res = await kasApi.getShiftSummary('2026-11-30', 'g-1');
      expect(res.error).toBeNull();
      expect(res.data).toHaveLength(1);
      expect(res.data[0]).toMatchObject({
        userId: 'u-1',
        userName: 'Rina',
        pemasukan: 80000,
        pengeluaran: 20000,
        saldo: 60000,
      });
    });
  });

  describe('stockAdjustmentApi', () => {
    it('enriches adjustments with inventory names and calls process_opname_adjustments RPC', async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_adjustments') {
          return {
            select: () => ({
              order: vi.fn().mockResolvedValue({
                data: [{ id: 'adj-1', inventory_id: 'inv-1', adjustment_qty: -2 }],
                error: null,
              }),
            }),
          };
        }
        return {
          select: () => ({
            in: vi.fn().mockResolvedValue({
              data: [{ id: 'inv-1', nama_barang: 'Spidol' }],
              error: null,
            }),
          }),
        };
      });

      const listRes = await stockAdjustmentApi.getAll();
      expect(listRes.error).toBeNull();
      expect(listRes.data?.[0].inventory?.nama_barang).toBe('Spidol');

      getUserMock.mockResolvedValueOnce({ data: { user: null } });
      const unauthRes = await stockAdjustmentApi.processOpnameAdjustments('op-1');
      expect(unauthRes.error?.message).toBe('User not authenticated');

      rpcMock.mockResolvedValueOnce({
        data: { success: true, processed_items: 3, opname_id: 'op-1' },
        error: null,
      });
      const rpcRes = await stockAdjustmentApi.processOpnameAdjustments('op-1');
      expect(rpcRes).toEqual({
        data: { success: true, processed_items: 3, opname_id: 'op-1' },
        error: null,
      });
      expect(rpcMock).toHaveBeenCalledWith('process_opname_adjustments', {
        p_opname_id: 'op-1',
        p_user_id: 'admin-1',
      });
    });
  });
});
