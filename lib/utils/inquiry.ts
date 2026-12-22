import { normalizeWhatsappPhone } from '@/lib/analytics/summaryFormatter';
import { formatDateWIB } from '@/lib/utils';
import type {
  InquiryComparisonRow,
  InquiryDraftRow,
  InquiryGroupedDraft,
  InquiryStatus,
  InquiryItemStatus,
  ItemSupplierHistory,
  SupplierInquiry,
  SupplierInquiryItem,
} from '@/types/inquiry';

export const INQUIRY_STATUS_META: Record<
  InquiryStatus,
  { label: string; variant: 'default' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  draft: { label: 'Draft', variant: 'default' },
  sent: { label: 'Terkirim', variant: 'info' },
  quoted: { label: 'Dibalas', variant: 'warning' },
  partial: { label: 'Sebagian', variant: 'warning' },
  converted: { label: 'Selesai', variant: 'success' },
  cancelled: { label: 'Batal', variant: 'danger' },
};

export const INQUIRY_ITEM_STATUS_META: Record<
  InquiryItemStatus,
  { label: string; variant: 'default' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  pending: { label: 'Menunggu', variant: 'default' },
  quoted: { label: 'Dibalas', variant: 'info' },
  converted: { label: 'Dibeli', variant: 'success' },
  skipped: { label: 'Dilewati', variant: 'warning' },
  unavailable: { label: 'Kosong', variant: 'danger' },
};

/**
 * Menentukan apakah tanggal harga terakhir sudah dianggap lama (> staleDays, default 90 hari).
 */
