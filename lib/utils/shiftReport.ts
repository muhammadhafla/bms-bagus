import type {
  ParsedLegacyTutupShift,
  ShiftReportCounts,
  ShiftReportSnapshot,
  ShiftSessionContract,
} from '@/types/domain/pos-contract';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const STALE_OPEN_SHIFT_MS = 24 * 60 * 60 * 1000;

function isAsciiDigits(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return value.length > 0;
}

function parseIsoDateParts(
  value: string,
): { year: number; month: number; day: number; normalized: string } | null {
  const normalized = value.trim();
  if (normalized.length !== 10 || normalized[4] !== '-' || normalized[7] !== '-') {
    return null;
  }
  const yStr = normalized.slice(0, 4);
  const mStr = normalized.slice(5, 7);
  const dStr = normalized.slice(8, 10);
  if (!isAsciiDigits(yStr) || !isAsciiDigits(mStr) || !isAsciiDigits(dStr)) {
    return null;
  }
  return {
    year: Number(yStr),
    month: Number(mStr),
    day: Number(dStr),
    normalized,
  };
}

export function isValidUuid(value: string | null | undefined): value is string {
  if (!value) return false;
  return UUID_REGEX.test(value.trim());
}

/**
 * Menghasilkan batas waktu half-open WIB [startDate 00:00+07:00, (endDate + 1) 00:00+07:00)
 * agar timestamp sub-detik di akhir hari (23:59:59.001–999) tidak pernah terlewat.
 */
export function getWibDateRangeBounds(
  startDate?: string | null,
  endDate?: string | null,
): { startIso?: string; endExclusiveIso?: string } {
  let startIso: string | undefined;
  let endExclusiveIso: string | undefined;

  if (startDate) {
    const parsedStart = parseIsoDateParts(startDate);
    if (parsedStart) {
      startIso = `${parsedStart.normalized}T00:00:00+07:00`;
    }
  }

  if (endDate) {
    const parsedEnd = parseIsoDateParts(endDate);
    if (parsedEnd) {
      // Kalkulasi tanggal berikutnya menggunakan UTC calendar math agar bebas DST/locale drift
      const nextDate = new Date(Date.UTC(parsedEnd.year, parsedEnd.month - 1, parsedEnd.day + 1));
      const nextY = nextDate.getUTCFullYear();
      const nextM = String(nextDate.getUTCMonth() + 1).padStart(2, '0');
      const nextD = String(nextDate.getUTCDate()).padStart(2, '0');
      endExclusiveIso = `${nextY}-${nextM}-${nextD}T00:00:00+07:00`;
    }
  }

  return { startIso, endExclusiveIso };
}

export function isAutoClosedShift(
  shift: Pick<ShiftSessionContract, 'close_reason'> | null | undefined,
): boolean {
  if (!shift) return false;
  return (
    shift.close_reason === 'AUTO_EXPIRED' ||
    shift.close_reason === 'ORPHAN_CLOSED'
  );
}

export function isLegacyShift(
  shift:
    | Pick<ShiftSessionContract, 'status' | 'expected_cash'>
    | null
    | undefined,
): boolean {
  if (!shift) return false;
  return shift.status === 'CLOSED' && shift.expected_cash == null;
}

export function isStaleOpenShift(
  shift: Pick<ShiftSessionContract, 'status' | 'start_time'> | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!shift || shift.status !== 'OPEN') return false;
  const startMs = Date.parse(shift.start_time);
  if (Number.isNaN(startMs)) return false;
  return nowMs - startMs > STALE_OPEN_SHIFT_MS;
}

/**
 * Format durasi shift yang aman terhadap clock skew (jika end < start -> '-').
 */
export function formatShiftDuration(
  startTime: string | null | undefined,
  endTime?: string | null,
  nowMs: number = Date.now(),
): string {
  if (!startTime) return '-';
  const startMs = Date.parse(startTime);
  const endMs = endTime ? Date.parse(endTime) : nowMs;
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return '-';
  }

  const totalMinutes = Math.floor((endMs - startMs) / 60000);
  if (totalMinutes < 1) return '< 1m';

  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days}h ${hours}j` : `${days}h`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}j ${minutes}m` : `${hours}j`;
  }
  return `${minutes}m`;
}

function parseLocaleAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const isNegative = trimmed.startsWith('-');
  // Mendukung format Indonesia (1.234.567), US (1,234,567), dan polos (1234567)
  // Abaikan bagian desimal bila berpola ,00 atau .00 di akhir
  const cleaned = trimmed
    .replace(/^-/, '')
    .replace(/Rp\.?\s*/i, '')
    .replace(/[.,]\d{2}$/, '')
    .replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return isNegative ? -num : num;
}

/**
 * Fallback parser fail-safe untuk shift lama dari kas_log.catatan bertipe TUTUP_SHIFT.
 * Contoh format:
 * - "Sistem: 500.000, Fisik: 495.000, Setor: 395.000, Laci: 100.000"
 * - "Sistem: Rp 500,000, Fisik: Rp 500,000, Setor: Rp 400,000" (Android lama tanpa Laci)
 */
const LEGACY_TUTUP_SHIFT_FIELD_REGEX = {
  Sistem: /Sistem\s*:\s*(-?(?:Rp\.?\s*)?[\d.,]+)/i,
  Fisik: /Fisik\s*:\s*(-?(?:Rp\.?\s*)?[\d.,]+)/i,
  Setor: /Setor\s*:\s*(-?(?:Rp\.?\s*)?[\d.,]+)/i,
  Laci: /Laci\s*:\s*(-?(?:Rp\.?\s*)?[\d.,]+)/i,
} as const;

export function parseLegacyTutupShiftNote(
  catatan: string | null | undefined,
): ParsedLegacyTutupShift | null {
  if (!catatan || typeof catatan !== 'string' || !catatan.trim()) {
    return null;
  }

  const extractField = (label: keyof typeof LEGACY_TUTUP_SHIFT_FIELD_REGEX): number | null => {
    const match = catatan.match(LEGACY_TUTUP_SHIFT_FIELD_REGEX[label]);
    return parseLocaleAmount(match?.[1]);
  };

  const expectedCash = extractField('Sistem');
  const actualCash = extractField('Fisik');
  const closingCash = extractField('Setor');
  const retainedCash = extractField('Laci');

  if (
    expectedCash == null &&
    actualCash == null &&
    closingCash == null &&
    retainedCash == null
  ) {
    return null;
  }

  return {
    expectedCash,
    actualCash,
    closingCash,
    retainedCash,
    rawNote: catatan,
  };
}

function toSafeNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

export function parseReportSnapshot(raw: unknown): ShiftReportSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (Number(obj.schema_version) !== 1) {
    return null;
  }

  const rawCounts =
    obj.counts && typeof obj.counts === 'object' && !Array.isArray(obj.counts)
      ? (obj.counts as Record<string, unknown>)
      : {};

  const counts: ShiftReportCounts = {
    cash_tx: toSafeNumber(rawCounts.cash_tx),
    qris_tx: toSafeNumber(rawCounts.qris_tx),
    split_tx: toSafeNumber(rawCounts.split_tx),
    return_tx: toSafeNumber(rawCounts.return_tx),
    kas_in_count: toSafeNumber(rawCounts.kas_in_count),
    kas_out_count: toSafeNumber(rawCounts.kas_out_count),
  };

  return {
    schema_version: 1,
    counts,
    gross_sales: toSafeNumber(obj.gross_sales),
    total_discount: toSafeNumber(obj.total_discount),
    total_complimentary_value: toSafeNumber(obj.total_complimentary_value),
    total_member_points_redeemed: toSafeNumber(obj.total_member_points_redeemed),
    app_version:
      typeof obj.app_version === 'string' && obj.app_version.trim()
        ? obj.app_version.trim()
        : null,
  };
}

export function getCloseReasonLabel(reason: string | null | undefined): string {
  switch (reason) {
    case 'AUTO_EXPIRED':
      return 'Otomatis (>24 jam)';
    case 'ORPHAN_CLOSED':
      return 'Otomatis (Tertinggal)';
    case 'MANUAL':
    default:
      return 'Manual';
  }
}

