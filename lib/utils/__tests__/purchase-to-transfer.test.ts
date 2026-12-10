import { describe, it, expect } from 'vitest';
import {
  aggregatePurchaseItems,
  buildPurchaseTransferPrefill,
  calculateRemainingTransferQty,
  canUserTransferFromWarehouse,
  formatPrefillWarningMessage,
  formatPurchaseSourceLabel,
  formatPurchaseTransferNote,
  type WarehouseStockSnapshot,
} from '../purchase-to-transfer';
import type { TransferStok } from '@/types/warehouse';

const makeTransfer = (overrides: Partial<TransferStok> = {}): TransferStok => ({
  id: 'trf-1',
  nomor_transfer: 'TRF/2026/001',
  gudang_asal_id: 'g-pusat',
  gudang_tujuan_id: 'g-cabang',
  status: 'IN_TRANSIT',
  created_at: '2026-12-10T00:00:00Z',
  updated_at: '2026-12-10T00:00:00Z',
  items: [],
  ...overrides,
});

describe('purchase-to-transfer utilities', () => {
  describe('canUserTransferFromWarehouse', () => {
    const hasRoles = (userRoles: string[]) => (allowed: string[]) =>
      allowed.some((r) => userRoles.includes(r));

    it('rejects when fewer than 2 active warehouses exist', () => {
      expect(
        canUserTransferFromWarehouse({
          isAdmin: true,
          hasAnyRole: hasRoles(['admin']),
          userGudangId: null,
          sourceGudangId: 'g-1',
          activeWarehouseCount: 1,
        }),
      ).toBe(false);
    });

    it('rejects finance-only role to enforce separation of duties', () => {
      expect(
        canUserTransferFromWarehouse({
          isAdmin: false,
          hasAnyRole: hasRoles(['finance']),
          userGudangId: 'g-1',
          sourceGudangId: 'g-1',
          activeWarehouseCount: 2,
        }),
      ).toBe(false);
    });

    it('allows admin across any warehouse when >= 2 active warehouses exist', () => {
      expect(
        canUserTransferFromWarehouse({
          isAdmin: true,
          hasAnyRole: hasRoles(['admin']),
          userGudangId: null,
          sourceGudangId: 'g-2',
          activeWarehouseCount: 3,
        }),
      ).toBe(true);
    });

    it('allows kepala_gudang / kepala_cabang / staff_gudang only for matching assigned warehouse', () => {
      for (const role of ['kepala_gudang', 'kepala_cabang', 'staff_gudang']) {
        expect(
          canUserTransferFromWarehouse({
            isAdmin: false,
            hasAnyRole: hasRoles([role]),
            userGudangId: 'g-1',
            sourceGudangId: 'g-1',
            activeWarehouseCount: 2,
          }),
        ).toBe(true);

        expect(
          canUserTransferFromWarehouse({
            isAdmin: false,
            hasAnyRole: hasRoles([role]),
            userGudangId: 'g-1',
            sourceGudangId: 'g-2',
            activeWarehouseCount: 2,
          }),
        ).toBe(false);

        expect(
          canUserTransferFromWarehouse({
            isAdmin: false,
            hasAnyRole: hasRoles([role]),
            userGudangId: null,
            sourceGudangId: 'g-1',
            activeWarehouseCount: 2,
          }),
        ).toBe(false);
      }
    });
  });

  describe('aggregatePurchaseItems & calculateRemainingTransferQty', () => {
    it('merges duplicate inventory_id rows and ignores non-positive qty', () => {
      const aggregated = aggregatePurchaseItems([
        { inventory_id: 'inv-1', nama_barang: 'Item A', barcode: '111', qty: 4 },
        { inventory_id: 'inv-1', nama_barang: 'Item A', barcode: '111', qty: 6 },
        { inventory_id: 'inv-2', nama_barang: 'Item B', barcode: '222', qty: 3 },
        { inventory_id: 'inv-3', nama_barang: 'Item C', barcode: '333', qty: 0 },
      ]);

      expect(aggregated).toHaveLength(2);
      expect(aggregated[0]).toMatchObject({ inventory_id: 'inv-1', qty: 10 });
      expect(aggregated[1]).toMatchObject({ inventory_id: 'inv-2', qty: 3 });
    });

    it('deducts DRAFT/IN_TRANSIT/RECEIVED transfers and ignores CANCELED/REJECTED', () => {
      const aggregated = aggregatePurchaseItems([
        { inventory_id: 'inv-1', nama_barang: 'Item A', qty: 10 },
        { inventory_id: 'inv-2', nama_barang: 'Item B', qty: 5 },
      ]);

      const summary = calculateRemainingTransferQty(aggregated, [
        makeTransfer({
          id: 't-draft',
          status: 'DRAFT',
          items: [{ id: '1', transfer_id: 't-draft', inventory_id: 'inv-1', qty_kirim: 4, qty_terima: 0 }],
        }),
        makeTransfer({
          id: 't-received',
          status: 'RECEIVED',
          items: [{ id: '2', transfer_id: 't-received', inventory_id: 'inv-1', qty_kirim: 3, qty_terima: 3 }],
        }),
        makeTransfer({
          id: 't-canceled',
          status: 'CANCELED',
          items: [{ id: '3', transfer_id: 't-canceled', inventory_id: 'inv-2', qty_kirim: 5, qty_terima: 0 }],
        }),
        makeTransfer({
          id: 't-rejected',
          status: 'REJECTED',
          items: [{ id: '4', transfer_id: 't-rejected', inventory_id: 'inv-2', qty_kirim: 5, qty_terima: 0 }],
        }),
      ]);

      expect(summary.items[0]).toMatchObject({
        inventory_id: 'inv-1',
        qtySudahDitransfer: 7,
        sisaQty: 3,
      });
      expect(summary.items[1]).toMatchObject({
        inventory_id: 'inv-2',
        qtySudahDitransfer: 0,
        sisaQty: 5,
      });
      expect(summary.totalQtyBeli).toBe(15);
      expect(summary.totalQtyTransferred).toBe(7);
      expect(summary.totalSisaQty).toBe(8);
      expect(summary.isFullyTransferred).toBe(false);
    });

    it('marks isFullyTransferred when all remaining quantities reach 0', () => {
      const aggregated = aggregatePurchaseItems([
        { inventory_id: 'inv-1', nama_barang: 'Item A', qty: 5 },
      ]);
      const summary = calculateRemainingTransferQty(aggregated, [
        makeTransfer({
          status: 'IN_TRANSIT',
          items: [{ id: '1', transfer_id: 't-1', inventory_id: 'inv-1', qty_kirim: 5, qty_terima: 0 }],
        }),
      ]);
      expect(summary.isFullyTransferred).toBe(true);
      expect(summary.totalSisaQty).toBe(0);
    });
  });

  describe('formatPurchaseTransferNote & formatPurchaseSourceLabel', () => {
    it('omits supplier name in transfer note for Surat Jalan privacy', () => {
      expect(formatPurchaseTransferNote({ nomorNota: 'INV-009', tanggal: '2026-12-10' })).toBe(
        'Dari Pembelian Nota INV-009',
      );
      expect(formatPurchaseTransferNote({ nomorNota: '', tanggal: '2026-12-10' })).toBe(
        'Dari Pembelian 2026-12-10',
      );
    });

    it('includes supplier in source label only when includeSupplier is true', () => {
      expect(
        formatPurchaseSourceLabel({
          nomorNota: 'INV-009',
          supplierNama: 'PT Rahasia',
          includeSupplier: false,
        }),
      ).toBe('Nota INV-009');

      expect(
        formatPurchaseSourceLabel({
          nomorNota: 'INV-009',
          supplierNama: 'PT Rahasia',
          includeSupplier: true,
        }),
      ).toBe('Nota INV-009 • PT Rahasia');
    });
  });

  describe('buildPurchaseTransferPrefill', () => {
    it('clamps to stok_tersedia, skips out-of-stock/discontinued/already-transferred, and supports forceFullFallback', async () => {
      const stockSnapshots = new Map<string, WarehouseStockSnapshot>([
        ['inv-1', { inventory_id: 'inv-1', stok: 3, rak_lokasi: 'A1', nama_barang: 'Barang Clamped', kode_barcode: 'B1', unit: 'pcs', is_discontinued: false }],
        ['inv-2', { inventory_id: 'inv-2', stok: 0, rak_lokasi: null, nama_barang: 'Barang Habis', kode_barcode: 'B2', unit: 'pcs', is_discontinued: false }],
        ['inv-3', { inventory_id: 'inv-3', stok: 10, rak_lokasi: 'A3', nama_barang: 'Barang Discontinued', kode_barcode: 'B3', unit: 'pcs', is_discontinued: true }],
        ['inv-4', { inventory_id: 'inv-4', stok: 10, rak_lokasi: 'A4', nama_barang: 'Barang Full', kode_barcode: 'B4', unit: 'box', is_discontinued: false }],
      ]);

      const res = await buildPurchaseTransferPrefill({
        pembelian: {
          id: 'pemb-1',
          nomorNota: 'INV-123',
          supplierNama: 'PT Maju',
          tanggal: '2026-12-10',
          gudangId: 'g-pusat',
          items: [
            { inventory_id: 'inv-1', nama_barang: 'Barang Clamped', qty: 5 },
            { inventory_id: 'inv-2', nama_barang: 'Barang Habis', qty: 4 },
            { inventory_id: 'inv-3', nama_barang: 'Barang Discontinued', qty: 2 },
            { inventory_id: 'inv-4', nama_barang: 'Barang Full', qty: 6 },
          ],
        },
        existingTransfers: [
          makeTransfer({
            status: 'IN_TRANSIT',
            items: [{ id: 'x', transfer_id: 'trf-1', inventory_id: 'inv-4', qty_kirim: 6, qty_terima: 0 }],
          }),
        ],
        fallbackGudangId: 'g-default',
        includeSupplierInLabel: true,
        fetchStocks: async () => stockSnapshots,
      });

      expect(res.gudangAsalId).toBe('g-pusat');
      expect(res.pembelianLabel).toBe('Nota INV-123 • PT Maju');
      expect(res.catatan).toBe('Dari Pembelian Nota INV-123');
      expect(res.items).toEqual([
        {
          inventory_id: 'inv-1',
          nama_barang: 'Barang Clamped',
          kode_barcode: 'B1',
          unit: 'pcs',
          stok_tersedia: 3,
          qty_kirim: 3,
          catatan: '',
          rak_lokasi: 'A1',
        },
      ]);
      expect(res.warnings.clampedItems).toEqual([
        { nama_barang: 'Barang Clamped', requested: 5, available: 3 },
      ]);
      expect(res.warnings.skippedOutOfStock).toEqual(['Barang Habis']);
      expect(res.warnings.skippedDiscontinued).toEqual(['Barang Discontinued']);
      expect(res.warnings.skippedAlreadyTransferred).toEqual(['Barang Full']);
      expect(formatPrefillWarningMessage(res.warnings)).toContain('1 barang disesuaikan');

      const fallbackRes = await buildPurchaseTransferPrefill({
        pembelian: {
          id: 'pemb-1',
          nomorNota: 'INV-123',
          supplierNama: 'PT Maju',
          tanggal: '2026-12-10',
          gudangId: null,
          items: [{ inventory_id: 'inv-4', nama_barang: 'Barang Full', qty: 6 }],
        },
        existingTransfers: [
          makeTransfer({
            status: 'RECEIVED',
            items: [{ id: 'x', transfer_id: 'trf-1', inventory_id: 'inv-4', qty_kirim: 6, qty_terima: 6 }],
          }),
        ],
        fallbackGudangId: 'g-default',
        forceFullFallback: true,
        fetchStocks: async () => stockSnapshots,
      });

      expect(fallbackRes.gudangAsalId).toBe('g-default');
      expect(fallbackRes.isFullyTransferred).toBe(true);
      expect(fallbackRes.items[0]).toMatchObject({
        inventory_id: 'inv-4',
        qty_kirim: 6,
      });
    });
  });
});
