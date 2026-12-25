import { supabase } from './client';
import { safeQuery } from './utils';
import type {
  ParsedLegacyTutupShift,
  ShiftHistorySummary,
  ShiftLedgerTotals,
  ShiftSessionContract,
} from '@/types/domain/pos-contract';
import {
  getWibDateRangeBounds,
  isLegacyShift,
  isValidUuid,
  parseLegacyTutupShiftNote,
} from '@/lib/utils/shiftReport';

export interface ShiftHistoryFilterOptions {
  page?: number;
  limit?: number;
  startDate?: string;
  endDate?: string;
  gudangId?: string;
  kasirId?: string;
  status?: 'all' | 'CLOSED' | 'OPEN';
  closeReason?: 'all' | 'MANUAL' | 'AUTO_EXPIRED' | 'ORPHAN_CLOSED';
  platform?: 'all' | 'WINDOWS' | 'LINUX' | 'ANDROID';
  discrepancy?: 'all' | 'balanced' | 'short' | 'over' | 'any_diff';
  sortBy?: 'end_time' | 'start_time' | 'closing_cash' | 'cash_difference';
  sortDir?: 'asc' | 'desc';
}

export interface ShiftDetailResult {
  shift: ShiftSessionContract | null;
  legacyParsed: ParsedLegacyTutupShift | null;
}

export interface KasirOption {
  id: string;
  nama: string;
  username?: string | null;
}

const ALLOWED_SORT_COLUMNS = new Set([
  'end_time',
  'start_time',
  'closing_cash',
  'cash_difference',
]);

const EMPTY_SUMMARY: ShiftHistorySummary = {
  total_shifts: 0,
  closed_shifts: 0,
  open_shifts: 0,
  auto_closed_shifts: 0,
  legacy_shifts: 0,
  manual_reconciled_shifts: 0,
  total_closing_cash: 0,
  total_cash_sales: 0,
  total_non_cash_sales: 0,
  total_cash_difference: 0,
  balanced_count: 0,
  short_count: 0,
  over_count: 0,
};

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function buildRangeExpression(
  column: string,
  startIso?: string,
  endExclusiveIso?: string,
): string | null {
  const parts: string[] = [];
  if (startIso) parts.push(`${column}.gte.${startIso}`);
  if (endExclusiveIso) parts.push(`${column}.lt.${endExclusiveIso}`);
  if (parts.length === 0) return null;
  return parts.join(',');
}