export function formatShiftWaText(
  shift: ShiftSessionContract,
  parsedLegacy?: ParsedLegacyTutupShift | null,
): string {
  const autoClosed = isAutoClosedShift(shift);
  const legacy = isLegacyShift(shift);
  const snapshot = parseReportSnapshot(shift.report_snapshot);

  const startFormatted = shift.start_time
    ? formatDateTimeWIB(shift.start_time, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-';
  const endFormatted = shift.end_time
    ? formatDateTimeWIB(shift.end_time, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Masih Aktif';

  const expectedCash = shift.expected_cash ?? parsedLegacy?.expectedCash ?? null;
  const actualCash = shift.actual_cash ?? parsedLegacy?.actualCash ?? null;
  const retainedCash = shift.retained_cash ?? parsedLegacy?.retainedCash ?? null;
  const closingCash = shift.closing_cash ?? parsedLegacy?.closingCash ?? null;
  const diff =
    shift.cash_difference ??
    (actualCash != null && expectedCash != null ? actualCash - expectedCash : null);

  const lines: string[] = [];
  lines.push('*LAPORAN TUTUP SHIFT*');
  if (shift.gudang_name) lines.push(`Outlet: ${shift.gudang_name}`);
  lines.push(`Kasir: ${shift.kasir_name || '-'}`);
  if (shift.device_name || shift.platform) {
    const dev = [shift.device_name, shift.platform].filter(Boolean).join(' · ');
    lines.push(`Perangkat: ${dev}`);
  }
  lines.push(`Periode: ${startFormatted} - ${endFormatted}`);
  lines.push(`Status: ${shift.status === 'OPEN' ? 'OPEN' : getCloseReasonLabel(shift.close_reason)}`);
  if (legacy && !parsedLegacy) {
    lines.push('(Catatan: Shift legacy — snapshot tidak tersedia)');
  } else if (legacy && parsedLegacy) {
    lines.push('(Catatan: Data direkonstruksi dari kas_log TUTUP_SHIFT)');
  }

  lines.push('');
  lines.push('*Arus Kas & Penerimaan:*');
  lines.push(`• Modal Awal: ${formatCurrency(shift.opening_cash || 0)}`);
  if (shift.total_cash_in != null && shift.total_cash_in > 0) {
    lines.push(`• Kas Masuk: ${formatCurrency(shift.total_cash_in)}`);
  }
  if (shift.total_cash_sales != null) {
    lines.push(`• Penjualan Tunai: ${formatCurrency(shift.total_cash_sales)}`);
  }
  if (shift.total_non_cash_sales != null) {
    lines.push(`• Penjualan Non-Tunai: ${formatCurrency(shift.total_non_cash_sales)}`);
  }

  if (shift.total_cash_out != null || shift.total_returns != null) {
    lines.push('');
    lines.push('*Pengeluaran & Retur:*');
    if (shift.total_cash_out != null) {
      lines.push(`• Kas Keluar / Tarik: ${formatCurrency(shift.total_cash_out)}`);
    }
    if (shift.total_returns != null) {
      lines.push(`• Retur Tunai: ${formatCurrency(shift.total_returns)}`);
    }
  }

  lines.push('');
  lines.push('*Rekonsiliasi Kas Laci:*');
  lines.push(`• Saldo Sistem: ${expectedCash != null ? formatCurrency(expectedCash) : '-'}`);
  if (autoClosed) {
    lines.push('• Uang Fisik: Tidak dihitung (Auto-Close)');
    lines.push('• Selisih: -');
  } else {
    lines.push(`• Uang Fisik: ${actualCash != null ? formatCurrency(actualCash) : '-'}`);
    if (diff == null) {
      lines.push('• Selisih: -');
    } else if (diff > 0) {
      lines.push(`• Selisih: + ${formatCurrency(diff)}`);
    } else if (diff < 0) {
      lines.push(`• Selisih: - ${formatCurrency(Math.abs(diff))}`);
    } else {
      lines.push('• Selisih: Rp 0 (Pas)');
    }
  }
  lines.push(`• Setor ke Owner: ${closingCash != null ? formatCurrency(closingCash) : '-'}`);
  if (!autoClosed) {
    lines.push(`• Sisa Modal di Laci: ${retainedCash != null ? formatCurrency(retainedCash) : '-'}`);
  }

  if (snapshot) {
    lines.push('');
    lines.push('*Ringkasan Tambahan:*');
    lines.push(`• Penjualan Kotor (Item Berbayar): ${formatCurrency(snapshot.gross_sales)}`);
    lines.push(`• Total Diskon: ${formatCurrency(snapshot.total_discount)}`);
    if (snapshot.total_complimentary_value > 0) {
      lines.push(`• Nilai Complimentary: ${formatCurrency(snapshot.total_complimentary_value)}`);
    }
    if (snapshot.total_member_points_redeemed > 0) {
      lines.push(`• Poin Member Ditukar: ${formatCurrency(snapshot.total_member_points_redeemed)}`);
    }
  }

  return lines.join('\n');
}
