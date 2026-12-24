import { describe, expect, it } from 'vitest';
import type { PromoItem } from '@/lib/api/promo';
import type { InventoryItem } from '@/types/inventory';
import {
  getPromoPrintActionLabel,
  getPromoPrintNotices,
  getPromoStatusInfo,
  MAX_PRINT_LINE_ITEMS,
  mergePromoItemsIntoBulkPrint,
  preparePromoItemsForBulkPrint,
} from './promo-label-handoff';

const baseNow = new Date('2026-12-24T05:00:00.000Z');

function makePromoItem(overrides: Partial<PromoItem> = {}): PromoItem {
  return {
    id: 'pi-1',
    promosi_id: 'promo-1',
    inventory_id: 'inv-1',
    diskon_nominal: 2000,
    created_at: null,
    inventory: {
      id: 'inv-1',
      nama_barang: 'Kopi Sachet',
      kode_barcode: '899100000001',
      harga_jual: 15000,
      diskon: 0,
      stok: 10,
      is_discontinued: false,
    },
    ...overrides,
  };
}

describe('promo-label-handoff', () => {
  describe('getPromoStatusInfo', () => {
    it('returns nonaktif when status is nonaktif regardless of dates', () => {
      const info = getPromoStatusInfo(
        {
          status: 'nonaktif',
          tanggal_mulai: '2026-12-01T00:00:00.000Z',
          tanggal_selesai: '2026-12-31T23:59:59.000Z',
        },
        baseNow,
      );
      expect(info).toEqual({ status: 'nonaktif', label: 'Nonaktif', badgeVariant: 'default' });
    });

    it('returns terjadwal when start date is in the future', () => {
      const info = getPromoStatusInfo(
        {
          status: 'aktif',
          tanggal_mulai: '2026-12-25T00:00:00.000Z',
          tanggal_selesai: '2026-12-31T23:59:59.000Z',
        },
        baseNow,
      );
      expect(info).toEqual({ status: 'terjadwal', label: 'Terjadwal', badgeVariant: 'warning' });
    });

    it('returns berakhir when end date is in the past', () => {
      const info = getPromoStatusInfo(
        {
          status: 'aktif',
          tanggal_mulai: '2026-12-01T00:00:00.000Z',
          tanggal_selesai: '2026-12-23T23:59:59.000Z',
        },
        baseNow,
      );
      expect(info).toEqual({ status: 'berakhir', label: 'Berakhir', badgeVariant: 'danger' });
    });

    it('returns aktif when now is within start and end boundaries', () => {
      const info = getPromoStatusInfo(
        {
          status: 'aktif',
          tanggal_mulai: '2026-12-24T05:00:00.000Z',
          tanggal_selesai: '2026-12-24T05:00:00.000Z',
        },
        baseNow,
      );
      expect(info).toEqual({ status: 'aktif', label: 'Aktif', badgeVariant: 'success' });
    });
  });

  describe('getPromoPrintNotices', () => {
    it('returns no notices for active general promo', () => {
      const notices = getPromoPrintNotices(
        {
          status: 'aktif',
          tanggal_mulai: '2026-12-20T00:00:00.000Z',
          tanggal_selesai: '2026-12-30T00:00:00.000Z',
          is_member_only: false,
        },
        baseNow,
      );
      expect(notices).toEqual([]);
    });

    it('stacks terjadwal and member_only notices together', () => {
      const notices = getPromoPrintNotices(
        {
          status: 'aktif',
          tanggal_mulai: '2026-12-26T00:00:00.000Z',
          tanggal_selesai: '2026-12-30T00:00:00.000Z',
          is_member_only: true,
        },
        baseNow,
      );
      expect(notices.map((n) => n.id)).toEqual(['terjadwal', 'member_only']);
      expect(notices.every((n) => n.tone === 'amber')).toBe(true);
    });

    it('returns berakhir and nonaktif notices with normal price messaging', () => {
      const ended = getPromoPrintNotices(
        {
          status: 'aktif',
          tanggal_mulai: '2026-12-01T00:00:00.000Z',
          tanggal_selesai: '2026-12-10T00:00:00.000Z',
          is_member_only: false,
        },
        baseNow,
      );
      const inactive = getPromoPrintNotices(
        {
          status: 'nonaktif',
          tanggal_mulai: '2026-12-20T00:00:00.000Z',
          tanggal_selesai: '2026-12-30T00:00:00.000Z',
          is_member_only: false,
        },
        baseNow,
      );
      expect(ended[0]?.id).toBe('berakhir');
      expect(inactive[0]?.id).toBe('nonaktif');
    });
  });

  describe('getPromoPrintActionLabel', () => {
    it('returns contextual CTA label per status and audience', () => {
      expect(getPromoPrintActionLabel('aktif', false)).toBe('Cetak Label Promo');
      expect(getPromoPrintActionLabel('aktif', true)).toBe('Lanjut ke Cetak Label');
      expect(getPromoPrintActionLabel('terjadwal', false)).toBe('Lanjut ke Cetak Label');
      expect(getPromoPrintActionLabel('berakhir', false)).toBe('Cetak Harga Normal');
      expect(getPromoPrintActionLabel('nonaktif', true)).toBe('Cetak Harga Normal');
    });
  });

  describe('preparePromoItemsForBulkPrint', () => {
    it('filters discontinued, missing inventory, and empty barcodes while keeping diskon 0', () => {
      const result = preparePromoItemsForBulkPrint([
        makePromoItem({
          inventory_id: 'inv-ok',
          diskon_nominal: 0,
          inventory: {
            id: 'inv-ok',
            nama_barang: 'Teh Celup',
            kode_barcode: '8990001',
            harga_jual: 10000,
            diskon: 500,
            stok: 5,
          },
        }),
        makePromoItem({
          inventory_id: 'inv-alt-barcode',
          inventory: {
            id: 'inv-alt-barcode',
            nama_barang: 'Sabun',
            kode_barcode: '   ',
            barcode: '8990002',
            harga_jual: 7000,
            diskon: 0,
            stok: 2,
          },
        }),
        makePromoItem({
          inventory_id: 'inv-dup',
          inventory: {
            id: 'inv-ok',
            nama_barang: 'Teh Celup',
            kode_barcode: '8990001',
            harga_jual: 10000,
          },
        }),
        makePromoItem({
          inventory_id: 'inv-disc',
          inventory: {
            id: 'inv-disc',
            nama_barang: 'Produk Lama',
            kode_barcode: '8990003',
            harga_jual: 12000,
            is_discontinued: true,
          },
        }),
        makePromoItem({
          inventory_id: 'inv-nobc',
          inventory: {
            id: 'inv-nobc',
            nama_barang: 'Tanpa Barcode',
            kode_barcode: '  ',
            barcode: '',
            harga_jual: 9000,
          },
        }),
        makePromoItem({
          inventory_id: 'inv-null',
          inventory: null,
        }),
      ]);

      expect(result.printable).toHaveLength(2);
      expect(result.printable.map((i) => i.id)).toEqual(['inv-ok', 'inv-alt-barcode']);
      expect(result.printable[1]?.kode_barcode).toBe('8990002');
      expect(result.skippedDiscontinued).toBe(1);
      expect(result.skippedNoBarcode).toBe(1);
      expect(result.skippedMissing).toBe(1);
      expect(result.skippedTotal).toBe(3);
      expect(result.exceedsJobLimit).toBe(false);
    });

    it('flags exceedsJobLimit when printable items exceed 500', () => {
      const many = Array.from({ length: MAX_PRINT_LINE_ITEMS + 1 }, (_, i) =>
        makePromoItem({
          id: `pi-${i}`,
          inventory_id: `inv-${i}`,
          inventory: {
            id: `inv-${i}`,
            nama_barang: `Item ${i}`,
            kode_barcode: `899${String(i).padStart(6, '0')}`,
            harga_jual: 5000,
          },
        }),
      );
      const result = preparePromoItemsForBulkPrint(many);
      expect(result.printable).toHaveLength(MAX_PRINT_LINE_ITEMS + 1);
      expect(result.exceedsJobLimit).toBe(true);
    });
  });

  describe('mergePromoItemsIntoBulkPrint', () => {
    const items = [
      { id: 'inv-1', nama_barang: 'A', harga_jual: 1000, diskon: 0, stok: 1 },
      { id: 'inv-2', nama_barang: 'B', harga_jual: 2000, diskon: 0, stok: 1 },
    ] as InventoryItem[];

    it('returns all items on replace mode', () => {
      const res = mergePromoItemsIntoBulkPrint(items, [{ id: 'inv-1' }], 'replace');
      expect(res.toAdd).toHaveLength(2);
      expect(res.skippedExisting).toBe(0);
    });

    it('skips duplicate IDs on merge mode', () => {
      const res = mergePromoItemsIntoBulkPrint(items, [{ id: 'inv-1' }], 'merge');
      expect(res.toAdd.map((i) => i.id)).toEqual(['inv-2']);
      expect(res.skippedExisting).toBe(1);
    });
  });
});