export const shiftsApi = {
  /**
   * Mengambil daftar riwayat shift kasir terpaginasi dari public.shift_sessions.
   * Aturan filter tanggal & null-safe close_reason identik dengan RPC get_shift_history_summary.
   */
  async getPaginated(options: ShiftHistoryFilterOptions = {}) {
    try {
      const page = Math.max(1, options.page || 1);
      const limit = Math.max(1, Math.min(100, options.limit || 20));
      const offset = (page - 1) * limit;
      const sortBy =
        options.sortBy && ALLOWED_SORT_COLUMNS.has(options.sortBy)
          ? options.sortBy
          : 'end_time';
      const isAscending = options.sortDir === 'asc';
      const status =
        options.status && options.status !== 'all' ? options.status : undefined;
      const { startIso, endExclusiveIso } = getWibDateRangeBounds(
        options.startDate,
        options.endDate,
      );

      let query = supabase
        .from('shift_sessions')
        .select('*', { count: 'exact' })
        .order(sortBy, { ascending: isAscending, nullsFirst: false })
        .order('start_time', { ascending: false })
        .range(offset, offset + limit - 1);

      if (options.gudangId && isValidUuid(options.gudangId)) {
        query = query.eq('gudang_id', options.gudangId);
      }
      if (options.kasirId && isValidUuid(options.kasirId)) {
        query = query.eq('kasir_id', options.kasirId);
      }
      if (status) {
        query = query.eq('status', status);
      }

      if (options.closeReason && options.closeReason !== 'all') {
        if (options.closeReason === 'MANUAL') {
          query = query.or('close_reason.is.null,close_reason.eq.MANUAL');
        } else {
          query = query.eq('close_reason', options.closeReason);
        }
      }

      if (options.platform && options.platform !== 'all') {
        query = query.eq('platform', options.platform);
      }

      // Filter tanggal half-open WIB selaras dengan RPC get_shift_history_summary
      if (startIso || endExclusiveIso) {
        if (status === 'OPEN') {
          if (startIso) query = query.gte('start_time', startIso);
          if (endExclusiveIso) query = query.lt('start_time', endExclusiveIso);
        } else if (status === 'CLOSED') {
          if (startIso) query = query.gte('end_time', startIso);
          if (endExclusiveIso) query = query.lt('end_time', endExclusiveIso);
        } else {
          const closedRange = buildRangeExpression('end_time', startIso, endExclusiveIso);
          const openRange = buildRangeExpression('start_time', startIso, endExclusiveIso);
          if (closedRange && openRange) {
            query = query.or(
              `and(status.eq.CLOSED,${closedRange}),and(status.eq.OPEN,${openRange})`,
            );
          }
        }
      }

      // Filter selisih kas khusus shift manual yang memiliki nilai cash_difference
      if (options.discrepancy && options.discrepancy !== 'all') {
        query = query
          .eq('status', 'CLOSED')
          .or('close_reason.is.null,close_reason.eq.MANUAL')
          .not('cash_difference', 'is', null);

        if (options.discrepancy === 'balanced') {
          query = query.eq('cash_difference', 0);
        } else if (options.discrepancy === 'short') {
          query = query.lt('cash_difference', 0);
        } else if (options.discrepancy === 'over') {
          query = query.gt('cash_difference', 0);
        } else if (options.discrepancy === 'any_diff') {
          query = query.neq('cash_difference', 0);
        }
      }

      const result = await safeQuery(async () => {
        const res = await query;
        return {
          data: {
            data: (res.data || []) as ShiftSessionContract[],
            count: res.count ?? 0,
          },
          error: res.error as Error | null,
        };
      });

      if (result.error) {
        return { data: [] as ShiftSessionContract[], total: 0, error: result.error };
      }

      return {
        data: result.data?.data || [],
        total: result.data?.count || 0,
        error: null,
      };
    } catch (err: any) {
      console.error('Error fetching shift history:', err);
      return {
        data: [] as ShiftSessionContract[],
        total: 0,
        error: { message: err.message || 'Gagal memuat riwayat tutup kasir.' },
      };
    }
  },

  /**
   * Mengambil agregat KPI server-side via RPC get_shift_history_summary
   * (bebas limit 1.000 baris PostgREST, menghormati RLS via SECURITY INVOKER).
   */
  async getSummary(
    options: Omit<ShiftHistoryFilterOptions, 'page' | 'limit' | 'sortBy' | 'sortDir'> = {},
  ): Promise<{ data: ShiftHistorySummary; error: { message: string } | null }> {
    try {
      const rpcRes = await supabase.rpc('get_shift_history_summary', {
        p_start_date: options.startDate || undefined,
        p_end_date: options.endDate || undefined,
        p_gudang_id:
          options.gudangId && isValidUuid(options.gudangId)
            ? options.gudangId
            : undefined,
        p_kasir_id:
          options.kasirId && isValidUuid(options.kasirId)
            ? options.kasirId
            : undefined,
        p_status:
          options.status && options.status !== 'all' ? options.status : undefined,
        p_close_reason:
          options.closeReason && options.closeReason !== 'all'
            ? options.closeReason
            : undefined,
        p_platform:
          options.platform && options.platform !== 'all'
            ? options.platform
            : undefined,
        p_discrepancy:
          options.discrepancy && options.discrepancy !== 'all'
            ? options.discrepancy
            : undefined,
      });

      if (rpcRes.error) {
        return {
          data: { ...EMPTY_SUMMARY },
          error: { message: rpcRes.error.message },
        };
      }

      const raw = (rpcRes.data || {}) as Record<string, unknown>;
      return {
        data: {
          total_shifts: toNum(raw.total_shifts),
          closed_shifts: toNum(raw.closed_shifts),
          open_shifts: toNum(raw.open_shifts),
          auto_closed_shifts: toNum(raw.auto_closed_shifts),
          legacy_shifts: toNum(raw.legacy_shifts),
          manual_reconciled_shifts: toNum(raw.manual_reconciled_shifts),
          total_closing_cash: toNum(raw.total_closing_cash),
          total_cash_sales: toNum(raw.total_cash_sales),
          total_non_cash_sales: toNum(raw.total_non_cash_sales),
          total_cash_difference: toNum(raw.total_cash_difference),
          balanced_count: toNum(raw.balanced_count),
          short_count: toNum(raw.short_count),
          over_count: toNum(raw.over_count),
        },
        error: null,
      };
    } catch (err: any) {
      console.error('Error fetching shift history summary:', err);
      return {
        data: { ...EMPTY_SUMMARY },
        error: { message: err.message || 'Gagal memuat ringkasan tutup kasir.' },
      };
    }
  },

  /**
   * Mengambil detail 1 shift beserta lazy fallback kas_log TUTUP_SHIFT khusus shift legacy.
   */
  async getById(
    shiftId: string,
  ): Promise<{ data: ShiftDetailResult; error: { message: string } | null }> {
    if (!isValidUuid(shiftId)) {
      return {
        data: { shift: null, legacyParsed: null },
        error: { message: 'ID shift tidak valid.' },
      };
    }

    try {
      const { data: shiftRow, error } = await safeQuery(async () => {
        const res = await supabase
          .from('shift_sessions')
          .select('*')
          .eq('id', shiftId)
          .maybeSingle();
        return {
          data: (res.data as ShiftSessionContract | null) ?? null,
          error: res.error as Error | null,
        };
      });

      if (error) {
        return {
          data: { shift: null, legacyParsed: null },
          error: { message: error.message },
        };
      }

      if (!shiftRow) {
        return { data: { shift: null, legacyParsed: null }, error: null };
      }

      let legacyParsed: ParsedLegacyTutupShift | null = null;
      if (isLegacyShift(shiftRow)) {
        // Prioritas 1: lookup langsung via shift_id
        const { data: directKasLog } = await supabase
          .from('kas_log')
          .select('catatan')
          .eq('tipe', 'TUTUP_SHIFT')
          .eq('shift_id', shiftRow.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (directKasLog?.catatan) {
          legacyParsed = parseLegacyTutupShiftNote(directKasLog.catatan);
        } else if (shiftRow.kasir_id && shiftRow.end_time) {
          // Prioritas 2: fallback created_by + rentang +-10 menit sekitar end_time untuk kas_log tua tanpa shift_id
          const endMs = Date.parse(shiftRow.end_time);
          if (!Number.isNaN(endMs)) {
            const minIso = new Date(endMs - 10 * 60 * 1000).toISOString();
            const maxIso = new Date(endMs + 10 * 60 * 1000).toISOString();
            const { data: fallbackKasLog } = await supabase
              .from('kas_log')
              .select('catatan')
              .eq('tipe', 'TUTUP_SHIFT')
              .is('shift_id', null)
              .eq('created_by', shiftRow.kasir_id)
              .gte('created_at', minIso)
              .lte('created_at', maxIso)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();

            if (fallbackKasLog?.catatan) {
              legacyParsed = parseLegacyTutupShiftNote(fallbackKasLog.catatan);
            }
          }
        }
      }

      return { data: { shift: shiftRow, legacyParsed }, error: null };
    } catch (err: any) {
      console.error('Error fetching shift detail:', err);
      return {
        data: { shift: null, legacyParsed: null },
        error: { message: err.message || 'Gagal memuat detail shift.' },
      };
    }
  },

  /**
   * Mengambil agregasi 3 sumber buku_besar milik shift (SUM + rowCount per sumber).
   */
  async getLedgerEntries(
    shiftId: string,
  ): Promise<{ data: ShiftLedgerTotals; error: { message: string } | null }> {
    const empty: ShiftLedgerTotals = {
      penjualanShift: { nominal: 0, rowCount: 0 },
      biayaOperasional: { nominal: 0, rowCount: 0 },
      returPenjualan: { nominal: 0, rowCount: 0 },
    };

    if (!isValidUuid(shiftId)) {
      return { data: empty, error: { message: 'ID shift tidak valid.' } };
    }

    try {
      const { data, error } = await safeQuery(async () => {
        const res = await supabase
          .from('buku_besar')
          .select('sumber, nominal')
          .eq('referensi_id', shiftId)
          .in('sumber', ['PENJUALAN_SHIFT', 'BIAYA_OPERASIONAL', 'RETUR_PENJUALAN']);
        return {
          data: (res.data || []) as { sumber: string; nominal: number }[],
          error: res.error as Error | null,
        };
      });

      if (error || !data) {
        return {
          data: empty,
          error: error ? { message: error.message } : null,
        };
      }

      const totals: ShiftLedgerTotals = {
        penjualanShift: { nominal: 0, rowCount: 0 },
        biayaOperasional: { nominal: 0, rowCount: 0 },
        returPenjualan: { nominal: 0, rowCount: 0 },
      };

      for (const row of data) {
        const amount = toNum(row.nominal);
        if (row.sumber === 'PENJUALAN_SHIFT') {
          totals.penjualanShift.nominal += amount;
          totals.penjualanShift.rowCount += 1;
        } else if (row.sumber === 'BIAYA_OPERASIONAL') {
          totals.biayaOperasional.nominal += amount;
          totals.biayaOperasional.rowCount += 1;
        } else if (row.sumber === 'RETUR_PENJUALAN') {
          totals.returPenjualan.nominal += amount;
          totals.returPenjualan.rowCount += 1;
        }
      }

      return { data: totals, error: null };
    } catch (err: any) {
      console.error('Error fetching shift ledger entries:', err);
      return {
        data: empty,
        error: { message: err.message || 'Gagal memuat data buku besar.' },
      };
    }
  },

  /**
   * Mengambil opsi filter kasir dari public.profiles (bebas batas 1.000 baris shift_sessions).
   */
  async getKasirOptions(): Promise<{
    data: KasirOption[];
    error: { message: string } | null;
  }> {
    try {
      const { data, error } = await safeQuery(async () => {
        const res = await supabase
          .from('profiles')
          .select('id, nama, username')
          .order('nama', { ascending: true });
        return {
          data: (res.data || []) as { id: string; nama: string | null; username: string | null }[],
          error: res.error as Error | null,
        };
      });

      if (error || !data) {
        return {
          data: [],
          error: error ? { message: error.message } : null,
        };
      }

      return {
        data: data.map((row) => ({
          id: row.id,
          nama: row.nama || row.username || 'Tanpa Nama',
          username: row.username,
        })),
        error: null,
      };
    } catch (err: any) {
      console.error('Error fetching kasir options:', err);
      return {
        data: [],
        error: { message: err.message || 'Gagal memuat daftar kasir.' },
      };
    }
  },
};
