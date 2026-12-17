import { describe, it, expect, beforeEach } from 'vitest';
import { useBulkPrintStore } from '../../store';
import { useTransferStore } from '../useTransferStore';
import { getLocalDateString } from '../../utils';
import { InventoryItem } from '@/types/inventory';

const mockPrintItem = (overrides = {}): InventoryItem => ({
  id: 'inv-1',
  nama_barang: 'Buku Tulis',
  kode_barcode: '8991002',
  stok: 50,
  harga_beli: 3000,
  harga_jual: 5000,
  diskon: 0,
  minimum_stock: 5,
  unit: 'pcs',
  kategori: { id: 'cat-1', nama: 'ATK' },
  ...overrides,
});

describe('useTransferStore & useBulkPrintStore', () => {
  beforeEach(() => {
    useTransferStore.getState().reset();
    useBulkPrintStore.getState().reset();
  });

  describe('useTransferStore', () => {
    it('initializes and resets tanggalKirim using WIB local date', () => {
      expect(useTransferStore.getState().tanggalKirim).toBe(getLocalDateString());

      useTransferStore.getState().setTanggalKirim('2025-02-02');
      useTransferStore.getState().setKurir('JNE');
      useTransferStore.getState().addItem({
        inventory_id: 'inv-1',
        nama_barang: 'Kertas A4',
        kode_barcode: '8991001',
        unit: 'rim',
        stok_tersedia: 20,
        qty_kirim: 5,
      });

      expect(useTransferStore.getState().getTotalItems()).toBe(1);
      expect(useTransferStore.getState().getTotalQty()).toBe(5);

      useTransferStore.getState().reset();
      expect(useTransferStore.getState().tanggalKirim).toBe(getLocalDateString());
      expect(useTransferStore.getState().kurir).toBe('');
      expect(useTransferStore.getState().items).toHaveLength(0);
    });

    it('rejects adding items with zero stock or incrementing beyond stok_tersedia', () => {
      const emptyRes = useTransferStore.getState().addItem({
        inventory_id: 'inv-empty',
        nama_barang: 'Kosong',
        kode_barcode: '000',
        unit: 'pcs',
        stok_tersedia: 0,
      });
      expect(emptyRes.added).toBe(false);
      expect(emptyRes.message).toContain('kosong');

      const okAdd = useTransferStore.getState().addItem({
        inventory_id: 'inv-limited',
        nama_barang: 'Terbatas',
        kode_barcode: '111',
        unit: 'pcs',
        stok_tersedia: 5,
        qty_kirim: 4,
      });
      expect(okAdd).toEqual({ added: true, isIncremented: false });

      const overAdd = useTransferStore.getState().addItem({
        inventory_id: 'inv-limited',
        nama_barang: 'Terbatas',
        kode_barcode: '111',
        unit: 'pcs',
        stok_tersedia: 5,
        qty_kirim: 2,
      });
      expect(overAdd.added).toBe(false);
      expect(overAdd.message).toContain('Stok tidak mencukupi');
      expect(useTransferStore.getState().items[0].qty_kirim).toBe(4);
    });

    it('clamps updateQty to stok_tersedia and removes item when qty <= 0', () => {
      useTransferStore.getState().addItem({
        inventory_id: 'inv-1',
        nama_barang: 'Item 1',
        kode_barcode: '111',
        unit: 'pcs',
        stok_tersedia: 10,
        qty_kirim: 2,
      });

      useTransferStore.getState().updateQty('inv-1', 99);
      expect(useTransferStore.getState().items[0].qty_kirim).toBe(10);

      useTransferStore.getState().updateQty('inv-1', 0);
      expect(useTransferStore.getState().items).toHaveLength(0);
    });

    it('prefills from pembelian, clears source link, and resets source metadata on reset()', () => {
      useTransferStore.getState().prefillFromPembelian({
        pembelianId: 'pemb-1',
        pembelianLabel: 'Nota INV-01',
        gudangAsalId: 'g-pusat',
        gudangTujuanId: 'g-pusat',
        catatan: 'Dari Pembelian Nota INV-01',
        items: [
          {
            inventory_id: 'inv-1',
            nama_barang: 'Buku',
            kode_barcode: '111',
            unit: 'pcs',
            stok_tersedia: 10,
            qty_kirim: 4,
            catatan: '',
          },
        ],
      });

      const prefilled = useTransferStore.getState();
      expect(prefilled.sourcePembelianId).toBe('pemb-1');
      expect(prefilled.sourcePembelianLabel).toBe('Nota INV-01');
      expect(prefilled.gudangAsalId).toBe('g-pusat');
      expect(prefilled.gudangTujuanId).toBe('');
      expect(prefilled.items).toHaveLength(1);

      useTransferStore.getState().clearSourcePembelian();
      expect(useTransferStore.getState().sourcePembelianId).toBeNull();
      expect(useTransferStore.getState().sourcePembelianLabel).toBeNull();

      useTransferStore.getState().prefillFromPembelian({
        pembelianId: 'pemb-2',
        pembelianLabel: 'Nota INV-02',
        gudangAsalId: 'g-pusat',
        catatan: 'Dari Pembelian Nota INV-02',
        items: [],
      });
      useTransferStore.getState().reset();
      expect(useTransferStore.getState().sourcePembelianId).toBeNull();
      expect(useTransferStore.getState().sourcePembelianLabel).toBeNull();
      expect(useTransferStore.getState().catatan).toBe('');
    });

    it('bulkUpdateQty handles fixed and percent modes, clamps to stok_tersedia, and skips zero stock', () => {
      useTransferStore.getState().prefillFromPembelian({
        pembelianId: 'pemb-bulk',
        pembelianLabel: 'Nota BULK-01',
        gudangAsalId: 'g-pusat',
        catatan: '',
        items: [
          {
            inventory_id: 'inv-1',
            nama_barang: 'Item A',
            kode_barcode: '111',
            unit: 'pcs',
            stok_tersedia: 10,
            qty_kirim: 4,
            catatan: '',
          },
          {
            inventory_id: 'inv-2',
            nama_barang: 'Item B',
            kode_barcode: '222',
            unit: 'pcs',
            stok_tersedia: 3,
            qty_kirim: 1,
            catatan: '',
          },
          {
            inventory_id: 'inv-zero',
            nama_barang: 'Item Kosong',
            kode_barcode: '333',
            unit: 'pcs',
            stok_tersedia: 0,
            qty_kirim: 1,
            catatan: '',
          },
        ],
      });

      const fixedRes = useTransferStore
        .getState()
        .bulkUpdateQty(['inv-1', 'inv-2', 'inv-zero'], 5, 'fixed');
      expect(fixedRes).toEqual({
        updatedCount: 2,
        clampedIds: ['inv-2'],
        clampedNames: ['Item B'],
        skippedZeroStockIds: ['inv-zero'],
        skippedZeroStockNames: ['Item Kosong'],
      });
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-1')?.qty_kirim).toBe(5);
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-2')?.qty_kirim).toBe(3);
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-zero')?.qty_kirim).toBe(1);

      // Percent 50%: inv-1 (5 -> 3), inv-2 (3 -> 2)
      const pctRes = useTransferStore
        .getState()
        .bulkUpdateQty(['inv-1', 'inv-2'], 50, 'percent');
      expect(pctRes.updatedCount).toBe(2);
      expect(pctRes.clampedIds).toEqual([]);
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-1')?.qty_kirim).toBe(3);
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-2')?.qty_kirim).toBe(2);

      // Percent 10% on qty 2 rounds to min 1 pcs; 300% on qty 2 = 6 -> clamped to 3
      const pctClampRes = useTransferStore
        .getState()
        .bulkUpdateQty(['inv-2'], 300, 'percent');
      expect(pctClampRes.clampedIds).toEqual(['inv-2']);
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-2')?.qty_kirim).toBe(3);

      const pctMinRes = useTransferStore
        .getState()
        .bulkUpdateQty(['inv-1'], 10, 'percent');
      expect(pctMinRes.updatedCount).toBe(1);
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-1')?.qty_kirim).toBe(1);
    });

    it('bulkSetMaxQty, bulkUpdateCatatan, and bulkRemoveItems update and clean state', () => {
      useTransferStore.getState().prefillFromPembelian({
        pembelianId: 'pemb-bulk-2',
        pembelianLabel: 'Nota BULK-02',
        gudangAsalId: 'g-pusat',
        catatan: '',
        items: [
          {
            inventory_id: 'inv-1',
            nama_barang: 'Item A',
            kode_barcode: '111',
            unit: 'pcs',
            stok_tersedia: 12,
            qty_kirim: 2,
            catatan: 'Lama',
          },
          {
            inventory_id: 'inv-2',
            nama_barang: 'Item B',
            kode_barcode: '222',
            unit: 'pcs',
            stok_tersedia: 8,
            qty_kirim: 3,
            catatan: '',
          },
          {
            inventory_id: 'inv-zero',
            nama_barang: 'Item Kosong',
            kode_barcode: '333',
            unit: 'pcs',
            stok_tersedia: 0,
            qty_kirim: 1,
            catatan: '',
          },
        ],
      });
      useTransferStore.getState().setHighlightedItemId('inv-1');

      const maxRes = useTransferStore.getState().bulkSetMaxQty(['inv-1', 'inv-zero']);
      expect(maxRes).toEqual({
        updatedCount: 1,
        skippedZeroStockIds: ['inv-zero'],
        skippedZeroStockNames: ['Item Kosong'],
      });
      expect(useTransferStore.getState().items.find((i) => i.inventory_id === 'inv-1')?.qty_kirim).toBe(12);

      const noteCount = useTransferStore
        .getState()
        .bulkUpdateCatatan(['inv-1', 'inv-2'], '  Kardus #1  ');
      expect(noteCount).toBe(2);
      expect(useTransferStore.getState().items[0].catatan).toBe('Kardus #1');
      expect(useTransferStore.getState().items[1].catatan).toBe('Kardus #1');

      useTransferStore.getState().bulkUpdateCatatan(['inv-1'], '');
      expect(useTransferStore.getState().items[0].catatan).toBe('');

      const removed = useTransferStore.getState().bulkRemoveItems(['inv-1', 'inv-zero']);
      expect(removed).toBe(2);
      expect(useTransferStore.getState().items.map((i) => i.inventory_id)).toEqual(['inv-2']);
      expect(useTransferStore.getState().highlightedItemId).toBeNull();
    });
  });

  describe('useBulkPrintStore', () => {
    it('adds, increments, updates, removes, and resets print items', () => {
      useBulkPrintStore.getState().addItem(mockPrintItem({ id: 'p-1' }), 2);
      useBulkPrintStore.getState().addItem(mockPrintItem({ id: 'p-1' }), 3);
      expect(useBulkPrintStore.getState().items).toHaveLength(1);
      expect(useBulkPrintStore.getState().items[0].qty).toBe(5);

      useBulkPrintStore.getState().updateQty('p-1', 8);
      expect(useBulkPrintStore.getState().items[0].qty).toBe(8);

      useBulkPrintStore.getState().updateQty('p-1', 0);
      expect(useBulkPrintStore.getState().items).toHaveLength(0);

      useBulkPrintStore.getState().addItem(mockPrintItem({ id: 'p-2' }));
      useBulkPrintStore.getState().addItem(mockPrintItem({ id: 'p-3' }));
      useBulkPrintStore.getState().removeItem('p-2');
      expect(useBulkPrintStore.getState().items.map((i) => i.id)).toEqual(['p-3']);

      useBulkPrintStore.getState().reset();
      expect(useBulkPrintStore.getState().items).toHaveLength(0);
    });

    it('strips purchase CartItem fields such as lineId so updateQty and removeItem work', () => {
      const cartItemPayload = {
        ...mockPrintItem({ id: 'inv-purch-1', diskon: 0 }),
        lineId: 'inv-purch-1:1734000000000:1',
        pembelian_item_id: 'pi-1',
        diskon_persen: 10,
        diskon_mode: 'persen',
        harga_final: 2700,
        subtotal: 5400,
      };

      useBulkPrintStore.getState().addItem(cartItemPayload as unknown as InventoryItem, 3);
      const stored = useBulkPrintStore.getState().items[0] as unknown as Record<string, unknown>;

      expect(stored.qty).toBe(3);
      expect(stored.lineId).toBeUndefined();
      expect(stored.pembelian_item_id).toBeUndefined();
      expect(stored.diskon_persen).toBeUndefined();
      expect(stored.diskon_mode).toBeUndefined();
      expect(stored.harga_final).toBeUndefined();
      expect(stored.subtotal).toBeUndefined();

      useBulkPrintStore.getState().updateQty('inv-purch-1', 9);
      expect(useBulkPrintStore.getState().items[0].qty).toBe(9);

      useBulkPrintStore.getState().removeItem('inv-purch-1');
      expect(useBulkPrintStore.getState().items).toHaveLength(0);
    });

    it('supports updateQty and removeItem by lineId fallback and strips lineId during persist migration', async () => {
      useBulkPrintStore.setState({
        items: [
          {
            ...mockPrintItem({ id: 'inv-legacy' }),
            qty: 2,
            lineId: 'inv-legacy:1734000000000:9',
          } as unknown as ReturnType<typeof useBulkPrintStore.getState>['items'][number],
        ],
      });

      useBulkPrintStore.getState().updateQty('inv-legacy:1734000000000:9', 6);
      expect(useBulkPrintStore.getState().items[0].qty).toBe(6);

      useBulkPrintStore.getState().removeItem('inv-legacy:1734000000000:9');
      expect(useBulkPrintStore.getState().items).toHaveLength(0);

      localStorage.setItem(
        'bulk-print-draft-storage',
        JSON.stringify({
          state: {
            items: [
              {
                ...mockPrintItem({ id: 'inv-migrated' }),
                qty: 4,
                lineId: 'inv-migrated:old:1',
                harga_final: 3000,
                subtotal: 12000,
              },
            ],
          },
          version: 0,
        }),
      );

      await useBulkPrintStore.persist.rehydrate();
      const migrated = useBulkPrintStore.getState().items[0] as unknown as Record<string, unknown>;
      expect(migrated.id).toBe('inv-migrated');
      expect(migrated.qty).toBe(4);
      expect(migrated.lineId).toBeUndefined();
      expect(migrated.harga_final).toBeUndefined();
      expect(migrated.subtotal).toBeUndefined();
    });
  });
});
