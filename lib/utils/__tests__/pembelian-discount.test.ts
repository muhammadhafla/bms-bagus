import { describe, it, expect } from 'vitest';
import {
  sanitizePercent,
  calculateItemDiscount,
  calculateGlobalDiscount,
  resolveInitialDiscountMode,
  computeSelisihPembelian,
} from '../pembelian-discount';

describe('pembelian-discount helpers', () => {
  describe('sanitizePercent', () => {
    it('clamps to 0..100 and keeps at most 2 decimals', () => {
      expect(sanitizePercent(-5)).toBe(0);
      expect(sanitizePercent(120)).toBe(100);
      expect(sanitizePercent(2.5)).toBe(2.5);
      expect(sanitizePercent(7.556)).toBe(7.56);
      expect(sanitizePercent(Number.NaN)).toBe(0);
    });
  });

  describe('calculateItemDiscount', () => {
    it('calculates rp mode discount and clamps to hargaBeli', () => {
      expect(calculateItemDiscount(10000, 'rp', 500)).toEqual({
        diskonNominal: 500,
        diskonPersen: 0,
        hargaFinal: 9500,
      });

      expect(calculateItemDiscount(400, 'rp', 500)).toEqual({
        diskonNominal: 400,
        diskonPersen: 0,
        hargaFinal: 0,
      });

      expect(calculateItemDiscount(10000, 'rp', -200)).toEqual({
        diskonNominal: 0,
        diskonPersen: 0,
        hargaFinal: 10000,
      });
    });

    it('calculates decimal percentage mode discount accurately', () => {
      expect(calculateItemDiscount(10000, 'persen', 10)).toEqual({
        diskonNominal: 1000,
        diskonPersen: 10,
        hargaFinal: 9000,
      });

      expect(calculateItemDiscount(10000, 'persen', 2.5)).toEqual({
        diskonNominal: 250,
        diskonPersen: 2.5,
        hargaFinal: 9750,
      });

      expect(calculateItemDiscount(333, 'persen', 10)).toEqual({
        diskonNominal: 33,
        diskonPersen: 10,
        hargaFinal: 300,
      });
    });
  });

  describe('calculateGlobalDiscount', () => {
    it('calculates global rp and percent discounts safely', () => {
      expect(calculateGlobalDiscount(500000, 'rp', 25000)).toEqual({
        diskonNominal: 25000,
        diskonPersen: 0,
        totalSistem: 475000,
      });

      expect(calculateGlobalDiscount(500000, 'persen', 5)).toEqual({
        diskonNominal: 25000,
        diskonPersen: 5,
        totalSistem: 475000,
      });

      expect(calculateGlobalDiscount(100000, 'rp', 150000)).toEqual({
        diskonNominal: 100000,
        diskonPersen: 0,
        totalSistem: 0,
      });
    });
  });

  describe('resolveInitialDiscountMode', () => {
    it('returns persen when diskonPersen > 0, else rp', () => {
      expect(resolveInitialDiscountMode(500, 0)).toBe('rp');
      expect(resolveInitialDiscountMode(500, 5)).toBe('persen');
      expect(resolveInitialDiscountMode(0, 2.5)).toBe('persen');
      expect(resolveInitialDiscountMode(null, null)).toBe('rp');
    });
  });

  describe('computeSelisihPembelian', () => {
    it('returns 0 when totalSupplier is 0 or null, and supplier - sistem when > 0', () => {
      expect(computeSelisihPembelian(0, 100000)).toBe(0);
      expect(computeSelisihPembelian(null, 100000)).toBe(0);
      expect(computeSelisihPembelian(105000, 100000)).toBe(5000);
      expect(computeSelisihPembelian(95000, 100000)).toBe(-5000);
    });
  });
});
