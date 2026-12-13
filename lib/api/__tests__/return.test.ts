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

vi.mock('@/lib/utils', () => ({
  generateIdempotencyKey: () => '11111111-1111-4111-8111-111111111111',
  sanitizeSearchQuery: (q: string) => q,
}));

import {
  returnApi,
  calculateAutoFifoBatches,
  getReturnItemSubtotal,
  hasMixedAllocatedBatchPrices,
  normalizeMetodeKompensasi,
  computeReturnCreditAllocations,
  getActiveReturnItemQty,
  getRejectedReturnItemQty,
  ALASAN_RETUR_LABEL_MAP,
  STATUS_KOMPENSASI_META,
  type BatchAllocationItem,
  type AvailableReturnCredit,
} from '../return';

describe('returnApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  });

  it('finds suppliers by barcode and resolves inventory by kode_barcode column', async () => {
    rpcMock.mockResolvedValue({
      data: [{ supplier_id: 'sup-1', supplier_nama: 'Supplier A' }],
      error: null,
    });

    const invEqMock = vi.fn().mockReturnValue({
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'inv-1' }, error: null }),
    });
    const purchaseEqMock = vi.fn().mockResolvedValue({
      data: [
        {
          harga_beli: 10000,
          diskon: 500,
          pembelian: { supplier_id: 'sup-1', tanggal: '2026-01-10', nomor_nota: 'INV-01' },
        },
      ],
      error: null,
    });

    fromMock.mockImplementation((table: string) => {
      if (table === 'inventory') {
        return { select: () => ({ eq: invEqMock }) };
      }
      if (table === 'pembelian_items') {
        return {
          select: () => ({
            eq: purchaseEqMock,
          }),
        };
      }
      return {};
    });

    const res = await returnApi.findSuppliersByBarcode('BRG-001');
    expect(invEqMock).toHaveBeenCalledWith('kode_barcode', 'BRG-001');
    expect(purchaseEqMock).toHaveBeenCalledWith('inventory_id', 'inv-1');
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(1);
    expect(res.data?.[0]).toMatchObject({
      supplier_id: 'sup-1',
      harga_beli: 10000,
      diskon: 500,
      nomor_nota: 'INV-01',
    });
  });

  it('does not scan pembelian_items unfiltered when inventory_id cannot be resolved in findSuppliersByBarcode', async () => {
    rpcMock.mockResolvedValue({
      data: [{ supplier_id: 'sup-1', supplier_nama: 'Supplier A', total_qty_remaining: 5 }],
      error: null,
    });
    const invEqMock = vi.fn().mockReturnValue({
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
    fromMock.mockImplementation((table: string) => {
      if (table === 'inventory') return { select: () => ({ eq: invEqMock }) };
      throw new Error(`Should not query ${table} without resolvedInvId`);
    });

    const res = await returnApi.findSuppliersByBarcode('UNKNOWN');
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(1);
    expect(fromMock).toHaveBeenCalledTimes(1);
  });

  it('submits pembelian return passing empty string fallback for optional p_note', async () => {
    rpcMock.mockResolvedValue({ data: { return_id: 'ret-1' }, error: null });

    const res = await returnApi.submitPembelianReturn({
      original_transaction_id: 'pemb-1',
      tanggal: '2026-01-15',
      items: [{ pembelian_item_id: 'pi-1', qty: 2 }],
    });

    expect(res.error).toBeNull();
    expect(rpcMock).toHaveBeenCalledWith(
      'pembelian_return_create',
      expect.objectContaining({
        p_pembelian_id: 'pemb-1',
        p_note: '',
        p_created_by: 'user-1',
      }),
    );
  });

  describe('submitBatchReturn', () => {
    it('returns error when unauthenticated', async () => {
      getUserMock.mockResolvedValue({ data: { user: null } });
      const res = await returnApi.submitBatchReturn({
        supplier_id: 'sup-1',
        supplier_nama: 'Supplier A',
        tanggal: '2026-01-15',
        items: [{ pembelian_item_id: 'pi-1', inventory_id: 'inv-1', qty: 2 }],
      });
      expect(res.data).toBeNull();
      expect(res.error?.message).toBe('User not authenticated');
    });

    it('normalizes array, object, and string RPC return_id responses', async () => {
      rpcMock.mockResolvedValueOnce({ data: [{ return_id: 'ret-arr' }], error: null });
      const arrRes = await returnApi.submitBatchReturn({
        supplier_id: 'sup-1',
        supplier_nama: 'Supplier A',
        tanggal: '2026-01-15',
        items: [{ pembelian_item_id: 'pi-1', inventory_id: 'inv-1', qty: 1 }],
      });
      expect(arrRes).toEqual({ data: 'ret-arr', error: null });

      rpcMock.mockResolvedValueOnce({ data: { id: 'ret-obj' }, error: null });
      const objRes = await returnApi.submitBatchReturn({
        supplier_id: 'sup-1',
        supplier_nama: 'Supplier A',
        tanggal: '2026-01-15',
        items: [{ pembelian_item_id: 'pi-1', inventory_id: 'inv-1', qty: 1 }],
      });
      expect(objRes).toEqual({ data: 'ret-obj', error: null });

      rpcMock.mockResolvedValueOnce({ data: 'ret-str', error: null });
      const strRes = await returnApi.submitBatchReturn({
        supplier_id: 'sup-1',
        supplier_nama: 'Supplier A',
        tanggal: '2026-01-15',
        metode_kompensasi: 'refund_kas',
        refund_received: true,
        items: [{ pembelian_item_id: 'pi-1', inventory_id: 'inv-1', qty: 1 }],
      });
      expect(strRes).toEqual({ data: 'ret-str', error: null });
      expect(rpcMock).toHaveBeenLastCalledWith(
        'proses_return_batch_v2',
        expect.objectContaining({
          p_metode_kompensasi: 'refund_kas',
          p_refund_received: true,
        }),
      );
    });
  });

  describe('getAvailableReturnCredits & settleReturn', () => {
    it('normalizes numeric fields from get_available_return_credits RPC', async () => {
      rpcMock.mockResolvedValueOnce({
        data: [
          {
            return_id: 'ret-1',
            tanggal: '2026-12-10',
            created_at: '2026-12-10T03:00:00Z',
            gudang_id: 'g-1',
            gudang_nama: 'Pusat',
            nominal_kompensasi: '150000',
            nominal_terpakai: '50000',
            sisa_nominal: '100000',
            allocated_in_current: '0',
            note: null,
          },
        ],
        error: null,
      });

      const res = await returnApi.getAvailableReturnCredits('sup-1', 'g-1');
      expect(rpcMock).toHaveBeenCalledWith('get_available_return_credits', {
        p_supplier_id: 'sup-1',
        p_gudang_id: 'g-1',
        p_exclude_pembelian_id: undefined,
      });
      expect(res.error).toBeNull();
      expect(res.data?.[0]).toMatchObject({
        return_id: 'ret-1',
        nominal_kompensasi: 150000,
        nominal_terpakai: 50000,
        sisa_nominal: 100000,
      });
    });

    it('calls settle_pembelian_return RPC with action and options', async () => {
      rpcMock.mockResolvedValueOnce({ data: { success: true }, error: null });
      const res = await returnApi.settleReturn('ret-1', 'confirm_refund', {
        tanggal: '2026-12-13',
      });
      expect(res.error).toBeNull();
      expect(rpcMock).toHaveBeenCalledWith('settle_pembelian_return', {
        p_return_id: 'ret-1',
        p_action: 'confirm_refund',
        p_new_metode: undefined,
        p_tanggal: '2026-12-13',
      });
    });

    it('calls reject_pembelian_return_items RPC for restock and writeoff dispositions', async () => {
      rpcMock.mockResolvedValueOnce({
        data: { success: true, status_kompensasi: 'DITOLAK' },
        error: null,
      });
      const restockRes = await returnApi.rejectReturnItems('ret-1', {
        items: [{ return_item_id: 'pri-1', reject_qty: 2 }],
        disposition: 'restock',
        reason: 'Kemasan bagus, ditolak karena lewat batas waktu',
        tanggal: '2026-12-13',
      });
      expect(restockRes.error).toBeNull();
      expect(rpcMock).toHaveBeenCalledWith('reject_pembelian_return_items', {
        p_return_id: 'ret-1',
        p_items: [{ return_item_id: 'pri-1', reject_qty: 2 }],
        p_disposition: 'restock',
        p_reason: 'Kemasan bagus, ditolak karena lewat batas waktu',
        p_writeoff_tipe: 'RUSAK',
        p_tanggal: '2026-12-13',
      });

      rpcMock.mockResolvedValueOnce({
        data: { success: true, status_kompensasi: 'BELUM_DIPAKAI', nomor_dokumen: 'OUT/202612/0001' },
        error: null,
      });
      const writeoffRes = await returnApi.rejectReturnItems('ret-1', {
        items: [{ return_item_id: 'pri-2', reject_qty: 1 }],
        disposition: 'writeoff',
        reason: 'Expired di jalan',
        writeoffTipe: 'KADALUARSA',
        tanggal: '2026-12-13',
      });
      expect(writeoffRes.error).toBeNull();
      expect(rpcMock).toHaveBeenLastCalledWith('reject_pembelian_return_items', {
        p_return_id: 'ret-1',
        p_items: [{ return_item_id: 'pri-2', reject_qty: 1 }],
        p_disposition: 'writeoff',
        p_reason: 'Expired di jalan',
        p_writeoff_tipe: 'KADALUARSA',
        p_tanggal: '2026-12-13',
      });
    });
  });

  describe('domain helpers', () => {
    it('computes return item subtotal and detects mixed batch prices', () => {
      const batches: BatchAllocationItem[] = [
        {
          pembelian_item_id: 'pi-1',
          pembelian_id: 'p-1',
          tanggal_pembelian: '2026-01-01',
          harga_beli: 10000,
          diskon: 500,
          qty_original: 5,
          qty_returned: 0,
          qty_remaining: 5,
          allocated_qty: 2,
        },
        {
          pembelian_item_id: 'pi-2',
          pembelian_id: 'p-2',
          tanggal_pembelian: '2026-01-05',
          harga_beli: 12000,
          diskon: 0,
          qty_original: 5,
          qty_returned: 0,
          qty_remaining: 5,
          allocated_qty: 1,
        },
      ];

      expect(getReturnItemSubtotal(batches)).toBe(2 * 9500 + 1 * 12000);
      expect(hasMixedAllocatedBatchPrices(batches)).toBe(true);
      expect(
        hasMixedAllocatedBatchPrices([
          batches[0],
          { ...batches[1], allocated_qty: 0 },
        ]),
      ).toBe(false);
    });

    it('normalizes legacy metode kompensasi, status meta, qty helpers, and maps alasan labels', () => {
      expect(normalizeMetodeKompensasi('potong_hutang')).toBe('potong_nota');
      expect(normalizeMetodeKompensasi('refund_kas')).toBe('refund_kas');
      expect(normalizeMetodeKompensasi('tukar_barang')).toBe('tukar_barang');
      expect(normalizeMetodeKompensasi(null)).toBe('potong_nota');
      expect(ALASAN_RETUR_LABEL_MAP.salah_kirim).toBe('Salah Kirim');
      expect(ALASAN_RETUR_LABEL_MAP.konsinyasi).toBe('Tidak Laku');
      expect(STATUS_KOMPENSASI_META.DITOLAK).toEqual({
        label: 'Ditolak Supplier',
        tone: 'danger',
      });
      expect(
        getRejectedReturnItemQty({ qty_ditolak_restock: 2, qty_ditolak_writeoff: 1 }),
      ).toBe(3);
      expect(
        getActiveReturnItemQty({
          qty: 10,
          qty_ditolak_restock: 2,
          qty_ditolak_writeoff: 3,
          voided_at: null,
        }),
      ).toBe(5);
      expect(
        getActiveReturnItemQty({
          qty: 10,
          qty_ditolak_restock: 0,
          qty_ditolak_writeoff: 0,
          voided_at: '2026-12-13T00:00:00Z',
        }),
      ).toBe(0);
    });

    it('allocates return credits clamped to maxNotaTotal in FIFO order', () => {
      const credits: AvailableReturnCredit[] = [
        {
          return_id: 'ret-1',
          tanggal: '2026-12-01',
          created_at: '2026-12-01T00:00:00Z',
          gudang_id: 'g-1',
          gudang_nama: 'Pusat',
          nominal_kompensasi: 100000,
          nominal_terpakai: 0,
          sisa_nominal: 100000,
          allocated_in_current: 0,
          note: null,
        },
        {
          return_id: 'ret-2',
          tanggal: '2026-12-02',
          created_at: '2026-12-02T00:00:00Z',
          gudang_id: 'g-1',
          gudang_nama: 'Pusat',
          nominal_kompensasi: 80000,
          nominal_terpakai: 0,
          sisa_nominal: 80000,
          allocated_in_current: 0,
          note: null,
        },
      ];

      const summary = computeReturnCreditAllocations(credits, ['ret-1', 'ret-2'], 130000);
      expect(summary.totalPotongan).toBe(130000);
      expect(summary.totalBayarBersih).toBe(0);
      expect(summary.allocations).toEqual([
        {
          pembelian_return_id: 'ret-1',
          nominal: 100000,
          sisaSebelum: 100000,
          sisaSetelahPakai: 0,
        },
        {
          pembelian_return_id: 'ret-2',
          nominal: 30000,
          sisaSebelum: 80000,
          sisaSetelahPakai: 50000,
        },
      ]);
    });
  });

  describe('calculateAutoFifoBatches', () => {
    const makeBatch = (id: string, qtyRemaining: number): BatchAllocationItem => ({
      pembelian_item_id: id,
      pembelian_id: `p-${id}`,
      tanggal_pembelian: '2026-01-01',
      harga_beli: 10000,
      diskon: 0,
      qty_original: qtyRemaining,
      qty_returned: 0,
      qty_remaining: qtyRemaining,
      allocated_qty: 0,
    });

    it('allocates target qty across batches in FIFO order', () => {
      const batches = [makeBatch('b1', 3), makeBatch('b2', 5), makeBatch('b3', 4)];
      const allocated = calculateAutoFifoBatches(batches, 6);
      expect(allocated.map((b) => b.allocated_qty)).toEqual([3, 3, 0]);
    });

    it('handles zero, negative, and over-limit target quantities cleanly', () => {
      const batches = [makeBatch('b1', 3), makeBatch('b2', 2)];
      expect(calculateAutoFifoBatches(batches, 0).map((b) => b.allocated_qty)).toEqual([0, 0]);
      expect(calculateAutoFifoBatches(batches, -5).map((b) => b.allocated_qty)).toEqual([0, 0]);
      expect(calculateAutoFifoBatches(batches, 100).map((b) => b.allocated_qty)).toEqual([3, 2]);
    });
  });

  describe('detail & list embedded queries', () => {
    it('fetches pembelian return detail in a single embedded query and handles errors', async () => {
      const selectMock = vi.fn(() => ({
        eq: () => ({
          single: vi.fn().mockResolvedValue({
            data: {
              id: 'ret-p-1',
              items: [{ id: 'pri-1', nama_barang: 'Pulpen', qty: 2, harga_final: 5000 }],
            },
            error: null,
          }),
        }),
      }));
      fromMock.mockImplementation((table: string) => {
        if (table === 'pembelian_return') return { select: selectMock };
        throw new Error(`Unexpected second query on ${table}`);
      });

      const res = await returnApi.getReturnDetail('ret-p-1');
      expect(res.error).toBeNull();
      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(selectMock).toHaveBeenCalledWith(
        '*, gudang:gudang_id(id, nama), items:pembelian_return_items(*), allocations:pembelian_return_allocations(id, nominal, created_at, pembelian:pembelian_id(id, nomor_nota, tanggal))',
      );
      expect(res.data?.items).toHaveLength(1);
      expect(res.data?.allocations).toEqual([]);

      fromMock.mockImplementationOnce(() => ({
        select: () => ({
          eq: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: new Error('Return not found') }),
          }),
        }),
      }));
      const errRes = await returnApi.getReturnDetail('missing');
      expect(errRes.data).toBeNull();
      expect(errRes.error?.message).toBe('Return not found');
    });

    it('fetches penjualan return detail in a single embedded query', async () => {
      const selectMock = vi.fn(() => ({
        eq: () => ({
          single: vi.fn().mockResolvedValue({
            data: {
              id: 'ret-s-1',
              items: [{ id: 'sri-1', nama_barang: 'Buku', qty: 1, harga_final: 12000 }],
            },
            error: null,
          }),
        }),
      }));
      fromMock.mockImplementation((table: string) => {
        if (table === 'penjualan_return') return { select: selectMock };
        throw new Error(`Unexpected second query on ${table}`);
      });

      const res = await returnApi.getPenjualanReturnDetail('ret-s-1');
      expect(res.error).toBeNull();
      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(selectMock).toHaveBeenCalledWith('*, items:penjualan_return_items(*)');
      expect(res.data?.items[0].nama_barang).toBe('Buku');
    });

    it('includes nama_barang in getAllPenjualanReturns and getAllPembelianReturns', async () => {
      const makeListChain = (rows: any[]) => {
        const chain: any = {
          order: vi.fn(() => chain),
          limit: vi.fn(() => chain),
          range: vi.fn(() => chain),
          ilike: vi.fn(() => chain),
          or: vi.fn(() => chain),
          gte: vi.fn(() => chain),
          lte: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          not: vi.fn(() => chain),
          then: (resolve: (v: unknown) => void) =>
            Promise.resolve({ data: rows, count: rows.length, error: null }).then(resolve),
        };
        return chain;
      };

      const selectSales = vi.fn(() =>
        makeListChain([
          {
            id: 'rs-1',
            items: [{ nama_barang: 'Penghapus', harga_final: 2000, qty: 3 }],
          },
        ]),
      );
      fromMock.mockImplementationOnce(() => ({ select: selectSales }));
      const salesRes = await returnApi.getAllPenjualanReturns({ limit: 20 });
      expect(selectSales).toHaveBeenCalledWith(
        '*, items:penjualan_return_items(nama_barang, harga_final, qty)',
        { count: 'exact' },
      );
      expect(salesRes.data?.[0].total).toBe(6000);

      const listChain = makeListChain([
        {
          id: 'rp-1',
          items: [
            { nama_barang: 'Spidol', harga_beli: 4000, diskon: 0, harga_final: 8000, qty: 2, voided_at: null },
            { nama_barang: 'Voided', harga_beli: 1000, diskon: 0, harga_final: 1000, qty: 1, voided_at: '2026-01-02' },
          ],
        },
      ]);
      const selectPurchases = vi.fn(() => listChain);
      fromMock.mockImplementationOnce(() => ({ select: selectPurchases }));
      const purchRes = await returnApi.getAllPembelianReturns({ limit: 20, statusFilter: 'active' });
      expect(selectPurchases).toHaveBeenCalledWith(
        '*, gudang:gudang_id(id, nama), items:pembelian_return_items(nama_barang, harga_beli, diskon, harga_final, qty, qty_ditolak_restock, qty_ditolak_writeoff, voided_at)',
        { count: 'exact' },
      );
      expect(listChain.not).toHaveBeenCalledWith('status_kompensasi', 'in', '(SELESAI,DITOLAK)');
      expect(purchRes.data?.[0].total).toBe(8000);

      const rejectedChain = makeListChain([]);
      fromMock.mockImplementationOnce(() => ({ select: () => rejectedChain }));
      await returnApi.getAllPembelianReturns({ limit: 20, statusFilter: 'rejected' });
      expect(rejectedChain.eq).toHaveBeenCalledWith('status_kompensasi', 'DITOLAK');
    });
  });
});