export function isPriceStale(lastTanggal: string | null | undefined, staleDays = 90): boolean {
  if (!lastTanggal) return true;
  const parsed = new Date(`${lastTanggal.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return true;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = (todayUtc - parsed.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays > staleDays;
}

/**
 * Memilih supplier rekomendasi dengan aturan hybrid:
 * 1. Prioritas supplier dengan transaksi dalam `windowDays` (default 180 hari) -> harga bersih termurah.
 * 2. Tie-break: tanggal terbaru -> frekuensi pembelian terbanyak.
 * 3. Jika seluruh riwayat di luar window -> fallback ke pembelian paling baru.
 */
export function pickRecommendedSupplier(
  history: ItemSupplierHistory[],
  windowDays = 180,
): ItemSupplierHistory | null {
  if (!history || history.length === 0) return null;
  const marked = history.map((entry) => ({
    entry,
    withinWindow: !isPriceStale(entry.last_tanggal, windowDays),
  }));

  marked.sort((a, b) => {
    if (a.withinWindow !== b.withinWindow) return a.withinWindow ? -1 : 1;
    if (a.withinWindow) {
      if (a.entry.last_harga_final !== b.entry.last_harga_final) {
        return a.entry.last_harga_final - b.entry.last_harga_final;
      }
    }
    const dateCmp = b.entry.last_tanggal.localeCompare(a.entry.last_tanggal);
    if (dateCmp !== 0) return dateCmp;
    if (b.entry.purchase_count !== a.entry.purchase_count) {
      return b.entry.purchase_count - a.entry.purchase_count;
    }
    return a.entry.supplier_id.localeCompare(b.entry.supplier_id);
  });

  return marked[0].entry;
}

/**
 * Mengelompokkan baris draft per supplier.
 * - Baris dengan 1 supplier masuk ke 1 grup supplier tersebut.
 * - Baris dengan >1 supplier diduplikasi ke tiap grup supplier (perbandingan harga).
 * - Baris tanpa supplier masuk ke grup `supplierId: null` (Daftar Umum).
 */
export function groupDraftRowsBySupplier(rows: InquiryDraftRow[]): InquiryGroupedDraft[] {
  const map = new Map<string, InquiryGroupedDraft>();

  const pushToGroup = (supplierId: string | null, row: InquiryDraftRow) => {
    const key = supplierId ?? '__UMUM__';
    let group = map.get(key);
    if (!group) {
      group = { supplierId, items: [] };
      map.set(key, group);
    }
    group.items.push({
      inventory_id: row.inventory_id,
      kode_barcode: row.kode_barcode?.trim() || null,
      nama_barang: row.nama_barang.trim(),
      unit: row.unit.trim() || 'pcs',
      qty_minta: Number(row.qty_minta) > 0 ? Number(row.qty_minta) : 1,
      harga_referensi: row.harga_referensi ?? null,
      catatan_item: row.catatan_item.trim() || null,
    });
  };

  for (const row of rows) {
    if (!row.nama_barang.trim()) continue;
    const uniqueSupplierIds = Array.from(new Set(row.supplierIds.filter(Boolean)));
    if (uniqueSupplierIds.length === 0) {
      pushToGroup(null, row);
    } else {
      for (const sid of uniqueSupplierIds) {
        pushToGroup(sid, row);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.supplierId === null) return 1;
    if (b.supplierId === null) return -1;
    return a.supplierId.localeCompare(b.supplierId);
  });
}

/**
 * Membuat teks pesan WhatsApp yang rapi untuk dikirim ke supplier.
 * Tidak pernah menyertakan harga_referensi internal agar harga beli rahasia tidak bocor.
 */
export function buildInquiryWhatsAppMessage(
  inquiry: Pick<SupplierInquiry, 'nomor_inquiry' | 'tanggal' | 'catatan' | 'supplier' | 'gudang'>,
  items: Pick<SupplierInquiryItem, 'nama_barang' | 'qty_minta' | 'unit' | 'catatan_item' | 'item_status'>[],
): string {
  const activeItems = items.filter((item) => item.item_status !== 'skipped');
  const supplierLabel = inquiry.supplier?.nama ? `Halo *${inquiry.supplier.nama}*` : 'Halo';
  const tanggalLabel = formatDateWIB(inquiry.tanggal, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const lines: string[] = [
    `${supplierLabel},`,
    `Mohon info ketersediaan stok dan harga penawaran untuk daftar berikut:`,
    '',
    `No. Inquiry: *${inquiry.nomor_inquiry}*`,
    `Tanggal: ${tanggalLabel}`,
  ];

  if (inquiry.gudang?.nama) {
    lines.push(`Tujuan Kirim: ${inquiry.gudang.nama}`);
  }

  lines.push('', '*Daftar Barang:*');

  activeItems.forEach((item, idx) => {
    const unit = item.unit || 'pcs';
    const noteSuffix = item.catatan_item ? ` _(${item.catatan_item})_` : '';
    lines.push(`${idx + 1}. ${item.nama_barang} — *${item.qty_minta} ${unit}*${noteSuffix}`);
  });

  if (inquiry.catatan) {
    lines.push('', `Catatan: ${inquiry.catatan}`);
  }

  lines.push('', 'Mohon balasan harga satuan dan qty tersedia ya. Terima kasih.');
  return lines.join('\n');
}

/**
 * Membuat URL wa.me menggunakan normalisasi nomor Indonesia eksisting (`normalizeWhatsappPhone`).
 */
export function buildInquiryWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = phone ? normalizeWhatsappPhone(phone) : '';
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

/**
 * Menyiapkan data CSV untuk langsung dipanggil dengan helper eksisting `exportToCSV` di `lib/utils.ts`.
 */
export function buildInquiryCsvPayload(
  inquiry: Pick<SupplierInquiry, 'nomor_inquiry' | 'tanggal' | 'supplier'>,
  items: SupplierInquiryItem[],
): { headers: string[]; rows: (string | number)[][]; filename: string } {
  const headers = [
    'No',
    'Barcode',
    'Nama Barang',
    'Qty Minta',
    'Satuan',
    'Harga Referensi',
    'Harga Penawaran',
    'Qty Tersedia',
    'Status',
    'Catatan',
  ];

  const rows: (string | number)[][] = items.map((item, idx) => [
    idx + 1,
    item.kode_barcode || '',
    item.nama_barang,
    item.qty_minta,
    item.unit || 'pcs',
    item.harga_referensi ?? '',
    item.harga_penawaran ?? '',
    item.qty_tersedia ?? '',
    INQUIRY_ITEM_STATUS_META[item.item_status]?.label || item.item_status,
    item.catatan_item || '',
  ]);

  const safeNo = inquiry.nomor_inquiry.replace(/[/\\:*?"<>|]/g, '-');
  return {
    headers,
    rows,
    filename: `Inquiry_${safeNo}.csv`,
  };
}

/**
 * Membangun matriks perbandingan antar supplier dalam 1 inquiry_group_id.
 */
export function buildComparisonMatrix(inquiries: SupplierInquiry[]): InquiryComparisonRow[] {
  const rowMap = new Map<string, InquiryComparisonRow>();

  for (const inq of inquiries) {
    const items = inq.items || [];
    for (const item of items) {
      const key = item.inventory_id
        ? `inv:${item.inventory_id}`
        : `name:${item.nama_barang.trim().toLowerCase()}`;

      let row = rowMap.get(key);
      if (!row) {
        row = {
          rowKey: key,
          inventory_id: item.inventory_id,
          nama_barang: item.nama_barang,
          kode_barcode: item.kode_barcode,
          unit: item.unit,
          qty_minta: Number(item.qty_minta),
          harga_referensi: item.harga_referensi,
          lowestPrice: null,
          cellsByInquiryId: {},
        };
        rowMap.set(key, row);
      }

      row.cellsByInquiryId[inq.id] = {
        inquiryId: inq.id,
        supplierId: inq.supplier_id,
        supplierName: inq.supplier?.nama || 'Daftar Umum',
        item,
        isLowestPrice: false,
      };
    }
  }

  for (const row of rowMap.values()) {
    let minPrice: number | null = null;
    for (const inq of inquiries) {
      if (!row.cellsByInquiryId[inq.id]) {
        row.cellsByInquiryId[inq.id] = {
          inquiryId: inq.id,
          supplierId: inq.supplier_id,
          supplierName: inq.supplier?.nama || 'Daftar Umum',
          item: null,
          isLowestPrice: false,
        };
        continue;
      }
      const cellItem = row.cellsByInquiryId[inq.id].item;
      if (
        cellItem &&
        cellItem.harga_penawaran !== null &&
        cellItem.item_status !== 'unavailable' &&
        cellItem.item_status !== 'skipped'
      ) {
        const price = Number(cellItem.harga_penawaran);
        if (minPrice === null || price < minPrice) {
          minPrice = price;
        }
      }
    }

    row.lowestPrice = minPrice;
    if (minPrice !== null) {
      for (const cell of Object.values(row.cellsByInquiryId)) {
        const item = cell.item;
        if (
          item &&
          item.harga_penawaran !== null &&
          item.item_status !== 'unavailable' &&
          item.item_status !== 'skipped' &&
          Number(item.harga_penawaran) === minPrice
        ) {
          cell.isLowestPrice = true;
        }
      }
    }
  }

  return Array.from(rowMap.values());
}

/**
 * Mengembalikan ID item terbaik untuk di-preselect otomatis saat konversi:
 * - Di matriks perbandingan: utamakan item dengan harga termurah yang masih aktif (pending/quoted).
 * - Di inquiry tunggal: utamakan item aktif yang tidak unavailable/skipped/converted.
 */
export function getAutoSelectedConversionIds(
  inquiryId: string,
  items: SupplierInquiryItem[],
  matrixRows?: InquiryComparisonRow[],
): string[] {
  const activeItems = items.filter((item) => item.item_status === 'pending' || item.item_status === 'quoted');
  if (activeItems.length === 0) return [];

  if (matrixRows && matrixRows.length > 0) {
    const cheapestIds = matrixRows
      .map((row) => row.cellsByInquiryId[inquiryId])
      .filter(
        (cell) =>
          cell &&
          cell.item &&
          (cell.item.item_status === 'pending' || cell.item.item_status === 'quoted') &&
          cell.isLowestPrice,
      )
      .map((cell) => cell.item!.id);

    if (cheapestIds.length > 0) return cheapestIds;
  }

  const availableQuoted = activeItems.filter(
    (item) => item.qty_tersedia === null || Number(item.qty_tersedia) > 0,
  );
  return (availableQuoted.length > 0 ? availableQuoted : activeItems).map((item) => item.id);
}
