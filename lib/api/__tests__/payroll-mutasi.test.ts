import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpcMock, fromMock, getUserMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  getUserMock: vi.fn(),
}));

vi.mock('../client', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
    auth: {
      getUser: getUserMock,
    },
  },
}));

import { mutasiApi, toWibRangeStart, toWibRangeEnd } from '../payroll/mutasi';

describe('mutasiApi (Dashboard Keuangan & WIB range)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } });
  });

  it('converts date-only strings to explicit WIB (+07:00) boundaries', () => {
    expect(toWibRangeStart('2026-12-01')).toBe('2026-12-01T00:00:00+07:00');
    expect(toWibRangeEnd('2026-12-31')).toBe('2026-12-31T23:59:59.999+07:00');
    expect(toWibRangeStart('2026-12-01T08:00:00Z')).toBe('2026-12-01T08:00:00Z');
  });

  it('calls get_payroll_balances_dashboard RPC and normalizes numeric/null fields', async () => {
    rpcMock.mockResolvedValue({
      data: {
        items: [
          {
            id: 'emp-1',
            nama: null,
            roles: ['kasir'],
            avatar_url: 'https://abc.supabase.co/storage/v1/object/public/avatars/a.png',
            status_karyawan: 'aktif',
            is_karyawan: true,
            total_saldo: '150000',
            pending_count: '2',
          },
          {
            id: 'emp-2',
            nama: 'Budi',
            roles: ['admin'],
            avatar_url: null,
            status_karyawan: 'nonaktif',
            is_karyawan: true,
            total_saldo: -50000,
            pending_count: 0,
          },
        ],
        total_count: '2',
        global_total_dompet: '150000',
        global_total_kasbon: '50000',
        global_pending_count: '2',
      },
      error: null,
    });

    const res = await mutasiApi.getAllBalances({
      search: '  budi  ',
      filter: 'kasbon',
      sort: 'saldo_asc',
      page: 2,
      limit: 20,
    });

    expect(rpcMock).toHaveBeenCalledWith('get_payroll_balances_dashboard', {
      p_search: 'budi',
      p_filter: 'kasbon',
      p_sort: 'saldo_asc',
      p_page: 2,
      p_limit: 20,
    });

    expect(res).toEqual({
      data: [
        {
          id: 'emp-1',
          nama: 'Tanpa Nama',
          jabatan: 'Kasir',
          avatar_url: 'https://abc.supabase.co/storage/v1/object/public/avatars/a.png',
          status_karyawan: 'aktif',
          is_karyawan: true,
          total_saldo: 150000,
          pending_count: 2,
        },
        {
          id: 'emp-2',
          nama: 'Budi',
          jabatan: 'Admin',
          avatar_url: null,
          status_karyawan: 'nonaktif',
          is_karyawan: true,
          total_saldo: -50000,
          pending_count: 0,
        },
      ],
      total: 2,
      globalTotalDompet: 150000,
      globalTotalKasbon: 50000,
      globalPendingCount: 2,
    });
  });

  it('passes WIB (+07:00) boundaries in getByUserIdByRange and getMyMutasiByRange', async () => {
    const orderMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const lteMock = vi.fn().mockReturnValue({ order: orderMock });
    const gteMock = vi.fn().mockReturnValue({ lte: lteMock });
    const eqMock = vi.fn().mockReturnValue({ gte: gteMock });
    fromMock.mockReturnValue({ select: () => ({ eq: eqMock }) });

    await mutasiApi.getByUserIdByRange('emp-1', '2026-12-01', '2026-12-31');
    expect(gteMock).toHaveBeenCalledWith('tanggal', '2026-12-01T00:00:00+07:00');
    expect(lteMock).toHaveBeenCalledWith('tanggal', '2026-12-31T23:59:59.999+07:00');

    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    fromMock.mockReturnValue({ select: () => ({ eq: eqMock }) });

    await mutasiApi.getMyMutasiByRange('2026-12-01', '2026-12-31');
    expect(gteMock).toHaveBeenCalledWith('tanggal', '2026-12-01T00:00:00+07:00');
    expect(lteMock).toHaveBeenCalledWith('tanggal', '2026-12-31T23:59:59.999+07:00');
  });
});
