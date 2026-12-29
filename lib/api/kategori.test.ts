import { describe, it, expect, vi, beforeEach } from 'vitest';

const supabaseMock = vi.hoisted(() => {
  const queryState = {
    table: '',
    ilikeArgs: null as null | [string, string],
    rpcArgs: null as null | [string, Record<string, unknown>],
    result: { data: null as unknown, error: null as unknown },
  };
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    ilike: vi.fn((col: string, pat: string) => {
      queryState.ilikeArgs = [col, pat];
      return chain;
    }),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(() => Promise.resolve(queryState.result)),
    single: vi.fn(() => Promise.resolve(queryState.result)),
  };
  return {
    queryState,
    from: vi.fn((table: string) => {
      queryState.table = table;
      return chain;
    }),
    rpc: vi.fn((fn: string, args: Record<string, unknown>) => {
      queryState.rpcArgs = [fn, args];
      return chain;
    }),
  };
});

vi.mock('./client', () => ({
  supabase: {
    from: supabaseMock.from,
    rpc: supabaseMock.rpc,
  },
}));

import { kategoriApi, resolveDefaultKategori, type Kategori } from './kategori';

describe('resolveDefaultKategori', () => {
  it('returns null for empty, null, or undefined lists', () => {
    expect(resolveDefaultKategori(null)).toBeNull();
    expect(resolveDefaultKategori(undefined)).toBeNull();
    expect(resolveDefaultKategori([])).toBeNull();
  });

  it('never falls back to "umum" name or first element when no row has is_default=true', () => {
    const list: Kategori[] = [
      { id: '1', nama: 'umum', is_default: false, created_at: null },
      { id: '2', nama: 'Umum', is_default: false, created_at: null },
      { id: '3', nama: 'Alat Tulis', is_default: false, created_at: null },
    ];
    expect(resolveDefaultKategori(list)).toBeNull();
  });

  it('returns the row explicitly marked with is_default=true', () => {
    const list: Kategori[] = [
      { id: '1', nama: 'umum', is_default: false, created_at: null },
      { id: '2', nama: 'Alat Tulis', is_default: true, created_at: null },
    ];
    expect(resolveDefaultKategori(list)).toEqual(list[1]);
  });
});

describe('kategoriApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMock.queryState.ilikeArgs = null;
    supabaseMock.queryState.rpcArgs = null;
    supabaseMock.queryState.result = { data: null, error: null };
  });

  it('escapes SQL wildcards and trims input in getByName', async () => {
    supabaseMock.queryState.result = {
      data: { id: 'k-1', nama: 'Diskon 50%_Promo\\A', is_default: false, created_at: null },
      error: null,
    };
    const res = await kategoriApi.getByName('  Diskon 50%_Promo\\A  ');
    expect(res.data?.id).toBe('k-1');
    expect(supabaseMock.queryState.ilikeArgs).toEqual(['nama', 'Diskon 50\\%\\_Promo\\\\A']);
  });

  it('returns null without hitting DB for blank name in getByName', async () => {
    const res = await kategoriApi.getByName('   ');
    expect(res).toEqual({ data: null, error: null });
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('calls set_default_kategori RPC with p_kategori_id', async () => {
    supabaseMock.queryState.result = {
      data: { id: 'k-2', nama: 'ATK', is_default: true, created_at: null },
      error: null,
    };
    const res = await kategoriApi.setDefault('k-2');
    expect(res.data?.is_default).toBe(true);
    expect(supabaseMock.queryState.rpcArgs).toEqual([
      'set_default_kategori',
      { p_kategori_id: 'k-2' },
    ]);
  });
});
