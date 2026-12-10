import { supabase } from '@/lib/api/client';
import type { TransferCartItem } from '@/lib/store/useTransferStore';
import type { TransferStok } from '@/types/warehouse';

export const ACTIVE_TRANSFER_EXCLUDED_STATUSES = new Set(['CANCELED', 'REJECTED']);

const TRANSFER_ALLOWED_ROLES = ['admin', 'kepala_gudang', 'kepala_cabang', 'staff_gudang'];

export interface CanTransferParams {
  isAdmin: boolean;
  hasAnyRole: (roles: string[]) => boolean;
  userGudangId?: string | null;
  sourceGudangId?: string | null;
  activeWarehouseCount: number;
}

/**
 * Menentukan apakah pengguna berhak memicu transfer stok dari suatu transaksi pembelian.
 * Role finance-only dikecualikan untuk pemisahan tugas operasional gudang.
 */
export function canUserTransferFromWarehouse({
  isAdmin,
  hasAnyRole,
  userGudangId,
  sourceGudangId,
  activeWarehouseCount,
}: CanTransferParams): boolean {
  if (activeWarehouseCount < 2) return false;
  if (!isAdmin && !hasAnyRole(TRANSFER_ALLOWED_ROLES)) return false;

  if (!isAdmin) {
    if (!userGudangId) return false;
    if (sourceGudangId && sourceGudangId !== userGudangId) return false;
  }

  return true;
}

export interface PurchaseLineLike {
  inventory_id?: string;
  id?: string;
  nama_barang: string;
  barcode?: string;
  kode_barcode?: string;
  unit?: string | null;
  qty: number;
}

export interface AggregatedPurchaseItem {
  inventory_id: string;
  nama_barang: string;
  kode_barcode: string;
  unit: string;
  qty: number;
}

/**
 * Menggabungkan item pembelian dengan inventory_id yang sama (mis. multi-baris beda diskon).
 */
export function aggregatePurchaseItems(items: PurchaseLineLike[]): AggregatedPurchaseItem[] {
  const map = new Map<string, AggregatedPurchaseItem>();

  for (const item of items) {
    const inventoryId = item.inventory_id || item.id || '';
    const qty = Number(item.qty || 0);
    if (!inventoryId || qty <= 0) continue;

    const existing = map.get(inventoryId);
    if (existing) {
      existing.qty += qty;
    } else {
      map.set(inventoryId, {
        inventory_id: inventoryId,
        nama_barang: item.nama_barang,
        kode_barcode: item.kode_barcode || item.barcode || '',
        unit: item.unit || 'pcs',
        qty,
      });
    }
  }

  return Array.from(map.values());
}

export interface RemainingPurchaseItem extends AggregatedPurchaseItem {
  qtySudahDitransfer: number;
  sisaQty: number;
}

export interface RemainingTransferSummary {
  items: RemainingPurchaseItem[];
  totalQtyBeli: number;
  totalQtyTransferred: number;
  totalSisaQty: number;
  isFullyTransferred: boolean;
}

/**
 * Menghitung sisa kuantitas yang belum ditransfer dari nota pembelian
 * berdasarkan transfer terkait yang berstatus aktif (bukan CANCELED/REJECTED).
 */
export function calculateRemainingTransferQty(
  aggregatedItems: AggregatedPurchaseItem[],
  existingTransfers: TransferStok[] = [],
): RemainingTransferSummary {
  const transferredByInv = new Map<string, number>();

  for (const transfer of existingTransfers) {
    if (ACTIVE_TRANSFER_EXCLUDED_STATUSES.has(transfer.status)) continue;
    for (const item of transfer.items || []) {
      const invId = item.inventory_id || item.inventory?.id;
      if (!invId) continue;
      const qtyKirim = Number(item.qty_kirim || 0);
      if (qtyKirim > 0) {
        transferredByInv.set(invId, (transferredByInv.get(invId) || 0) + qtyKirim);
      }
    }
  }

  let totalQtyBeli = 0;
  let totalQtyTransferred = 0;
  let totalSisaQty = 0;

  const items: RemainingPurchaseItem[] = aggregatedItems.map((it) => {
    const qtySudahDitransfer = transferredByInv.get(it.inventory_id) || 0;
    const sisaQty = Math.max(0, it.qty - qtySudahDitransfer);
    totalQtyBeli += it.qty;
    totalQtyTransferred += Math.min(it.qty, qtySudahDitransfer);
    totalSisaQty += sisaQty;

    return {
      ...it,
      qtySudahDitransfer,
      sisaQty,
    };
  });

  const isFullyTransferred = items.length > 0 && totalSisaQty === 0;

  return {
    items,
    totalQtyBeli,
    totalQtyTransferred,
    totalSisaQty,
    isFullyTransferred,
  };
}

