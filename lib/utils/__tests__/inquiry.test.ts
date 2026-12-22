import { describe, expect, it } from 'vitest';
import {
  buildComparisonMatrix,
  buildInquiryCsvPayload,
  buildInquiryPdfFilename,
  buildInquiryPdfIntroMessage,
  buildInquiryWhatsAppMessage,
  buildInquiryWhatsAppUrl,
  buildOverdueCutoff,
  computeDraftGroupSummary,
  getAutoSelectedConversionIds,
  getInquiryAgingDays,
  getInquiryAgingMeta,
  getInquiryItemProgress,
  groupDraftRowsBySupplier,
  isDraftRowRefStale,
  isPriceStale,
  pickRecommendedSupplier,
} from '../inquiry';
import type { InquiryDraftRow, ItemSupplierHistory, SupplierInquiry } from '@/types/inquiry';

const daysAgoIso = (days: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

describe('inquiry helpers', () => {
  it('marks prices older than staleDays as stale', () => {
    expect(isPriceStale(daysAgoIso(30), 90)).toBe(false);
    expect(isPriceStale(daysAgoIso(120), 90)).toBe(true);
    expect(isPriceStale(null, 90)).toBe(true);
  });

  it('picks lowest net price within 180d window, ignoring cheaper older price', () => {
    const history: ItemSupplierHistory[] = [
      {
        inventory_id: 'inv-1',
        supplier_id: 'sup-a',
        supplier_nama: 'PT A',
        supplier_kontak: '0811',
        last_harga_final: 12000,
        last_harga_beli: 12000,
        last_tanggal: daysAgoIso(5),
        last_qty: 10,
        purchase_count: 5,
        has_global_discount: false,
        is_within_window: true,
        is_recommended: false,
      },
      {
        inventory_id: 'inv-1',
        supplier_id: 'sup-b',
        supplier_nama: 'PT B',
        supplier_kontak: '0822',
        last_harga_final: 11500,
        last_harga_beli: 11500,
        last_tanggal: daysAgoIso(40),
        last_qty: 10,
        purchase_count: 2,
        has_global_discount: false,
        is_within_window: true,
        is_recommended: true,
      },
      {
        inventory_id: 'inv-1',
        supplier_id: 'sup-c',
        supplier_nama: 'PT C',
        supplier_kontak: '0833',
        last_harga_final: 9000,
        last_harga_beli: 9000,
        last_tanggal: daysAgoIso(240),
        last_qty: 10,
        purchase_count: 1,
        has_global_discount: false,
        is_within_window: false,
        is_recommended: false,
      },
    ];

    expect(pickRecommendedSupplier(history, 180)?.supplier_id).toBe('sup-b');
  });

  it('falls back to most recent purchase when all history is outside window', () => {
    const history: ItemSupplierHistory[] = [
      {
        inventory_id: 'inv-1',
        supplier_id: 'sup-old-cheap',
        supplier_nama: 'PT Lama',
        supplier_kontak: null,
        last_harga_final: 8000,
        last_harga_beli: 8000,
        last_tanggal: daysAgoIso(365),
        last_qty: 10,
        purchase_count: 1,
        has_global_discount: false,
        is_within_window: false,
        is_recommended: false,
      },
      {
        inventory_id: 'inv-1',
        supplier_id: 'sup-newer',
        supplier_nama: 'PT Lebih Baru',
        supplier_kontak: null,
        last_harga_final: 10000,
        last_harga_beli: 10000,
        last_tanggal: daysAgoIso(200),
        last_qty: 10,
        purchase_count: 1,
        has_global_discount: false,
        is_within_window: false,
        is_recommended: false,
      },
    ];

    expect(pickRecommendedSupplier(history, 180)?.supplier_id).toBe('sup-newer');
  });

  it('groups draft rows per supplier, duplicates multi-supplier rows, and isolates Daftar Umum', () => {
    const rows: InquiryDraftRow[] = [
      {
        rowKey: '1',
        inventory_id: 'inv-1',
        kode_barcode: '111',
        nama_barang: 'Minyak 2L',
        unit: 'pcs',
        qty_minta: 10,
        harga_referensi: 30000,
        catatan_item: '',
        supplierIds: ['sup-a', 'sup-b'],
        history: [],
      },
      {
        rowKey: '2',
        inventory_id: null,
        kode_barcode: null,
        nama_barang: 'Snack Baru',
        unit: 'dus',
        qty_minta: 3,
        harga_referensi: null,
        catatan_item: 'Rasa pedas',
        supplierIds: [],
        history: [],
      },
    ];

    const groups = groupDraftRowsBySupplier(rows);
    expect(groups).toHaveLength(3);
    expect(groups.find((g) => g.supplierId === 'sup-a')?.items).toHaveLength(1);
    expect(groups.find((g) => g.supplierId === 'sup-b')?.items).toHaveLength(1);
    expect(groups[2].supplierId).toBeNull();
    expect(groups[2].items[0].nama_barang).toBe('Snack Baru');
  });

  it('builds WA message without leaking internal harga_referensi and normalizes Indonesian phone', () => {
    const msg = buildInquiryWhatsAppMessage(
      {
        nomor_inquiry: 'INQ/202612/0001',
        tanggal: '2026-12-22',
        catatan: 'Kirim pagi',
        supplier: { id: 's1', nama: 'PT Maju', kontak: '0812-3456-7890' },
        gudang: { id: 'g1', nama: 'Cabang Pusat', kode_gudang: 'PST' },
      },
      [
        {
          nama_barang: 'Gula Pasir 1kg',
          qty_minta: 20,
          unit: 'kg',
          catatan_item: 'Karung',
          item_status: 'pending',
        },
        {
          nama_barang: 'Skipped Item',
          qty_minta: 5,
          unit: 'pcs',
          catatan_item: null,
          item_status: 'skipped',
        },
      ],
    );

    expect(msg).toContain('INQ/202612/0001');
    expect(msg).toContain('Gula Pasir 1kg');
    expect(msg).not.toContain('Skipped Item');

    const url = buildInquiryWhatsAppUrl('0812-3456-7890', msg);
    expect(url.startsWith('https://wa.me/6281234567890?text=')).toBe(true);
  });

  it('builds consistent supplier-named PDF filenames and sanitizes illegal characters', () => {
    expect(buildInquiryPdfFilename('INQ/202612/0001', 'PT Maju Jaya', 'supplier')).toBe(
      'Inquiry_INQ-202612-0001_PT-Maju-Jaya.pdf',
    );
    expect(buildInquiryPdfFilename('INQ/202612/0001', 'CV A:B/C', 'internal')).toBe(
      'Inquiry_INQ-202612-0001_CV-ABC_Internal.pdf',
    );
    expect(buildInquiryPdfFilename('INQ/202612/0002', null, 'supplier')).toBe(
      'Inquiry_INQ-202612-0002.pdf',
    );
  });

  it('builds concise PDF intro message without full item list or internal price', () => {
    const intro = buildInquiryPdfIntroMessage(
      {
        nomor_inquiry: 'INQ/202612/0001',
        tanggal: '2026-12-22',
        catatan: 'Kirim sebelum Jumat',
        supplier: { id: 's1', nama: 'PT Maju', kontak: '0812-3456-7890' },
        gudang: { id: 'g1', nama: 'Cabang Pusat', kode_gudang: 'PST' },
      },
      [
        { item_status: 'pending' },
        { item_status: 'quoted' },
        { item_status: 'skipped' },
      ],
    );

    expect(intro).toContain('Halo *PT Maju*');
    expect(intro).toContain('INQ/202612/0001');
    expect(intro).toContain('2 item');
    expect(intro).toContain('Tujuan kirim: Cabang Pusat');
    expect(intro).toContain('Catatan: Kirim sebelum Jumat');
    expect(intro).not.toContain('Rp ');
  });

  it('builds comparison matrix highlighting lowest price and auto-selects cheapest items', () => {
    const baseItem = {
      inventory_id: 'inv-1',
      kode_barcode: '111',
      nama_barang: 'Kopi Sachet',
      unit: 'dus',
      qty_minta: 5,
      harga_referensi: 50000,
      qty_tersedia: 5,
      catatan_item: null,
      item_status: 'quoted' as const,
      converted_pembelian_id: null,
      created_at: '2026-12-22T00:00:00Z',
      updated_at: '2026-12-22T00:00:00Z',
    };

    const inquiries: SupplierInquiry[] = [
      {
        id: 'inq-a',
        nomor_inquiry: 'INQ/202612/0001',
        inquiry_group_id: 'grp-1',
        supplier_id: 'sup-a',
        gudang_id: 'g1',
        tanggal: '2026-12-22',
        status: 'quoted',
        catatan: null,
        sent_at: null,
        quoted_at: null,
        converted_at: null,
        created_by: null,
        updated_by: null,
        created_at: '2026-12-22T00:00:00Z',
        updated_at: '2026-12-22T00:00:00Z',
        supplier: { id: 'sup-a', nama: 'PT A', kontak: null },
        items: [{ ...baseItem, id: 'it-a1', inquiry_id: 'inq-a', harga_penawaran: 49000 }],
      },
      {
        id: 'inq-b',
        nomor_inquiry: 'INQ/202612/0002',
        inquiry_group_id: 'grp-1',
        supplier_id: 'sup-b',
        gudang_id: 'g1',
        tanggal: '2026-12-22',
        status: 'quoted',
        catatan: null,
        sent_at: null,
        quoted_at: null,
        converted_at: null,
        created_by: null,
        updated_by: null,
        created_at: '2026-12-22T00:00:00Z',
        updated_at: '2026-12-22T00:00:00Z',
        supplier: { id: 'sup-b', nama: 'PT B', kontak: null },
        items: [{ ...baseItem, id: 'it-b1', inquiry_id: 'inq-b', harga_penawaran: 46500 }],
      },
    ];

    const matrix = buildComparisonMatrix(inquiries);
    expect(matrix).toHaveLength(1);
    expect(matrix[0].lowestPrice).toBe(46500);
    expect(matrix[0].cellsByInquiryId['inq-a'].isLowestPrice).toBe(false);
    expect(matrix[0].cellsByInquiryId['inq-b'].isLowestPrice).toBe(true);

    expect(getAutoSelectedConversionIds('inq-b', inquiries[1].items!, matrix)).toEqual(['it-b1']);

    const csv = buildInquiryCsvPayload(inquiries[1], inquiries[1].items!);
    expect(csv.filename).toBe('Inquiry_INQ-202612-0002.csv');
    expect(csv.rows[0][6]).toBe(46500);
  });

  it('computes SLA aging days and severity only for sent inquiries', () => {
    const now = new Date('2026-12-22T03:00:00Z'); // 10:00 WIB

    expect(
      getInquiryAgingDays({ status: 'draft', sent_at: null, tanggal: '2026-12-01' }, now),
    ).toBeNull();

    // 3 hari -> normal (no badge)
    expect(
      getInquiryAgingMeta(
        { status: 'sent', sent_at: '2026-12-19T02:00:00Z', tanggal: '2026-12-10' },
        now,
      ),
    ).toBeNull();

    // 5 hari -> warning
    expect(
      getInquiryAgingMeta(
        { status: 'sent', sent_at: '2026-12-17T02:00:00Z', tanggal: '2026-12-10' },
        now,
      ),
    ).toEqual({ days: 5, severity: 'warning', label: 'Menunggu 5 hr' });

    // Fallback ke tanggal saat sent_at null, 9 hari -> critical
    expect(
      getInquiryAgingMeta({ status: 'sent', sent_at: null, tanggal: '2026-12-13' }, now),
    ).toEqual({ days: 9, severity: 'critical', label: 'Terlambat 9 hr' });

    expect(buildOverdueCutoff(3, now)).toEqual({
      cutoffDate: '2026-12-18',
      cutoffIso: '2026-12-18T23:59:59.999+07:00',
    });
  });

  it('summarizes item progress statuses accurately', () => {
    expect(getInquiryItemProgress(undefined)).toEqual({
      total: 0,
      pending: 0,
      quoted: 0,
      converted: 0,
      skipped: 0,
      unavailable: 0,
    });

    expect(
      getInquiryItemProgress([
        { item_status: 'pending' },
        { item_status: 'quoted' },
        { item_status: 'quoted' },
        { item_status: 'converted' },
        { item_status: 'unavailable' },
      ]),
    ).toEqual({
      total: 5,
      pending: 1,
      quoted: 2,
      converted: 1,
      skipped: 0,
      unavailable: 1,
    });
  });

  it('computes draft group summary without double-counting compared items', () => {
    const rows: InquiryDraftRow[] = [
      {
        rowKey: 'r1',
        inventory_id: 'inv-1',
        kode_barcode: '111',
        nama_barang: 'Item A',
        unit: 'pcs',
        qty_minta: 2,
        harga_referensi: 10000,
        catatan_item: '',
        supplierIds: ['sup-1', 'sup-2'], // compared -> 2 groups
        history: [
          {
            inventory_id: 'inv-1',
            supplier_id: 'sup-1',
            supplier_nama: 'PT A',
            supplier_kontak: null,
            last_harga_final: 10000,
            last_harga_beli: 10000,
            last_tanggal: daysAgoIso(120),
            last_qty: 10,
            purchase_count: 1,
            has_global_discount: false,
            is_within_window: true,
            is_recommended: true,
          },
        ],
      },
      {
        rowKey: 'r2',
        inventory_id: 'inv-2',
        kode_barcode: '222',
        nama_barang: 'Item B',
        unit: 'pcs',
        qty_minta: 3,
        harga_referensi: null,
        catatan_item: '',
        supplierIds: [], // unassigned -> Daftar Umum
        history: [],
      },
    ];
    const groups = groupDraftRowsBySupplier(rows);
    const summary = computeDraftGroupSummary(rows, groups);

    expect(summary.grandEstimatedTotal).toBe(20000);
    expect(summary.estimatedTotalByKey['sup-1']).toBe(20000);
    expect(summary.estimatedTotalByKey['sup-2']).toBe(20000);
    expect(summary.estimatedTotalByKey['__UMUM__']).toBe(0);
    expect(summary.itemsWithoutRefCount).toBe(1);
    expect(summary.unassignedRowCount).toBe(1);
    expect(summary.comparedRowCount).toBe(1);

    expect(isDraftRowRefStale(rows[0])).toBe(true);
    expect(isDraftRowRefStale(rows[1])).toBe(false);
  });
});
