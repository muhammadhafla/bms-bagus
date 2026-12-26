import { supabase } from '../client';
import { safeQuery, type ApiError } from '../utils';

export type PayrollError = ApiError | { message: string };

export type PayrollResult<T> = {
  data: T | null;
  error: PayrollError | null;
};

export type PaginatedList<T> = {
  items: T[];
  total: number;
};

export interface ProfileSummary {
  nama: string;
}

export interface CashierDisburseOptions {
  disburseViaCashier?: boolean;
  gudangId?: string | null;
  shiftId?: string | null;
}

export const CASHIER_SHIFT_REQUIRED_MESSAGE =
  'Pilih shift kasir aktif terlebih dahulu untuk pencairan tunai laci.';

export async function requireCurrentUserId(client: typeof supabase = supabase): Promise<string> {
  const { data: authData } = await client.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) throw new Error('Not authenticated');
  return userId;
}

export function getPaginationRange(page = 1, limit = 20): { from: number; to: number } {
  const from = (page - 1) * limit;
  return { from, to: from + limit - 1 };
}

export function toErrorMessage(err: unknown, fallbackMessage = 'Terjadi kesalahan'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallbackMessage;
}

export async function runPayrollQuery<T>(
  operation: () => Promise<{ data: T | null; error: Error | null }>,
  options?: { isMutation?: boolean; fallbackMessage?: string },
): Promise<PayrollResult<T>> {
  try {
    return await safeQuery(operation, { isMutation: options?.isMutation });
  } catch (err) {
    return {
      data: null,
      error: { message: toErrorMessage(err, options?.fallbackMessage) },
    };
  }
}

export async function runPayrollRpc<T>(
  fn: () => PromiseLike<{ data: unknown; error: unknown }>,
  options?: { isMutation?: boolean; fallbackMessage?: string },
): Promise<PayrollResult<T>> {
  return runPayrollQuery<T>(
    async () => {
      const res = await fn();
      if (res.error) throw res.error;
      return { data: res.data as T, error: null };
    },
    options,
  );
}

export async function runPayrollPaginatedQuery<T>(
  buildQuery: () => PromiseLike<{ data: unknown; count: number | null; error: unknown }>,
  fallbackMessage = 'Terjadi kesalahan',
): Promise<{ data: T[] | null; total: number; error: { message: string } | null }> {
  const result = await runPayrollQuery<PaginatedList<T>>(
    async () => {
      const res = await buildQuery();
      return {
        data: { items: (res.data as T[]) || [], total: res.count || 0 },
        error: res.error as Error | null,
      };
    },
    { fallbackMessage },
  );

  if (result.error && !result.data) {
    return { data: null, total: 0, error: { message: result.error.message } };
  }
  return {
    data: result.data?.items || [],
    total: result.data?.total || 0,
    error: result.error ? { message: result.error.message } : null,
  };
}

export async function countExactRows(
  table: 'kehadiran' | 'payroll_mutasi' | 'banding_absen',
  filters: Record<string, string>,
  client?: any,
): Promise<{ count: number; error: Error | null }> {
  try {
    const sb = client || supabase;
    let query = sb.from(table).select('*', { count: 'exact', head: true });
    for (const [column, value] of Object.entries(filters)) {
      query = query.eq(column, value);
    }
    const { count, error } = await query;
    if (error) return { count: 0, error: error as Error };
    return { count: count || 0, error: null };
  } catch (err) {
    return { count: 0, error: err as Error };
  }
}

export function applyDateRange<Q extends { gte: (col: string, val: string) => Q; lte: (col: string, val: string) => Q }>(
  query: Q,
  startDate?: string,
  endDate?: string,
  column = 'tanggal',
): Q {
  let next = query;
  if (startDate) next = next.gte(column, startDate);
  if (endDate) next = next.lte(column, endDate);
  return next;
}

export async function findProfileIdsByName(
  search?: string,
  client: typeof supabase = supabase,
): Promise<string[] | null> {
  const trimmed = search?.trim();
  if (!trimmed) return null;
  const { data: matchedProfiles } = await client
    .from('profiles')
    .select('id')
    .ilike('nama', `%${trimmed}%`);
  return matchedProfiles ? matchedProfiles.map((p) => p.id) : [];
}

export async function fetchProfileNameMap(
  userIds: string[],
  client: typeof supabase = supabase,
  fallbackName?: string,
): Promise<Record<string, ProfileSummary>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const { data: profiles } = await client
    .from('profiles')
    .select('id, nama')
    .in('id', uniqueIds);

  if (!profiles) return {};
  return profiles.reduce<Record<string, ProfileSummary>>((acc, profile) => {
    acc[profile.id] = { nama: profile.nama || fallbackName || '' };
    return acc;
  }, {});
}

export async function hydrateProfilesFallback<
  T extends { user_id: string; profiles?: ProfileSummary | null },
>(rows: T[], client: typeof supabase = supabase): Promise<T[]> {
  if (rows.length === 0 || rows[0].profiles) return rows;
  const profileMap = await fetchProfileNameMap(
    rows.map((row) => row.user_id),
    client,
  );
  if (Object.keys(profileMap).length === 0) return rows;
  return rows.map((row) => ({
    ...row,
    profiles: profileMap[row.user_id] || null,
  }));
}

export async function executeCashierDisbursement(
  mutasiId: string,
  shiftId: string,
  gudangId?: string | null,
  client: typeof supabase = supabase,
) {
  return (client.rpc as any)('disburse_payroll_via_cashier', {
    p_mutasi_id: mutasiId,
    p_shift_id: shiftId,
    p_gudang_id: gudangId || null,
  }) as Promise<{ data: unknown; error: { message?: string } | null }>;
}

export async function insertAndOptionallyDisburseMutasi(
  payload: Record<string, unknown>,
  shouldDisburseViaCashier: boolean,
  options: CashierDisburseOptions | undefined,
  errorFallback: string,
) {
  if (shouldDisburseViaCashier && !options?.shiftId) {
    throw new Error(CASHIER_SHIFT_REQUIRED_MESSAGE);
  }

  const insertPayload = {
    ...payload,
    status: shouldDisburseViaCashier ? 'pending' : payload.status,
  };

  const { data, error } = await supabase
    .from('payroll_mutasi')
    .insert(insertPayload as never)
    .select()
    .single();

  if (error) throw error;

  if (shouldDisburseViaCashier && data?.id && options?.shiftId) {
    const { error: rpcErr } = await executeCashierDisbursement(
      data.id,
      options.shiftId,
      options.gudangId,
    );
    if (rpcErr) {
      await supabase.from('payroll_mutasi').delete().eq('id', data.id);
      throw new Error(rpcErr.message || errorFallback);
    }
    (data as { status: string }).status = 'disetujui';
  }

  return data;
}