/**
 * Format catatan transfer yang aman untuk dokumen logistik (Surat Jalan PDF)
 * tanpa mengekspos nama supplier.
 */
export function formatPurchaseTransferNote(params: {
  nomorNota?: string | null;
  tanggal?: string | null;
}): string {
  const nota = params.nomorNota?.trim();
  if (nota) {
    return `Dari Pembelian Nota ${nota}`;
  }
  const tgl = params.tanggal?.trim();
  return tgl ? `Dari Pembelian ${tgl}` : 'Dari Pembelian Stok';
}

/**
 * Format label sumber pembelian untuk UI banner.
 * Nama supplier hanya disertakan jika includeSupplier bernilai true (admin/finance).
 */
export function formatPurchaseSourceLabel(params: {
  nomorNota?: string | null;
  supplierNama?: string | null;
  tanggal?: string | null;
  includeSupplier?: boolean;
}): string {
  const nota = params.nomorNota?.trim();
  const base = nota ? `Nota ${nota}` : `Pembelian ${params.tanggal || ''}`.trim();
  const supplier = params.includeSupplier ? params.supplierNama?.trim() : '';
  return supplier ? `${base} • ${supplier}` : base;
}

export interface WarehouseStockSnapshot {
  inventory_id: string;
  stok: number;
  rak_lokasi: string | null;
  nama_barang?: string;
  kode_barcode?: string;
  unit?: string | null;
  is_discontinued?: boolean;
}

export interface PurchaseTransferWarnings {
  skippedDiscontinued: string[];
  skippedAlreadyTransferred: string[];
  skippedOutOfStock: string[];
  clampedItems: Array<{ nama_barang: string; requested: number; available: number }>;
}

export interface BuildPurchaseTransferPrefillResult {
  items: TransferCartItem[];
  gudangAsalId: string;
  pembelianId: string;
  pembelianLabel: string;
  catatan: string;
  isFullyTransferred: boolean;
  warnings: PurchaseTransferWarnings;
}

async function defaultFetchStocks(
  gudangId: string,
  inventoryIds: string[],
): Promise<Map<string, WarehouseStockSnapshot>> {
  const result = new Map<string, WarehouseStockSnapshot>();
  if (!gudangId || inventoryIds.length === 0) return result;

  const [stocksRes, invRes] = await Promise.all([
    supabase
      .from('inventory_stocks')
      .select('inventory_id, stok, rak_lokasi')
      .eq('gudang_id', gudangId)
      .in('inventory_id', inventoryIds),
    supabase
      .from('inventory')
      .select('id, nama_barang, kode_barcode, unit, is_discontinued')
      .in('id', inventoryIds),
  ]);

  const invMap = new Map<string, any>();
  for (const row of invRes.data || []) {
    invMap.set(row.id, row);
  }

  const stockMap = new Map<string, any>();
  for (const row of stocksRes.data || []) {
    stockMap.set(row.inventory_id, row);
  }

  for (const id of inventoryIds) {
    const st = stockMap.get(id);
    const inv = invMap.get(id);
    result.set(id, {
      inventory_id: id,
      stok: Number(st?.stok ?? 0),
      rak_lokasi: st?.rak_lokasi ?? null,
      nama_barang: inv?.nama_barang,
      kode_barcode: inv?.kode_barcode,
      unit: inv?.unit,
      is_discontinued: Boolean(inv?.is_discontinued),
    });
  }

  return result;
}

/**
 * Menyusun data prefill Transfer Stok dari transaksi pembelian, lengkap dengan
 * agregasi item, pengurangan transfer aktif sebelumnya, pengecekan stok aktual gudang asal,
 * serta ringkasan penyesuaian/item yang dilewati.
 */
