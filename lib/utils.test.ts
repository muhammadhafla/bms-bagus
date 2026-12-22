import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatCurrency,
  formatNumber,
  parsePrice,
  debounce,
  normalizeBarcode,
  generateIdempotencyKey,
  handleBarcodeInput,
  createDebouncedHandler,
  levenshteinDistance,
  stringSimilarity,
  generateAutoBarcode,
  getCategoryBarcodePrefix,
  replaceAutoBarcodePrefix,
  sanitizeSearchQuery,
  parseUTCDate,
  formatDateWIB,
  formatTimeWIB,
  formatDateTimeWIB,
  formatDateForInputWIB,
} from './utils';

describe('formatCurrency', () => {
  it('should format number as Indonesian Rupiah', () => {
    const result = formatCurrency(1000000);
    expect(result).toContain('1.000.000');
    expect(result).toContain('Rp');
  });

  it('should format zero', () => {
    const result = formatCurrency(0);
    expect(result).toContain('0');
    expect(result).toContain('Rp');
  });

  it('should format large numbers with thousand separators', () => {
    const result = formatCurrency(10000000);
    expect(result).toContain('10.000.000');
    expect(result).toContain('Rp');
  });
});

describe('formatNumber', () => {
  it('format number with thousand separators', () => {
    expect(formatNumber(1000000)).toBe('1.000.000');
  });

  it('format zero', () => {
    expect(formatNumber(0)).toBe('0');
  });
});

describe('parsePrice', () => {
  it('parse number input directly', () => {
    expect(parsePrice(1000000)).toBe(1000000);
  });

  it('parse string without formatting', () => {
    expect(parsePrice('1000000')).toBe(1000000);
  });

  it('parse Indonesian format with dot separators (dots as thousand sep)', () => {
    expect(parsePrice('1.500.000')).toBe(1500000);
  });

  it('parse Indonesian format with comma decimal', () => {
    const result = parsePrice('1.500.000,50');
    expect(result).toBeGreaterThan(1500000);
    expect(result).toBeLessThan(1500001);
  });

  it('parses Indonesian thousand + decimal format and strips Rp prefix', () => {
    expect(parsePrice('1.500,50')).toBe(1500.5);
    expect(parsePrice('Rp 2.500.000')).toBe(2500000);
  });

  it('return 0 for invalid input', () => {
    expect(parsePrice('abc')).toBe(0);
  });

  it('return 0 for empty string', () => {
    expect(parsePrice('')).toBe(0);
  });

  it('handle negative numbers as 0', () => {
    expect(parsePrice(-100)).toBe(0);
  });
});

describe('debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should delay function execution', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced();
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('should cancel debounce', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced();
    debounced.cancel();

    vi.advanceTimersByTime(100);
    expect(fn).not.toHaveBeenCalled();
  });

  it('should pass arguments to function', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced('arg1', 'arg2');

    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledWith('arg1', 'arg2');
  });
});

describe('normalizeBarcode', () => {
  it('should trim whitespace', () => {
    expect(normalizeBarcode('  ABC123  ')).toBe('ABC123');
  });

  it('should convert to uppercase', () => {
    expect(normalizeBarcode('abc123')).toBe('ABC123');
  });

  it('should remove newlines and tabs', () => {
    expect(normalizeBarcode('AB\nC\r\tD')).toBe('ABCD');
  });

  it('should handle empty string', () => {
    expect(normalizeBarcode('')).toBe('');
  });
});

