import { describe, it, expect } from 'vitest';
import {
  buildActivePromosMap,
  chunkArray,
  dedupeIds,
  formatLabelPayloadItem,
  resolveLabelPrice,
} from './label-pricing';

describe('label-pricing helpers', () => {
  it('dedupes and trims IDs while dropping empty values', () => {
    expect(dedupeIds([' a ', 'b', 'a', '', null, undefined, 'b'])).toEqual(['a', 'b']);
  });

  it('chunks arrays accurately', () => {
    expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(() => chunkArray([1], 0)).toThrow('Chunk size must be positive');
  });

  it('buildActivePromosMap picks the highest positive discount and ignores <= 0', () => {
    const map = buildActivePromosMap([
      { inventory_id: 'item-1', diskon_nominal: '5000' },
      { inventory_id: 'item-1', diskon_nominal: 12000 },
      { inventory_id: 'item-1', diskon_nominal: 7000 },
      { inventory_id: 'item-2', diskon_nominal: 0 },
      { inventory_id: 'item-3', diskon_nominal: -1000 },
      { inventory_id: 'item-4', diskon_nominal: null },
    ]);

    expect(map).toEqual({ 'item-1': 12000 });
  });

  it('resolveLabelPrice prioritizes active promo over item.diskon and clamps at 0', () => {
    expect(
      resolveLabelPrice(
        { id: 'item-1', harga_jual: 219900, diskon: 5000 },
        { 'item-1': 20900 },
      ),
    ).toEqual({
      basePrice: 219900,
      appliedDiskon: 20900,
      finalPrice: 199000,
      source: 'promo',
      hasDiscount: true,
    });

    // Promo smaller than item.diskon still overrides when active promo > 0
    expect(
      resolveLabelPrice(
        { id: 'item-1', harga_jual: 50000, diskon: 10000 },
        { 'item-1': 3000 },
      ),
    ).toEqual({
      basePrice: 50000,
      appliedDiskon: 3000,
      finalPrice: 47000,
      source: 'promo',
      hasDiscount: true,
    });

    // Zero promo entry is ignored -> fallback to item.diskon
    expect(
      resolveLabelPrice(
        { id: 'item-1', harga_jual: 50000, diskon: 5000 },
        { 'item-1': 0 },
      ),
    ).toEqual({
      basePrice: 50000,
      appliedDiskon: 5000,
      finalPrice: 45000,
      source: 'item',
      hasDiscount: true,
    });

    // Clamp to 0 when discount exceeds selling price
    expect(
      resolveLabelPrice(
        { id: 'item-2', harga_jual: 10000, diskon: 0 },
        { 'item-2': 15000 },
      ).finalPrice,
    ).toBe(0);

    // No discount
    expect(resolveLabelPrice({ id: 'item-3', harga_jual: 40000, diskon: 0 }, {})).toEqual({
      basePrice: 40000,
      appliedDiskon: 0,
      finalPrice: 40000,
      source: 'none',
      hasDiscount: false,
    });
  });

  it('formatLabelPayloadItem returns legacy { name, price, barcode } contract', () => {
    const payload = formatLabelPayloadItem(
      {
        id: 'item-1',
        nama_barang: 'Ando Almare 37/41',
        kode_barcode: 'SE-RU5SJF5C',
        harga_jual: 219900,
        diskon: 0,
      },
      { 'item-1': 20900 },
    );

    expect(payload.name).toBe('Ando Almare 37/41');
    expect(payload.barcode).toBe('SE-RU5SJF5C');
    expect(payload.price.replace(/\u00a0/g, ' ')).toBe('Rp 199.000');
  });
});
