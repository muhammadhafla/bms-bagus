import { describe, it, expect, beforeEach } from 'vitest';
import { usePembelianStore } from './store';
import { InventoryItem } from '@/types/inventory';
import { getLocalDateString } from './utils';

const createMockItem = (overrides = {}): InventoryItem => ({
  id: 'inv-1',
  nama_barang: 'Test Item',
  kode_barcode: 'TEST001',
  stok: 100,
  harga_beli: 50000,
  harga_jual: 75000,
  diskon: 0,
  minimum_stock: 10,
  unit: 'pcs',
  kategori: { id: 'cat-1', nama: 'Test' },
  ...overrides,
});

const getStore = () => usePembelianStore.getState();

describe('usePembelianStore', () => {
  beforeEach(() => {
    getStore().reset();
  });

  describe('addItem', () => {
    it('should add new item to empty cart', () => {
      const item = createMockItem();
      getStore().addItem(item);
      const store = getStore();

      expect(store.items).toHaveLength(1);
      expect(store.items[0].qty).toBe(1);
    });

    it('should increment qty for existing item with same price', () => {
      const item = createMockItem({ id: 'inv-1', harga_beli: 50000, diskon: 0 });
      getStore().addItem(item);
      getStore().addItem(item);
      const store = getStore();

      expect(store.items).toHaveLength(1);
      expect(store.items[0].qty).toBe(2);
    });

    it('should add as new item for different price', () => {
      const item1 = createMockItem({ id: 'inv-1', harga_beli: 50000, diskon: 0 });
      const item2 = createMockItem({ id: 'inv-1', harga_beli: 40000, diskon: 0 });
      getStore().addItem(item1);
      getStore().addItem(item2);
      const store = getStore();

      expect(store.items).toHaveLength(2);
    });

    it('should add as new item for different diskon', () => {
      const item1 = createMockItem({ id: 'inv-1', harga_beli: 50000, diskon: 0 });
      const item2 = createMockItem({ id: 'inv-1', harga_beli: 50000, diskon: 5000 });
      getStore().addItem(item1);
      getStore().addItem(item2);
      const store = getStore();

      expect(store.items).toHaveLength(2);
    });
  });

  describe('updateQty', () => {
    it('should update qty for existing item', () => {
      const item = createMockItem();
      getStore().addItem(item);

      getStore().updateQty(item.id, 5);
      const store = getStore();

      expect(store.items[0].qty).toBe(5);
      expect(store.items[0].subtotal).toBe(5 * 50000);
    });

    it('should remove item when qty is 0', () => {
      const item = createMockItem();
      getStore().addItem(item);

      getStore().updateQty(item.id, 0);
      const store = getStore();

      expect(store.items).toHaveLength(0);
    });

    it('should remove item when qty is negative', () => {
      const item = createMockItem();
      getStore().addItem(item);

      getStore().updateQty(item.id, -1);
      const store = getStore();

      expect(store.items).toHaveLength(0);
    });
  });

  describe('updateHargaBeli', () => {
    it('should update harga_beli and recalculate harga_final', () => {
      const item = createMockItem({ diskon: 10000 });
      getStore().addItem(item);

      getStore().updateHargaBeli(item.id, 60000);
      const store = getStore();

      expect(store.items[0].harga_beli).toBe(60000);
      expect(store.items[0].harga_final).toBe(50000);
    });

    it('should update subtotal after price change', () => {
      const item = createMockItem();
      getStore().addItem(item);

      getStore().updateHargaBeli(item.id, 40000);
      const store = getStore();

      expect(store.items[0].subtotal).toBe(40000);
    });
  });

  describe('removeItem', () => {
    it('should remove item by id', () => {
      const item = createMockItem();
      getStore().addItem(item);

      getStore().removeItem(item.id);
      const store = getStore();

      expect(store.items).toHaveLength(0);
    });

    it('should not affect other items', () => {
      getStore().addItem(createMockItem({ id: '1' }));
      getStore().addItem(createMockItem({ id: '2' }));

      getStore().removeItem('1');
      const store = getStore();

      expect(store.items).toHaveLength(1);
    });

    it('updates or removes only the targeted lineId when multiple price variants share the same item id', () => {
      getStore().addItem(createMockItem({ id: 'dup', harga_beli: 10000, diskon: 0 }));
      getStore().addItem(createMockItem({ id: 'dup', harga_beli: 12000, diskon: 0 }));
      expect(getStore().items).toHaveLength(2);

      const [firstRow, secondRow] = getStore().items;
      expect(firstRow.lineId).toBeTruthy();
      expect(secondRow.lineId).toBeTruthy();
      expect(firstRow.lineId).not.toBe(secondRow.lineId);

      getStore().updateQty(firstRow.lineId!, 4);
      getStore().updateHargaBeli(secondRow.lineId!, 15000);
      expect(getStore().items[0].qty).toBe(4);
      expect(getStore().items[0].harga_beli).toBe(10000);
      expect(getStore().items[1].qty).toBe(1);
      expect(getStore().items[1].harga_beli).toBe(15000);
      expect(getStore().items[1].lineId).toBe(secondRow.lineId);

      getStore().removeItem(firstRow.lineId!);
      expect(getStore().items).toHaveLength(1);
      expect(getStore().items[0].lineId).toBe(secondRow.lineId);
    });

    it('still removes all matching rows when called with raw item.id for backwards compatibility', () => {
      getStore().addItem(createMockItem({ id: 'dup', harga_beli: 10000, diskon: 0 }));
      getStore().addItem(createMockItem({ id: 'dup', harga_beli: 12000, diskon: 0 }));
      expect(getStore().items).toHaveLength(2);

      getStore().removeItem('dup');
      expect(getStore().items).toHaveLength(0);
    });
  });

  describe('setSupplier', () => {
    it('should set supplier id', () => {
      getStore().setSupplier('sup-123');
      const store = getStore();

      expect(store.supplierId).toBe('sup-123');
    });

    it('should allow null supplier', () => {
      getStore().setSupplier('sup-123');
      getStore().setSupplier(null);
      const store = getStore();

      expect(store.supplierId).toBeNull();
    });
  });

  describe('setTanggal', () => {
    it('should set tanggal', () => {
      getStore().setTanggal('2024-12-31');
      const store = getStore();

      expect(store.tanggal).toBe('2024-12-31');
    });
  });

  describe('setTotalSupplier', () => {
    it('should set totalSupplier', () => {
      getStore().setTotalSupplier(500000);
      const store = getStore();

      expect(store.totalSupplier).toBe(500000);
    });
  });

  describe('reset', () => {
    it('should clear all items', () => {
      getStore().addItem(createMockItem());
      getStore().addItem(createMockItem({ id: '2' }));

      getStore().reset();
      const store = getStore();

      expect(store.items).toHaveLength(0);
    });

    it('should reset supplier and tanggal', () => {
      const today = getLocalDateString();
      getStore().setSupplier('sup-123');
      getStore().setTanggal('2020-01-15');
      getStore().setTotalSupplier(100000);

      getStore().reset();
      const store = getStore();

      expect(store.supplierId).toBeNull();
      expect(store.gudangId).toBeNull();
      expect(store.tanggal).toBe(today);
      expect(store.totalSupplier).toBe(0);
    });

    it('should persist and reset gudangId and load gudang_id on loadPembelian', () => {
      getStore().setGudangId('g-cabang');
      expect(getStore().gudangId).toBe('g-cabang');

      getStore().loadPembelian({
        id: 'pemb-1',
        supplier_id: null,
        gudang_id: 'g-pusat',
        tanggal: '2026-12-10',
        nomor_nota: 'INV-1',
        total_supplier: 0,
        items: [],
      });
      expect(getStore().gudangId).toBe('g-pusat');

      getStore().reset();
      expect(getStore().gudangId).toBeNull();
    });
  });

  describe('getTotalSistem', () => {
    it('should calculate total of all items', () => {
      getStore().addItem(createMockItem({ id: '1', harga_beli: 10000, diskon: 0 }));
      getStore().addItem(createMockItem({ id: '2', harga_beli: 20000, diskon: 0 }));

      const total = getStore().getTotalSistem();

      expect(total).toBe(30000);
    });

    it('should return 0 for empty cart', () => {
      const total = getStore().getTotalSistem();

      expect(total).toBe(0);
    });
  });

  describe('getSelisih', () => {
    it('should calculate difference between supplier total and system total', () => {
      getStore().addItem(createMockItem({ harga_beli: 50000, diskon: 0 }));
      getStore().setTotalSupplier(100000);

      const selisih = getStore().getSelisih();

      expect(selisih).toBe(50000);
    });

    it('should return negative when system total is higher', () => {
      getStore().addItem(createMockItem({ harga_beli: 70000, diskon: 0 }));
      getStore().setTotalSupplier(50000);

      const selisih = getStore().getSelisih();

      expect(selisih).toBe(-20000);
    });

    it('should return 0 when totalSupplier is 0 (not entered)', () => {
      getStore().addItem(createMockItem({ harga_beli: 70000, diskon: 0 }));
      getStore().setTotalSupplier(0);

      expect(getStore().getSelisih()).toBe(0);
    });
  });

  describe('item & global discount + bulk actions', () => {
    it('updates item discount in rp and percent modes and recalculates on harga_beli change', () => {
      getStore().addItem(createMockItem({ id: 'inv-1', harga_beli: 10000, diskon: 0 }), 3);
      const lineId = getStore().items[0].lineId!;

      // Mode Rp per-unit
      getStore().updateDiskon(lineId, 500, 'rp');
      expect(getStore().items[0].diskon).toBe(500);
      expect(getStore().items[0].diskon_persen).toBe(0);
      expect(getStore().items[0].harga_final).toBe(9500);
      expect(getStore().items[0].subtotal).toBe(28500);

      // Mode %
      getStore().updateDiskon(lineId, 10, 'persen');
      expect(getStore().items[0].diskon).toBe(1000);
      expect(getStore().items[0].diskon_persen).toBe(10);
      expect(getStore().items[0].harga_final).toBe(9000);
      expect(getStore().items[0].subtotal).toBe(27000);

      // Update harga_beli while in % mode preserves % and recalculates nominal
      getStore().updateHargaBeli(lineId, 20000);
      expect(getStore().items[0].diskon).toBe(2000);
      expect(getStore().items[0].harga_final).toBe(18000);
      expect(getStore().items[0].subtotal).toBe(54000);
    });

    it('bulkUpdateDiskon skips items with harga_beli < diskon in rp mode and applies to valid items', () => {
      getStore().addItem(createMockItem({ id: 'cheap', nama_barang: 'Murah', harga_beli: 400, diskon: 0 }), 2);
      getStore().addItem(createMockItem({ id: 'mid', nama_barang: 'Sedang', harga_beli: 2000, diskon: 0 }), 1);
      getStore().addItem(createMockItem({ id: 'high', nama_barang: 'Mahal', harga_beli: 10000, diskon: 0 }), 2);

      const lineIds = getStore().items.map((it) => it.lineId!);
      const res = getStore().bulkUpdateDiskon(lineIds, 500, 'rp');

      expect(res.appliedCount).toBe(2);
      expect(res.skippedIds).toEqual([lineIds[0]]);
      expect(res.skippedNames).toEqual(['Murah']);
      expect(getStore().items[0].diskon).toBe(0);
      expect(getStore().items[1].diskon).toBe(500);
      expect(getStore().items[2].diskon).toBe(500);
      expect(getStore().getTotalDiskonItem()).toBe(1500);
    });

    it('bulkRemoveItems removes only selected lineIds', () => {
      getStore().addItem(createMockItem({ id: '1', harga_beli: 1000, diskon: 0 }));
      getStore().addItem(createMockItem({ id: '2', harga_beli: 2000, diskon: 0 }));
      getStore().addItem(createMockItem({ id: '3', harga_beli: 3000, diskon: 0 }));

      const ids = getStore().items.map((it) => it.lineId!);
      getStore().bulkRemoveItems([ids[0], ids[2]]);

      expect(getStore().items).toHaveLength(1);
      expect(getStore().items[0].id).toBe('2');
    });

    it('calculates global discount (rp & %) without modifying item prices', () => {
      getStore().addItem(createMockItem({ id: '1', harga_beli: 10000, diskon: 0 }), 5);
      expect(getStore().getTotalBruto()).toBe(50000);
      expect(getStore().getSubtotalSebelumDiskon()).toBe(50000);

      getStore().setDiskonGlobal(5000, 'rp');
      expect(getStore().getDiskonGlobalNominal()).toBe(5000);
      expect(getStore().getTotalSistem()).toBe(45000);

      getStore().setDiskonGlobal(10, 'persen');
      expect(getStore().getDiskonGlobalNominal()).toBe(5000);
      expect(getStore().getTotalSistem()).toBe(45000);
      expect(getStore().items[0].harga_final).toBe(10000);
    });

    it('computes getTotalBruto separately from post-item-discount subtotal', () => {
      getStore().addItem(createMockItem({ id: '1', harga_beli: 20000, diskon: 2000 }), 3);
      getStore().addItem(createMockItem({ id: '2', harga_beli: 10000, diskon: 0 }), 2);

      // Bruto = (20000 * 3) + (10000 * 2) = 80000
      expect(getStore().getTotalBruto()).toBe(80000);
      // Diskon item = 2000 * 3 = 6000
      expect(getStore().getTotalDiskonItem()).toBe(6000);
      // Subtotal setelah diskon item = 80000 - 6000 = 74000
      expect(getStore().getSubtotalSebelumDiskon()).toBe(74000);

      getStore().setDiskonGlobal(10, 'persen');
      expect(getStore().getDiskonGlobalNominal()).toBe(7400);
      expect(getStore().getTotalSistem()).toBe(66600);
    });
  });

  describe('loadPembelian', () => {
    it('should load purchase items with barcodes correctly', () => {
      const mockPembelian = {
        id: 'pem-123',
        supplier_id: 'sup-456',
        tanggal: '2026-08-29',
        nomor_nota: 'NOTA-001',
        total_supplier: 150000,
        diskon_nominal: 5000,
        diskon_persen: 10,
        items: [
          {
            id: 'pi-1',
            pembelian_id: 'pem-123',
            inventory_id: 'inv-1',
            nama_barang: 'Barang A',
            barcode: 'BC001',
            qty: 5,
            harga_beli: 10000,
            harga_jual: 15000,
            diskon: 500,
            diskon_persen: 5,
            harga_final: 9500,
          },
          {
            inventory_id: 'inv-2',
            nama_barang: 'Barang B',
            inventory: { kode_barcode: 'BC002', harga_jual: 25000 },
            qty: 2,
            harga_beli: 20000,
            harga_jual: 25000,
            diskon: 0,
            harga_final: 20000,
          },
        ],
      };

      getStore().loadPembelian(mockPembelian);
      const store = getStore();

      expect(store.editId).toBe('pem-123');
      expect(store.supplierId).toBe('sup-456');
      expect(store.tanggal).toBe('2026-08-29');
      expect(store.nomorNota).toBe('NOTA-001');
      expect(store.totalSupplier).toBe(150000);
      expect(store.diskonGlobalMode).toBe('persen');
      expect(store.diskonGlobalValue).toBe(10);
      expect(store.items).toHaveLength(2);
      expect(store.items[0].pembelian_item_id).toBe('pi-1');
      expect(store.items[0].diskon_mode).toBe('persen');
      expect(store.items[0].diskon_persen).toBe(5);
      expect(store.items[0].barcode).toBe('BC001');
      expect(store.items[1].barcode).toBe('BC002');
      expect(store.originalTanggal).toBe('2026-08-29');
    });
  });

  describe('tanggal auto-sync and revision isolation', () => {
    it('updates stale tanggal to today when cart is empty or tanggal is not manual', () => {
      const today = getLocalDateString();

      usePembelianStore.setState({ tanggal: '2020-01-15', tanggalIsManual: false });
      getStore().syncTanggalHariIni();
      expect(getStore().tanggal).toBe(today);

      getStore().addItem(createMockItem());
      usePembelianStore.setState({ tanggal: '2020-01-15', tanggalIsManual: false });
      getStore().syncTanggalHariIni();
      expect(getStore().tanggal).toBe(today);
    });

    it('preserves manual tanggal when cart already has items', () => {
      getStore().addItem(createMockItem());
      getStore().setTanggal('2026-12-23');
      expect(getStore().tanggalIsManual).toBe(true);

      getStore().syncTanggalHariIni();
      expect(getStore().tanggal).toBe('2026-12-23');
    });

    it('syncs stale tanggal to today on first addItem when not manual', () => {
      const today = getLocalDateString();
      usePembelianStore.setState({ items: [], tanggal: '2020-01-15', tanggalIsManual: false });
      getStore().addItem(createMockItem());
      expect(getStore().tanggal).toBe(today);

      getStore().reset();
      getStore().setTanggal('2026-12-23');
      getStore().addItem(createMockItem());
      expect(getStore().tanggal).toBe('2026-12-23');
    });

    it('locks tanggal and originalTanggal in revision mode and skips localStorage writes', () => {
      localStorage.removeItem('pembelian-draft-storage');
      getStore().reset();
      const beforeRevisionStorage = localStorage.getItem('pembelian-draft-storage');

      getStore().loadPembelian({
        id: 'rev-1',
        supplier_id: null,
        gudang_id: 'g-pusat',
        tanggal: '2026-12-10',
        nomor_nota: 'REV-001',
        total_supplier: 0,
        items: [{ inventory_id: 'inv-1', nama_barang: 'Item Rev', qty: 1, harga_beli: 1000, harga_jual: 2000 }],
      });

      getStore().setTanggal('2026-12-25');
      getStore().syncTanggalHariIni();
      getStore().addItem(createMockItem({ id: 'inv-2' }));

      expect(getStore().tanggal).toBe('2026-12-10');
      expect(getStore().originalTanggal).toBe('2026-12-10');
      expect(localStorage.getItem('pembelian-draft-storage')).toBe(beforeRevisionStorage);

      getStore().reset();
      expect(getStore().editId).toBeNull();
      expect(getStore().originalTanggal).toBeNull();
      expect(getStore().tanggal).toBe(getLocalDateString());
      expect(getStore().tanggalIsManual).toBe(false);
    });

    it('migrates legacy v0 storage by stripping leaked editId and refreshing stale tanggal', async () => {
      const today = getLocalDateString();
      localStorage.setItem(
        'pembelian-draft-storage',
        JSON.stringify({
          state: {
            items: [],
            supplierId: 'sup-old',
            gudangId: null,
            tanggal: '2026-12-23',
            nomorNota: 'OLD-1',
            totalSupplier: 0,
            diskonGlobalMode: 'rp',
            diskonGlobalValue: 0,
            editId: 'stale-edit-id',
          },
          version: 0,
        }),
      );

      await usePembelianStore.persist.rehydrate();
      const store = getStore();
      expect(store.editId).toBeNull();
      expect(store.originalTanggal).toBeNull();
      expect(store.tanggalIsManual).toBe(false);
      expect(store.tanggal).toBe(today);
    });
  });
});
