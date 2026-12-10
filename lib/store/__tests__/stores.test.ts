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
  });
});
