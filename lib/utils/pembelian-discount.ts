export type DiscountMode = 'rp' | 'persen';

/**
 * Clamp and round discount percentage to 0..100 with at most 2 decimal places.
 */
export function sanitizePercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.min(100, Math.max(0, value));
  return Math.round(clamped * 100) / 100;
}

/**
 * Calculate per-unit discount and net price (harga_final) for a purchase item.
 */
export function calculateItemDiscount(
  hargaBeli: number,
  mode: DiscountMode,
  value: number,
): { diskonNominal: number; diskonPersen: number; hargaFinal: number } {
  const safeHarga = Math.max(0, Number.isFinite(hargaBeli) ? hargaBeli : 0);
  const safeValue = Number.isFinite(value) ? value : 0;

  if (mode === 'persen') {
    const diskonPersen = sanitizePercent(safeValue);
    const rawNominal = Math.round((safeHarga * diskonPersen) / 100);
    const diskonNominal = Math.min(safeHarga, Math.max(0, rawNominal));
    return {
      diskonNominal,
      diskonPersen,
      hargaFinal: Math.max(0, safeHarga - diskonNominal),
    };
  }

  const diskonNominal = Math.min(safeHarga, Math.max(0, Math.round(safeValue)));
  return {
    diskonNominal,
    diskonPersen: 0,
    hargaFinal: Math.max(0, safeHarga - diskonNominal),
  };
}

/**
 * Calculate global invoice-level discount and final system total.
 */
export function calculateGlobalDiscount(
  subtotal: number,
  mode: DiscountMode,
  value: number,
): { diskonNominal: number; diskonPersen: number; totalSistem: number } {
  const safeSubtotal = Math.max(0, Number.isFinite(subtotal) ? subtotal : 0);
  const safeValue = Number.isFinite(value) ? value : 0;

  if (mode === 'persen') {
    const diskonPersen = sanitizePercent(safeValue);
    const rawNominal = Math.round((safeSubtotal * diskonPersen) / 100);
    const diskonNominal = Math.min(safeSubtotal, Math.max(0, rawNominal));
    return {
      diskonNominal,
      diskonPersen,
      totalSistem: Math.max(0, safeSubtotal - diskonNominal),
    };
  }

  const diskonNominal = Math.min(safeSubtotal, Math.max(0, Math.round(safeValue)));
  return {
    diskonNominal,
    diskonPersen: 0,
    totalSistem: Math.max(0, safeSubtotal - diskonNominal),
  };
}

/**
 * Determine initial discount mode when loading an item or transaction.
 */
export function resolveInitialDiscountMode(
  _diskonNominal?: number | null,
  diskonPersen?: number | null,
): DiscountMode {
  return (Number(diskonPersen) || 0) > 0 ? 'persen' : 'rp';
}

/**
 * Standardized difference calculation: totalSupplier - totalSistem when supplier total is entered (> 0), otherwise 0.
 */
export function computeSelisihPembelian(
  totalSupplier?: number | null,
  totalSistem?: number | null,
): number {
  const supplier = Number(totalSupplier || 0);
  if (!(supplier > 0)) return 0;
  return supplier - Number(totalSistem || 0);
}
