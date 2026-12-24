import { formatDateTimeWIB } from '@/lib/utils';
import type { Promo, PromoItem } from '@/lib/api/promo';
import type { InventoryItem } from '@/types/inventory';

/**
 * Matches the server-side Zod limit (`items.max(500)`) in `app/api/_handlers/print/create.ts`.
 */
export const MAX_PRINT_LINE_ITEMS = 500;

export type PromoLifecycleStatus = 'aktif' | 'terjadwal' | 'berakhir' | 'nonaktif';

export type PromoStatusBadgeVariant = 'success' | 'warning' | 'danger' | 'default';

export interface PromoStatusInfo {
  status: PromoLifecycleStatus;
  label: string;
  badgeVariant: PromoStatusBadgeVariant;
}

export interface PromoPrintNotice {
  id: 'terjadwal' | 'berakhir' | 'nonaktif' | 'member_only';
  tone: 'amber' | 'neutral';
  title: string;
  message: string;
}

export interface PreparedPromoPrintResult {
  printable: InventoryItem[];
  skippedDiscontinued: number;
  skippedNoBarcode: number;
  skippedMissing: number;
  skippedTotal: number;
  exceedsJobLimit: boolean;
}

export interface MergePromoItemsResult {
  toAdd: InventoryItem[];
  skippedExisting: number;
}

export function getPromoStatusInfo(
  promo: Pick<Promo, 'status' | 'tanggal_mulai' | 'tanggal_selesai'>,
  now: Date = new Date(),
): PromoStatusInfo {
  if (promo.status === 'nonaktif') {
    return { status: 'nonaktif', label: 'Nonaktif', badgeVariant: 'default' };
  }

  const start = new Date(promo.tanggal_mulai);
  const end = new Date(promo.tanggal_selesai);

  if (now < start) {
    return { status: 'terjadwal', label: 'Terjadwal', badgeVariant: 'warning' };
  }
  if (now > end) {
    return { status: 'berakhir', label: 'Berakhir', badgeVariant: 'danger' };
  }
  return { status: 'aktif', label: 'Aktif', badgeVariant: 'success' };
}

export function getPromoPrintNotices(
  promo: Pick<Promo, 'status' | 'tanggal_mulai' | 'tanggal_selesai' | 'is_member_only'>,
  now: Date = new Date(),
): PromoPrintNotice[] {
  const notices: PromoPrintNotice[] = [];
  const { status } = getPromoStatusInfo(promo, now);

  if (status === 'terjadwal') {
    const startFormatted = formatDateTimeWIB(promo.tanggal_mulai, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    notices.push({
      id: 'terjadwal',
      tone: 'amber',
      title: 'Promo belum aktif',
      message: `Promo dijadwalkan mulai ${startFormatted}. Label yang dicetak di /bulk-print saat ini masih memakai harga normal.`,
    });
  } else if (status === 'berakhir') {
    notices.push({
      id: 'berakhir',
      tone: 'neutral',
      title: 'Promo sudah berakhir',
      message:
        'Label akan dicetak dengan harga normal untuk memperbarui harga rak kembali ke harga reguler.',
    });
  } else if (status === 'nonaktif') {
    notices.push({
      id: 'nonaktif',
      tone: 'neutral',
      title: 'Promo sedang nonaktif',
      message:
        'Label akan dicetak dengan harga normal untuk memperbarui harga rak kembali ke harga reguler.',
    });
  }

  if (promo.is_member_only) {
    notices.push({
      id: 'member_only',
      tone: 'amber',
      title: 'Promo khusus member',
      message:
        'Label rak umum tetap memakai harga umum (bukan harga khusus member) karena /api/print mengecualikan promo khusus member.',
    });
  }

  return notices;
}

export function getPromoPrintActionLabel(
  status: PromoLifecycleStatus,
  isMemberOnly: boolean,
): string {
  if (status === 'berakhir' || status === 'nonaktif') {
    return 'Cetak Harga Normal';
  }
  if (status === 'aktif' && !isMemberOnly) {
    return 'Cetak Label Promo';
  }
  return 'Lanjut ke Cetak Label';
}

function normalizePromoInventoryItem(
  inv: Partial<InventoryItem>,
  fallbackId: string,
  barcode: string,
): InventoryItem {
  return {
    ...inv,
    id: inv.id || fallbackId,
    nama_barang: inv.nama_barang ?? '',
    kode_barcode: inv.kode_barcode?.trim() || barcode,
    barcode: inv.barcode?.trim() || barcode,
    harga_jual: typeof inv.harga_jual === 'number' ? inv.harga_jual : Number(inv.harga_jual) || 0,
    harga_beli_terakhir: inv.harga_beli_terakhir ?? inv.harga_beli ?? 0,
    diskon: typeof inv.diskon === 'number' ? inv.diskon : Number(inv.diskon) || 0,
    stok: inv.stok ?? null,
    minimum_stock: inv.minimum_stock ?? null,
    kategori: inv.kategori ?? null,
  };
}

/**
 * Filters promo items into printable InventoryItems for `/bulk-print`.
 * Skips missing inventory records, discontinued items, and items without barcodes.
 * Keeps items even when `diskon_nominal === 0` per design decision.
 */
export function preparePromoItemsForBulkPrint(
  items: readonly PromoItem[],
): PreparedPromoPrintResult {
  const seenIds = new Set<string>();
  const printable: InventoryItem[] = [];
  let skippedDiscontinued = 0;
  let skippedNoBarcode = 0;
  let skippedMissing = 0;

  for (const entry of items) {
    const inv = entry.inventory;
    const itemId = (inv?.id || entry.inventory_id || '').trim();

    if (!inv || !inv.id || !itemId) {
      skippedMissing += 1;
      continue;
    }

    if (seenIds.has(itemId)) {
      continue;
    }
    seenIds.add(itemId);

    if (inv.is_discontinued) {
      skippedDiscontinued += 1;
      continue;
    }

    const barcode = inv.kode_barcode?.trim() || inv.barcode?.trim() || '';
    if (!barcode) {
      skippedNoBarcode += 1;
      continue;
    }

    printable.push(normalizePromoInventoryItem(inv, itemId, barcode));
  }

  const skippedTotal = skippedDiscontinued + skippedNoBarcode + skippedMissing;
  return {
    printable,
    skippedDiscontinued,
    skippedNoBarcode,
    skippedMissing,
    skippedTotal,
    exceedsJobLimit: printable.length > MAX_PRINT_LINE_ITEMS,
  };
}

/**
 * Determines which promo items should be added to `/bulk-print`.
 * In `merge` mode, skips IDs already present in the queue so existing quantities are preserved.
 */
export function mergePromoItemsIntoBulkPrint(
  printable: readonly InventoryItem[],
  existingItems: readonly { id: string }[],
  mode: 'replace' | 'merge',
): MergePromoItemsResult {
  if (mode === 'replace') {
    return {
      toAdd: [...printable],
      skippedExisting: 0,
    };
  }

  const existingIds = new Set(existingItems.map((item) => item.id));
  const toAdd: InventoryItem[] = [];
  let skippedExisting = 0;

  for (const item of printable) {
    if (existingIds.has(item.id)) {
      skippedExisting += 1;
      continue;
    }
    toAdd.push(item);
  }

  return { toAdd, skippedExisting };
}
