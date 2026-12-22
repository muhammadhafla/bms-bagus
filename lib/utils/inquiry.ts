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

export const INQUIRY_OVERDUE_WARNING_DAYS = 3;
export const INQUIRY_OVERDUE_CRITICAL_DAYS = 7;

export type InquiryAgingSeverity = 'normal' | 'warning' | 'critical';

export interface InquiryAgingMeta {
  days: number;
  severity: InquiryAgingSeverity;
  label: string;
}

export interface InquiryItemProgress {
  total: number;
  pending: number;
  quoted: number;
  converted: number;
  skipped: number;
  unavailable: number;
}

function parseDateToUtcDayMs(input: string | null | undefined): number | null {
  if (!input) return null;
  const datePart = input.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return null;
  const parsed = new Date(`${datePart}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

function getTodayWibDateString(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Menghitung umur (hari) inquiry berstatus `sent` sejak `sent_at` (fallback `tanggal`)
 * relatif terhadap tanggal WIB hari ini. Mengembalikan `null` untuk status selain `sent`.
 */
export function getInquiryAgingDays(
  inquiry: Pick<SupplierInquiry, 'status' | 'sent_at' | 'tanggal'>,
  now: Date = new Date(),
): number | null {
  if (inquiry.status !== 'sent') return null;
  const startMs = parseDateToUtcDayMs(inquiry.sent_at || inquiry.tanggal);
  const todayMs = parseDateToUtcDayMs(getTodayWibDateString(now));
  if (startMs === null || todayMs === null) return null;
  return Math.max(0, Math.floor((todayMs - startMs) / (1000 * 60 * 60 * 24)));
}

/**
 * Menghasilkan metadata badge SLA aging untuk inquiry berstatus `sent`.
 * - <= 3 hari: `normal` (tidak perlu badge peringatan)
 * - 4..7 hari: `warning` (amber)
 * - > 7 hari: `critical` (rose)
 */
export function getInquiryAgingMeta(
  inquiry: Pick<SupplierInquiry, 'status' | 'sent_at' | 'tanggal'>,
  now: Date = new Date(),
): InquiryAgingMeta | null {
  const days = getInquiryAgingDays(inquiry, now);
  if (days === null || days <= INQUIRY_OVERDUE_WARNING_DAYS) return null;
  if (days > INQUIRY_OVERDUE_CRITICAL_DAYS) {
    return {
      days,
      severity: 'critical',
      label: `Terlambat ${days} hr`,
    };
  }
  return {
    days,
    severity: 'warning',
    label: `Menunggu ${days} hr`,
  };
}

/**
 * Menghitung tanggal cutoff (YYYY-MM-DD WIB) & ISO timestamp untuk filter inquiry `sent` overdue.
 */
export function buildOverdueCutoff(
  days: number = INQUIRY_OVERDUE_WARNING_DAYS,
  now: Date = new Date(),
): { cutoffDate: string; cutoffIso: string } {
  const todayMs = parseDateToUtcDayMs(getTodayWibDateString(now)) ?? Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  // Strict > days: jika hari ini T dan days = 3, item dengan tanggal <= T - 4 sudah berumur >= 4 hari.
  const cutoffDateMs = todayMs - (days + 1) * 24 * 60 * 60 * 1000;
  const cutoffDate = new Date(cutoffDateMs).toISOString().slice(0, 10);
  // Untuk sent_at (timestamptz), akhir hari WIB (23:59:59.999+07:00) pada cutoffDate.
  const cutoffIso = `${cutoffDate}T23:59:59.999+07:00`;
  return { cutoffDate, cutoffIso };
}

/**
 * Ringkasan status item pada satu inquiry dari array `items` hasil query list.
 */
export function getInquiryItemProgress(
  items: Pick<SupplierInquiryItem, 'item_status'>[] | undefined,
): InquiryItemProgress {
  const progress: InquiryItemProgress = {
    total: 0,
    pending: 0,
    quoted: 0,
    converted: 0,
    skipped: 0,
    unavailable: 0,
  };
  if (!items || items.length === 0) return progress;
  for (const item of items) {
    progress.total += 1;
    if (item.item_status in progress) {
      progress[item.item_status] += 1;
    }
  }
  return progress;
}

export interface DraftGroupSummary {
  estimatedTotalByKey: Record<string, number>;
  grandEstimatedTotal: number;
  itemsWithoutRefCount: number;
  unassignedRowCount: number;
  comparedRowCount: number;
}

/**
 * Menghitung ringkasan estimasi nilai & statistik pengelompokan untuk panel Preview Draft.
 * `grandEstimatedTotal` dihitung per baris unik agar item yang dibandingkan ke >1 supplier tidak dihitung ganda.
 */
export function computeDraftGroupSummary(
  rows: InquiryDraftRow[],
  groups: InquiryGroupedDraft[],
): DraftGroupSummary {
  const estimatedTotalByKey: Record<string, number> = {};
  let grandEstimatedTotal = 0;
  let itemsWithoutRefCount = 0;
  let unassignedRowCount = 0;
  let comparedRowCount = 0;

  for (const row of rows) {
    if (!row.nama_barang.trim()) continue;
    const uniqueSuppliers = Array.from(new Set(row.supplierIds.filter(Boolean)));
    if (uniqueSuppliers.length === 0) unassignedRowCount += 1;
    if (uniqueSuppliers.length > 1) comparedRowCount += 1;

    const qty = Number(row.qty_minta) > 0 ? Number(row.qty_minta) : 1;
    if (row.harga_referensi !== null && row.harga_referensi !== undefined && Number.isFinite(Number(row.harga_referensi))) {
      grandEstimatedTotal += qty * Number(row.harga_referensi);
    } else {
      itemsWithoutRefCount += 1;
    }
  }

  for (const group of groups) {
    const key = group.supplierId ?? '__UMUM__';
    let total = 0;
    for (const item of group.items) {
      if (
        item.harga_referensi !== null &&
        item.harga_referensi !== undefined &&
        Number.isFinite(Number(item.harga_referensi))
      ) {
        const qty = Number(item.qty_minta) > 0 ? Number(item.qty_minta) : 1;
        total += qty * Number(item.harga_referensi);
      }
    }
    estimatedTotalByKey[key] = total;
  }

  return {
    estimatedTotalByKey,
    grandEstimatedTotal,
    itemsWithoutRefCount,
    unassignedRowCount,
    comparedRowCount,
  };
}

/**
 * Mengecek apakah harga referensi pada baris draft berasal dari transaksi lama (> staleDays, default 90 hari).
 */
export function isDraftRowRefStale(row: InquiryDraftRow, staleDays = 90): boolean {
  if (row.harga_referensi === null || row.harga_referensi === undefined) return false;
  if (!row.history || row.history.length === 0) return false;
  const matching = row.history.find(
    (h) => Number(h.last_harga_final) === Number(row.harga_referensi),
  );
  if (!matching) {
    const rec = row.history.find((h) => h.is_recommended) || row.history[0];
    return isPriceStale(rec?.last_tanggal, staleDays);
  }
  return isPriceStale(matching.last_tanggal, staleDays);
}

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
 * Membuat nama file PDF inquiry yang konsisten antara server dan client,
 * menyertakan nama supplier agar file tidak tertukar saat dikirim manual.
 */
export function buildInquiryPdfFilename(
  nomorInquiry: string,
  supplierNama?: string | null,
  mode: 'supplier' | 'internal' = 'supplier',
): string {
  const safeNo = nomorInquiry.replace(/[/\\:*?"<>|]/g, '-').trim();
  const safeSupplier = supplierNama
    ? supplierNama
        .replace(/[/\\:*?"<>|]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .slice(0, 40)
    : '';
  const supplierPart = safeSupplier ? `_${safeSupplier}` : '';
  const suffix = mode === 'internal' ? '_Internal' : '';
  return `Inquiry_${safeNo}${supplierPart}${suffix}.pdf`;
}

/**
 * Membuat teks pengantar WhatsApp singkat (3-5 baris) untuk mendampingi lampiran PDF inquiry.
 * Sengaja ringkas agar mudah dipersonalisasi dan tidak mengulang isi tabel PDF.
 */
export function buildInquiryPdfIntroMessage(
  inquiry: Pick<SupplierInquiry, 'nomor_inquiry' | 'tanggal' | 'catatan' | 'supplier' | 'gudang'>,
  items: Pick<SupplierInquiryItem, 'item_status'>[],
): string {
  const activeCount = items.filter((item) => item.item_status !== 'skipped').length;
  const supplierLabel = inquiry.supplier?.nama ? `Halo *${inquiry.supplier.nama}*` : 'Halo';
  const tanggalLabel = formatDateWIB(inquiry.tanggal, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const lines: string[] = [
    `${supplierLabel},`,
    `Terlampir kami kirimkan PDF permintaan harga (*${inquiry.nomor_inquiry}*, ${tanggalLabel}) untuk ${activeCount} item.`,
  ];

  if (inquiry.gudang?.nama) {
    lines.push(`Tujuan kirim: ${inquiry.gudang.nama}`);
  }
  if (inquiry.catatan) {
    lines.push(`Catatan: ${inquiry.catatan}`);
  }

  lines.push('', 'Mohon info ketersediaan stok & harga penawarannya ya. Terima kasih.');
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