export async function buildPurchaseTransferPrefill(params: {
  pembelian: {
    id: string;
    nomorNota?: string | null;
    supplierNama?: string | null;
    tanggal?: string | null;
    gudangId?: string | null;
    items: PurchaseLineLike[];
  };
  existingTransfers?: TransferStok[];
  fallbackGudangId: string;
  forceFullFallback?: boolean;
  includeSupplierInLabel?: boolean;
  fetchStocks?: (
    gudangId: string,
    inventoryIds: string[],
  ) => Promise<Map<string, WarehouseStockSnapshot>>;
}): Promise<BuildPurchaseTransferPrefillResult> {
  const {
    pembelian,
    existingTransfers = [],
    fallbackGudangId,
    forceFullFallback = false,
    includeSupplierInLabel = false,
    fetchStocks = defaultFetchStocks,
  } = params;

  const gudangAsalId = pembelian.gudangId || fallbackGudangId;
  const aggregated = aggregatePurchaseItems(pembelian.items);
  const summary = calculateRemainingTransferQty(aggregated, existingTransfers);

  const inventoryIds = summary.items.map((it) => it.inventory_id);
  const stockMap = await fetchStocks(gudangAsalId, inventoryIds);

  const warnings: PurchaseTransferWarnings = {
    skippedDiscontinued: [],
    skippedAlreadyTransferred: [],
    skippedOutOfStock: [],
    clampedItems: [],
  };

  const transferItems: TransferCartItem[] = [];

  for (const item of summary.items) {
    const snap = stockMap.get(item.inventory_id);
    const namaBarang = snap?.nama_barang || item.nama_barang;

    if (snap?.is_discontinued) {
      warnings.skippedDiscontinued.push(namaBarang);
      continue;
    }

    const targetQty = forceFullFallback ? item.qty : item.sisaQty;
    if (targetQty <= 0) {
      warnings.skippedAlreadyTransferred.push(namaBarang);
      continue;
    }

    const stokTersedia = Number(snap?.stok ?? 0);
    if (stokTersedia <= 0) {
      warnings.skippedOutOfStock.push(namaBarang);
      continue;
    }

    const qtyKirim = Math.min(targetQty, stokTersedia);
    if (qtyKirim < targetQty) {
      warnings.clampedItems.push({
        nama_barang: namaBarang,
        requested: targetQty,
        available: stokTersedia,
      });
    }

    transferItems.push({
      inventory_id: item.inventory_id,
      nama_barang: namaBarang,
      kode_barcode: snap?.kode_barcode || item.kode_barcode || '',
      unit: snap?.unit || item.unit || 'pcs',
      stok_tersedia: stokTersedia,
      qty_kirim: qtyKirim,
      catatan: '',
      rak_lokasi: snap?.rak_lokasi ?? null,
    });
  }

  return {
    items: transferItems,
    gudangAsalId,
    pembelianId: pembelian.id,
    pembelianLabel: formatPurchaseSourceLabel({
      nomorNota: pembelian.nomorNota,
      supplierNama: pembelian.supplierNama,
      tanggal: pembelian.tanggal,
      includeSupplier: includeSupplierInLabel,
    }),
    catatan: formatPurchaseTransferNote({
      nomorNota: pembelian.nomorNota,
      tanggal: pembelian.tanggal,
    }),
    isFullyTransferred: summary.isFullyTransferred,
    warnings,
  };
}

/**
 * Menyusun ringkasan pesan toast peringatan jika ada item yang dilewati/disesuaikan.
 */
export function formatPrefillWarningMessage(warnings: PurchaseTransferWarnings): string | null {
  const parts: string[] = [];
  if (warnings.clampedItems.length > 0) {
    parts.push(`${warnings.clampedItems.length} barang disesuaikan ke stok tersedia`);
  }
  if (warnings.skippedOutOfStock.length > 0) {
    parts.push(`${warnings.skippedOutOfStock.length} barang dilewati (stok gudang 0)`);
  }
  if (warnings.skippedAlreadyTransferred.length > 0) {
    parts.push(`${warnings.skippedAlreadyTransferred.length} barang sudah ditransfer penuh`);
  }
  if (warnings.skippedDiscontinued.length > 0) {
    parts.push(`${warnings.skippedDiscontinued.length} barang discontinued dilewati`);
  }
  return parts.length > 0 ? `Catatan prefill: ${parts.join(', ')}.` : null;
}