describe('generateIdempotencyKey', () => {
  it('should generate valid UUID', () => {
    const key = generateIdempotencyKey();
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('should generate unique keys', () => {
    const key1 = generateIdempotencyKey();
    const key2 = generateIdempotencyKey();
    expect(key1).not.toBe(key2);
  });
});

describe('handleBarcodeInput', () => {
  it('should call onSubmit on Enter key', () => {
    const onSubmit = vi.fn();
    const mockEvent = {
      key: 'Enter',
      preventDefault: vi.fn(),
      currentTarget: { value: 'ABC123', style: {} },
    } as unknown as React.KeyboardEvent<HTMLInputElement>;

    handleBarcodeInput(mockEvent, onSubmit);
    expect(onSubmit).toHaveBeenCalledWith('ABC123');
  });

  it('should not call onSubmit for other keys', () => {
    const onSubmit = vi.fn();
    const mockEvent = {
      key: 'a',
      preventDefault: vi.fn(),
      currentTarget: { value: 'ABC123' },
    } as unknown as React.KeyboardEvent<HTMLInputElement>;

    handleBarcodeInput(mockEvent, onSubmit);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('should not call onSubmit for empty barcode', () => {
    const onSubmit = vi.fn();
    const mockEvent = {
      key: 'Enter',
      preventDefault: vi.fn(),
      currentTarget: { value: '   ', style: {} },
    } as unknown as React.KeyboardEvent<HTMLInputElement>;

    handleBarcodeInput(mockEvent, onSubmit);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('createDebouncedHandler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('executes immediately on leading call, coalesces rapid calls, and cancels pending trailing call', () => {
    const fn = vi.fn();
    const handler = createDebouncedHandler(fn, 100);

    // Leading execution
    handler('first');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith('first');

    // Rapid subsequent calls within delay window should coalesce into trailing call
    vi.advanceTimersByTime(30);
    handler('second');
    handler('third');
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(70);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith('third');

    // Cancel pending trailing invocation
    vi.advanceTimersByTime(20);
    handler('cancelled');
    handler.cancel();
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('levenshteinDistance', () => {
  it('return 0 for identical strings', () => {
    expect(levenshteinDistance('abc', 'abc')).toBe(0);
  });

  it('return 1 for single character difference', () => {
    expect(levenshteinDistance('abc', 'abd')).toBe(1);
  });

  it('return length for completely different strings', () => {
    expect(levenshteinDistance('abc', 'xyz')).toBe(3);
  });

  it('handle empty strings', () => {
    expect(levenshteinDistance('', 'abc')).toBe(3);
    expect(levenshteinDistance('abc', '')).toBe(3);
  });
});

describe('stringSimilarity', () => {
  it('return 100 for identical strings', () => {
    expect(stringSimilarity('hello', 'hello')).toBe(100);
  });

  it('return 100 for same string different case', () => {
    expect(stringSimilarity('Hello', 'HELLO')).toBe(100);
  });

  it('return percentage for similar strings', () => {
    const similarity = stringSimilarity('hello', 'hallo');
    expect(similarity).toBeGreaterThan(0);
    expect(similarity).toBeLessThan(100);
  });

  it('return 0 for completely different strings', () => {
    expect(stringSimilarity('abc', 'xyz')).toBe(0);
  });

  it('handle trimmed strings', () => {
    expect(stringSimilarity(' hello ', 'hello')).toBe(100);
  });
});

describe('getCategoryBarcodePrefix', () => {
  it('returns UM for empty or Umum category', () => {
    expect(getCategoryBarcodePrefix()).toBe('UM');
    expect(getCategoryBarcodePrefix(null)).toBe('UM');
    expect(getCategoryBarcodePrefix('')).toBe('UM');
    expect(getCategoryBarcodePrefix('   ')).toBe('UM');
    expect(getCategoryBarcodePrefix('Umum')).toBe('UM');
    expect(getCategoryBarcodePrefix('umum')).toBe('UM');
    expect(getCategoryBarcodePrefix('---')).toBe('UM');
  });

  it('derives prefix from single-word and multi-word category names', () => {
    expect(getCategoryBarcodePrefix('Sandal')).toBe('SA');
    expect(getCategoryBarcodePrefix('A')).toBe('A');
    expect(getCategoryBarcodePrefix('Alat Tulis')).toBe('AT');
    expect(getCategoryBarcodePrefix('Alat Tulis Kantor')).toBe('ATK');
    expect(getCategoryBarcodePrefix('Alat Tulis Kantor Sekolah')).toBe('ATK');
    expect(getCategoryBarcodePrefix('Makanan & Minuman')).toBe('MM');
  });
});

describe('generateAutoBarcode', () => {
  it('should generate UM-[8 CHAR] without O or I by default', () => {
    for (let i = 0; i < 200; i++) {
      const barcode = generateAutoBarcode();
      expect(barcode).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
      expect(barcode).not.toMatch(/[OI]/);
    }
  });

  it('should generate category-prefixed barcodes and remain unique', () => {
    expect(generateAutoBarcode('Sandal')).toMatch(/^SA-[0-9A-HJ-NP-Z]{8}$/);
    expect(generateAutoBarcode('Alat Tulis')).toMatch(/^AT-[0-9A-HJ-NP-Z]{8}$/);
    expect(generateAutoBarcode('Alat Tulis Kantor')).toMatch(/^ATK-[0-9A-HJ-NP-Z]{8}$/);
    expect(generateAutoBarcode('Makanan & Minuman')).toMatch(/^MM-[0-9A-HJ-NP-Z]{8}$/);
    expect(generateAutoBarcode('---')).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);

    const generated = new Set(Array.from({ length: 50 }, () => generateAutoBarcode('Umum')));
    expect(generated.size).toBe(50);
  });
});

describe('replaceAutoBarcodePrefix', () => {
  it('replaces prefix while preserving valid 8-char suffix', () => {
    expect(replaceAutoBarcodePrefix('UM-R7K8J2PX', 'Alat Tulis')).toBe('AT-R7K8J2PX');
    expect(replaceAutoBarcodePrefix('AT-R7K8J2PX', 'Alat Tulis Kantor')).toBe('ATK-R7K8J2PX');
    expect(replaceAutoBarcodePrefix('ATK-R7K8J2PX', '')).toBe('UM-R7K8J2PX');
  });

  it('generates a fresh valid barcode for non-auto or invalid suffix inputs', () => {
    expect(replaceAutoBarcodePrefix('8991234567890', 'Sandal')).toMatch(/^SA-[0-9A-HJ-NP-Z]{8}$/);
    expect(replaceAutoBarcodePrefix('UM-123456OI', 'Sandal')).toMatch(/^SA-[0-9A-HJ-NP-Z]{8}$/);
  });
});

describe('sanitizeSearchQuery', () => {
  it('returns empty string for null, undefined, or whitespace', () => {
    expect(sanitizeSearchQuery(null)).toBe('');
    expect(sanitizeSearchQuery(undefined)).toBe('');
    expect(sanitizeSearchQuery('   ')).toBe('');
  });

  it('strips PostgREST .or() syntax delimiters while preserving normal text', () => {
    expect(sanitizeSearchQuery('kabel,(100)%\\test')).toBe('kabel  100   test');
    expect(sanitizeSearchQuery('  Pulpen Biru 0.5  ')).toBe('Pulpen Biru 0.5');
  });
});

describe('WIB Date & Time formatting helpers', () => {
  it('parseUTCDate appends Z to naive ISO timestamps but preserves date-only or offset strings', () => {
    const naiveTimestamp = parseUTCDate('2026-07-02T02:57:36.000');
    expect(naiveTimestamp.toISOString()).toBe('2026-07-02T02:57:36.000Z');

    const withOffset = parseUTCDate('2026-07-02T09:57:36+07:00');
    expect(withOffset.toISOString()).toBe('2026-07-02T02:57:36.000Z');

    const existingDate = new Date('2026-07-02T00:00:00.000Z');
    expect(parseUTCDate(existingDate)).toBe(existingDate);
  });

  it('formats date, time, and input date in Asia/Jakarta (WIB) and handles nullish values', () => {
    expect(formatDateWIB(null)).toBe('-');
    expect(formatTimeWIB(undefined)).toBe('-');
    expect(formatDateTimeWIB('')).toBe('-');
    expect(formatDateForInputWIB(null)).toBe('');

    // 2026-11-24T17:05:09Z -> 2026-11-25 00:05:09 WIB
    const utcNight = '2026-11-24T17:05:09';
    expect(formatDateForInputWIB(utcNight)).toBe('2026-11-25');
    expect(formatTimeWIB(utcNight)).toMatch(/00:05:09|0\.05\.09/);
    expect(formatDateWIB(utcNight)).toContain('25');
    expect(formatDateTimeWIB(utcNight)).toContain('25');
  });
});
