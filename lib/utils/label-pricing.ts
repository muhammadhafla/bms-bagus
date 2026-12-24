import { formatCurrency } from '@/lib/utils';

export const PROMO_QUERY_CHUNK_SIZE = 150;
export const MAX_PRINT_QTY_PER_ITEM = 1000;
export const MAX_TOTAL_LABELS_PER_JOB = 5000;

export const PROMO_FETCH_ERROR_MSG =
  'Gagal memuat data promo aktif. Pencetakan dibatalkan agar harga tidak salah.';

export interface PromoItemRow {
  inventory_id: string;
  diskon_nominal: number | string | null;
}

export interface LabelPriceInput {
  id?: string | null;
  harga_jual?: number | null;
  diskon?: number | null;
}

export interface LabelPayloadInput extends LabelPriceInput {
  nama_barang?: string | null;
  kode_barcode?: string | null;
  barcode?: string | null;
}

export interface LabelPriceResolution {
  basePrice: number;
  appliedDiskon: number;
  finalPrice: number;
  source: 'promo' | 'item' | 'none';
  hasDiscount: boolean;
}

export interface LabelPayloadItem {
  name: string;
  price: string;
  barcode: string;
}

export function dedupeIds(ids: ReadonlyArray<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

export function chunkArray<T>(items: readonly T[], size = PROMO_QUERY_CHUNK_SIZE): T[][] {
  if (size <= 0) throw new Error('Chunk size must be positive');
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Builds an inventory_id -> max active promo discount map.
 * Ignores rows with non-positive discounts so unedited promo entries (default 0)
 * do not accidentally wipe an item's fallback inventory.diskon.
 */
export function buildActivePromosMap(rows: readonly PromoItemRow[] | null | undefined): Record<string, number> {
  const map: Record<string, number> = {};
  if (!rows) return map;

  for (const row of rows) {
    if (!row?.inventory_id) continue;
    const diskon = Number(row.diskon_nominal);
    if (!Number.isFinite(diskon) || diskon <= 0) continue;
    const prev = map[row.inventory_id];
    if (prev === undefined || diskon > prev) {
      map[row.inventory_id] = diskon;
    }
  }

  return map;
}

/**
 * Resolves the printed label price for an item.
 * Precedence: active general promo (> 0) > inventory.diskon (> 0) > 0.
 * Final price is always clamped to >= 0.
 */
export function resolveLabelPrice(
  item: LabelPriceInput,
  activePromosMap?: Record<string, number> | null,
): LabelPriceResolution {
  const basePrice = Math.max(0, Number(item.harga_jual) || 0);
  const promoDiskonRaw = item.id ? activePromosMap?.[item.id] : undefined;
  const promoDiskon = Number(promoDiskonRaw);

  if (Number.isFinite(promoDiskon) && promoDiskon > 0) {
    return {
      basePrice,
      appliedDiskon: promoDiskon,
      finalPrice: Math.max(0, basePrice - promoDiskon),
      source: 'promo',
      hasDiscount: true,
    };
  }

  const itemDiskon = Math.max(0, Number(item.diskon) || 0);
  return {
    basePrice,
    appliedDiskon: itemDiskon,
    finalPrice: Math.max(0, basePrice - itemDiskon),
    source: itemDiskon > 0 ? 'item' : 'none',
    hasDiscount: itemDiskon > 0,
  };
}

export function formatLabelPayloadItem(
  item: LabelPayloadInput,
  activePromosMap?: Record<string, number> | null,
): LabelPayloadItem {
  const { finalPrice } = resolveLabelPrice(item, activePromosMap);
  return {
    name: item.nama_barang ?? '',
    price: formatCurrency(finalPrice),
    barcode: item.kode_barcode || item.barcode || '',
  };
}
