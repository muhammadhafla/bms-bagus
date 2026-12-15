import { describe, it, expect } from 'vitest';
import {
  parseSearchTokens,
  removeExcludeTermFromSearch,
  parseCategorySearchParams,
  normalizeCategoryKeyNames,
} from './inventoryFilter';

describe('inventoryFilter utilities', () => {
  describe('parseSearchTokens', () => {
    it('handles empty and whitespace-only strings', () => {
      expect(parseSearchTokens('')).toEqual({ includeQuery: '', excludeTerms: [] });
      expect(parseSearchTokens('   ')).toEqual({ includeQuery: '', excludeTerms: [] });
      expect(parseSearchTokens(null)).toEqual({ includeQuery: '', excludeTerms: [] });
    });

    it('preserves standard search sanitization when no exclude tokens exist', () => {
      expect(parseSearchTokens('Buku,(Tulis)%')).toEqual({
        includeQuery: 'buku  tulis',
        excludeTerms: [],
      });
      expect(parseSearchTokens('Coca-Cola 250ml')).toEqual({
        includeQuery: 'coca-cola 250ml',
        excludeTerms: [],
      });
    });

    it('extracts single and multiple -kata exclude tokens alongside include text', () => {
      expect(parseSearchTokens('beras -ketan -merah')).toEqual({
        includeQuery: 'beras',
        excludeTerms: ['ketan', 'merah'],
      });

      expect(parseSearchTokens('-ketan')).toEqual({
        includeQuery: '',
        excludeTerms: ['ketan'],
      });

      expect(parseSearchTokens('coca-cola -kaleng -diet')).toEqual({
        includeQuery: 'coca-cola',
        excludeTerms: ['kaleng', 'diet'],
      });
    });

    it('supports quoted multi-word exclude phrases and ignores invalid/empty tokens', () => {
      expect(parseSearchTokens('minuman -"air mineral" -sachet')).toEqual({
        includeQuery: 'minuman',
        excludeTerms: ['air mineral', 'sachet'],
      });

      expect(parseSearchTokens('- -- -. -* -ketan(baru)%')).toEqual({
        includeQuery: '',
        excludeTerms: ['.', 'ketan baru'],
      });
    });

    it('deduplicates repeated exclude terms case-insensitively', () => {
      expect(parseSearchTokens('kopi -Sachet -sachet')).toEqual({
        includeQuery: 'kopi',
        excludeTerms: ['sachet'],
      });
    });
  });

  describe('removeExcludeTermFromSearch', () => {
    it('removes matching single or quoted exclude token without breaking remaining query', () => {
      expect(removeExcludeTermFromSearch('beras -ketan -merah', 'ketan')).toBe('beras -merah');
      expect(removeExcludeTermFromSearch('minuman -"air mineral" botol', 'air mineral')).toBe(
        'minuman botol',
      );
      expect(removeExcludeTermFromSearch('-ketan', 'ketan')).toBe('');
    });
  });

  describe('parseCategorySearchParams & normalizeCategoryKeyNames', () => {
    it('parses single, repeated, and invalid kategori params safely', () => {
      expect(parseCategorySearchParams('Minuman', undefined)).toEqual({
        categoryNames: ['Minuman'],
        categoryMode: 'include',
      });

      expect(parseCategorySearchParams(['Minuman', 'Snack', 'Minuman', ' '], 'exclude')).toEqual({
        categoryNames: ['Minuman', 'Snack'],
        categoryMode: 'exclude',
      });

      expect(parseCategorySearchParams(undefined, 'unknown')).toEqual({
        categoryNames: [],
        categoryMode: 'include',
      });
    });

    it('normalizes category names deterministically for query keys', () => {
      expect(normalizeCategoryKeyNames(['Snack', 'ATK', 'Snack'])).toEqual(['ATK', 'Snack']);
      expect(normalizeCategoryKeyNames([])).toEqual([]);
    });
  });
});
