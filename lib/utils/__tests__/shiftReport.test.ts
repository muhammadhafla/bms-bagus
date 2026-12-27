import { describe, expect, it } from 'vitest';
import {
  formatShiftDuration,
  formatShiftWaText,
  getWibDateRangeBounds,
  isAutoClosedShift,
  isLegacyShift,
  isStaleOpenShift,
  isValidUuid,
  parseLegacyTutupShiftNote,
  parseReportSnapshot,
} from '../shiftReport';
import type { ShiftSessionContract } from '@/types/domain/pos-contract';

describe('shiftReport utilities', () => {
  it('validates UUIDs strictly to prevent Postgres 22P02 errors', () => {
    expect(isValidUuid('11111111-2222-3333-4444-555555555555')).toBe(true);
    expect(isValidUuid('not-a-uuid')).toBe(false);
    expect(isValidUuid('')).toBe(false);
    expect(isValidUuid(null)).toBe(false);
  });

  it('computes half-open WIB date bounds across month and year boundaries', () => {
    expect(getWibDateRangeBounds('2026-12-31', '2026-12-31')).toEqual({
      startIso: '2026-12-31T00:00:00+07:00',
      endExclusiveIso: '2027-01-01T00:00:00+07:00',
    });
    expect(getWibDateRangeBounds('2024-02-28', '2024-02-28')).toEqual({
      startIso: '2024-02-28T00:00:00+07:00',
      endExclusiveIso: '2024-02-29T00:00:00+07:00',
    });
    expect(getWibDateRangeBounds('2026-1-1', 'invalid')).toEqual({
      startIso: undefined,
      endExclusiveIso: undefined,
    });
  });

  it('parses legacy TUTUP_SHIFT notes with and without Laci field', () => {
    const withLaci = parseLegacyTutupShiftNote(
      'Sistem: 500.000, Fisik: 495.000, Setor: 395.000, Laci: 100.000',
    );
    expect(withLaci).toMatchObject({
      expectedCash: 500000,
      actualCash: 495000,
      closingCash: 395000,
      retainedCash: 100000,
    });

    const withoutLaci = parseLegacyTutupShiftNote(
      'Sistem: Rp 500,000, Fisik: Rp 500,000, Setor: Rp 400,000',
    );
    expect(withoutLaci).toMatchObject({
      expectedCash: 500000,
      actualCash: 500000,
      closingCash: 400000,
      retainedCash: null,
    });

    expect(parseLegacyTutupShiftNote('catatan acak')).toBeNull();
  });

  it('validates report_snapshot schema_version === 1 safely', () => {
    expect(parseReportSnapshot(null)).toBeNull();
    expect(parseReportSnapshot({ schema_version: 2 })).toBeNull();
    expect(
      parseReportSnapshot({
        schema_version: 1,
        counts: { cash_tx: 5, qris_tx: 2, split_tx: 1, return_tx: 0, kas_in_count: 1, kas_out_count: 1 },
        gross_sales: 100000,
        total_discount: 5000,
        total_complimentary_value: 10000,
        total_member_points_redeemed: 2000,
        app_version: '1.2.3',
      }),
    ).toMatchObject({
      schema_version: 1,
      gross_sales: 100000,
      total_discount: 5000,
      total_complimentary_value: 10000,
      app_version: '1.2.3',
      counts: { cash_tx: 5, qris_tx: 2, split_tx: 1 },
    });
  });

  it('detects auto-close, legacy, and stale OPEN shifts and handles clock skew duration', () => {
    const start = '2026-12-25T01:00:00.000Z';
    const end = '2026-12-25T09:15:00.000Z';
    expect(formatShiftDuration(start, end)).toBe('8j 15m');
    expect(formatShiftDuration(end, start)).toBe('-');

    expect(isAutoClosedShift({ close_reason: 'AUTO_EXPIRED' })).toBe(true);
    expect(isAutoClosedShift({ close_reason: 'ORPHAN_CLOSED' })).toBe(true);
    expect(isAutoClosedShift({ close_reason: 'MANUAL' })).toBe(false);

    expect(isLegacyShift({ status: 'CLOSED', expected_cash: null })).toBe(true);
    expect(isLegacyShift({ status: 'CLOSED', expected_cash: 100000 })).toBe(false);

    const nowMs = Date.parse('2026-12-26T02:00:00.000Z');
    expect(isStaleOpenShift({ status: 'OPEN', start_time: start }, nowMs)).toBe(true);
    expect(isStaleOpenShift({ status: 'CLOSED', start_time: start }, nowMs)).toBe(false);
  });

  it('formats WA summary text safely for snapshot and auto-close shifts', () => {
    const shift: ShiftSessionContract = {
      id: '11111111-2222-3333-4444-555555555555',
      kasir_name: 'Rina',
      gudang_name: 'Outlet Pusat',
      device_name: 'PK01-REG01',
      platform: 'WINDOWS',
      start_time: '2026-12-25T01:00:00.000Z',
      end_time: '2026-12-25T09:00:00.000Z',
      opening_cash: 200000,
      expected_cash: 500000,
      actual_cash: 495000,
      cash_difference: -5000,
      closing_cash: 395000,
      retained_cash: 100000,
      total_cash_sales: 300000,
      total_non_cash_sales: 100000,
      status: 'CLOSED',
      close_reason: 'MANUAL',
    };

    const text = formatShiftWaText(shift);
    expect(text).toContain('LAPORAN TUTUP SHIFT');
    expect(text).toContain('Rina');
    expect(text).toContain('Setor ke Owner');

    const autoText = formatShiftWaText({
      ...shift,
      close_reason: 'AUTO_EXPIRED',
      actual_cash: null,
      cash_difference: null,
      retained_cash: null,
    });
    expect(autoText).toContain('Tidak dihitung (Auto-Close)');
  });
});
