import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  replaceMock,
  pushMock,
  searchParamsState,
  authState,
  getAllBalancesMock,
  prosesKalkulasiMock,
  getPeriodeSlipStatsMock,
  getTutupBukuPreviewMock,
} = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  pushMock: vi.fn(),
  searchParamsState: { current: new URLSearchParams() },
  authState: {
    initialized: true,
    roles: ['admin'] as string[],
  },
  getAllBalancesMock: vi.fn(),
  prosesKalkulasiMock: vi.fn(),
  getPeriodeSlipStatsMock: vi.fn(),
  getTutupBukuPreviewMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  usePathname: () => '/admin/payroll/gaji',
  useSearchParams: () => searchParamsState.current,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    return function MockPullToRefresh({ children }: { children: React.ReactNode }) {
      return <div>{children}</div>;
    };
  },
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), loading: vi.fn() },
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({
      initialized: authState.initialized,
      profile: { id: 'u-1', roles: authState.roles },
      isAdmin: () => authState.roles.includes('admin'),
      hasAnyRole: (targets: string[]) => targets.some((r) => authState.roles.includes(r)),
    }),
}));

vi.mock('@/lib/hooks/useRealtimeQuery', () => ({
  useRealtimeQuery: vi.fn(),
}));

vi.mock('@/components/ui/Portal', () => ({
  Portal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/hooks/useBodyScrollLock', () => ({
  useBodyScrollLock: () => {},
}));

vi.mock('@/lib/hooks/useFocusTrap', () => ({
  useFocusTrap: () => React.createRef<HTMLDivElement>(),
}));

vi.mock('@/lib/api/payroll', () => ({
  mutasiApi: {
    getAllBalances: getAllBalancesMock,
  },
  gajiApi: {
    prosesKalkulasi: prosesKalkulasiMock,
    getPeriodeSlipStats: getPeriodeSlipStatsMock,
    getTutupBukuPreview: getTutupBukuPreviewMock,
  },
}));

import AdminGajiDashboard from './AdminGajiClient';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('AdminGajiDashboard (Penggajian & Saldo)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsState.current = new URLSearchParams();
    authState.initialized = true;
    authState.roles = ['admin'];
    getAllBalancesMock.mockResolvedValue({
      data: [
        {
          id: 'emp-1',
          nama: 'Siti Aminah',
          jabatan: 'Kasir',
          avatar_url: 'https://lh3.googleusercontent.com/external-avatar.png',
          status_karyawan: 'aktif',
          is_karyawan: true,
          total_saldo: 500000,
          pending_count: 2,
        },
        {
          id: 'emp-2',
          nama: 'Budi Santoso',
          jabatan: 'Staf Gudang',
          avatar_url: null,
          status_karyawan: 'nonaktif',
          is_karyawan: true,
          total_saldo: -100000,
          pending_count: 0,
        },
        {
          id: 'emp-3',
          nama: 'Andi Wijaya',
          jabatan: 'Staff',
          avatar_url: null,
          status_karyawan: 'aktif',
          is_karyawan: true,
          total_saldo: 0,
          pending_count: 0,
        },
      ],
      total: 3,
      globalTotalDompet: 2500000,
      globalTotalKasbon: 350000,
      globalPendingCount: 2,
    });
    getPeriodeSlipStatsMock.mockResolvedValue({
      periode: '2026-11',
      totalSlips: 5,
      draftCount: 2,
      dibayarCount: 3,
      totalGajiBersih: 12000000,
    });
    getTutupBukuPreviewMock.mockResolvedValue({
      periode: '2026-12',
      totalKaryawanAktif: 3,
      akanDiprosesCount: 2,
      sudahDibayarAktifCount: 1,
      slipDibayarTotalCount: 1,
      draftExistingCount: 1,
      bulananAkanDiprosesCount: 1,
      harianAkanDiprosesCount: 1,
      estimasiTotalGajiBersih: 4500000,
      estimasiKreditGajiBulanan: 3000000,
      blockers: [],
    });
  });

  it('blocks unauthorized roles with Akses Ditolak without querying balances or slip stats', () => {
    authState.roles = ['kasir'];
    renderWithQuery(<AdminGajiDashboard />);

    expect(screen.getByText('Akses Ditolak')).toBeInTheDocument();
    expect(getAllBalancesMock).not.toHaveBeenCalled();
    expect(getPeriodeSlipStatsMock).not.toHaveBeenCalled();
  });

  it('renders Net Kewajiban, global KPIs, slip strip, dual-action pending banner, 3-state saldo, and smart KPI toggle', async () => {
    renderWithQuery(<AdminGajiDashboard />);

    expect(screen.getByRole('heading', { name: /Penggajian & Saldo/i })).toBeInTheDocument();

    await waitFor(() => {
      // Net: 2.500.000 - 350.000 = 2.150.000
      expect(screen.getAllByText('Rp 2.150.000').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Rp 2.500.000').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Rp 350.000').length).toBeGreaterThan(0);
    });

    // Slip status strip
    expect(screen.getByText('3 Dibayar')).toBeInTheDocument();
    expect(screen.getByText('2 Draft')).toBeInTheDocument();

    // Dual action pending banner
    expect(screen.getByText(/menunggu persetujuan/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Approval Kasbon/i })).toHaveAttribute(
      'href',
      '/admin/payroll/kasbon?status=pending',
    );
    expect(screen.getByRole('button', { name: /Saring di sini/i })).toBeInTheDocument();

    // 3-status saldo labels (Dompet / Kasbon / Lunas)
    expect(screen.getAllByText('Lunas').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2 pending').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Nonaktif').length).toBeGreaterThan(0);

    // Accessible link & safe avatar fallback
    const sitiLinks = screen.getAllByRole('link', { name: /Siti Aminah/i });
    expect(sitiLinks[0]).toHaveAttribute('href', '/admin/payroll/gaji/emp-1');
    expect(screen.queryByRole('img', { name: 'Siti Aminah' })).not.toBeInTheDocument();

    // Result count aria-live status
    expect(screen.getByText(/Menampilkan/i)).toHaveTextContent(/3.*dari.*3.*karyawan/i);

    // Clicking Total Dompet KPI toggles both filter and smart sort
    const dompetBtns = screen.getAllByRole('button', { name: /Total Dompet/i });
    fireEvent.click(dompetBtns[0]);
    expect(replaceMock).toHaveBeenCalledWith(
      '/admin/payroll/gaji?filter=dompet&sort=saldo_desc&page=1',
      { scroll: false },
    );

    // Clicking Total Kasbon KPI toggles filter=kasbon & sort=saldo_asc
    const kasbonBtns = screen.getAllByRole('button', { name: /Total Kasbon/i });
    fireEvent.click(kasbonBtns[0]);
    expect(replaceMock).toHaveBeenCalledWith(
      '/admin/payroll/gaji?filter=kasbon&sort=saldo_asc&page=1',
      { scroll: false },
    );
  });

  it('renders error state with retry button when query fails', async () => {
    getAllBalancesMock.mockRejectedValueOnce(new Error('Network down'));
    renderWithQuery(<AdminGajiDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Gagal memuat data Penggajian & Saldo')).toBeInTheDocument();
      expect(screen.getByText('Network down')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));
    await waitFor(() => {
      expect(getAllBalancesMock).toHaveBeenCalledTimes(2);
    });
  });

  it('shows Reset Filter button when empty state occurs with active filter', async () => {
    searchParamsState.current = new URLSearchParams('filter=kasbon');
    getAllBalancesMock.mockResolvedValueOnce({
      data: [],
      total: 0,
      globalTotalDompet: 2500000,
      globalTotalKasbon: 0,
      globalPendingCount: 0,
    });

    renderWithQuery(<AdminGajiDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Tidak ada data karyawan ditemukan.')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Reset Filter/i }));
    expect(replaceMock).toHaveBeenCalledWith('/admin/payroll/gaji?page=1', { scroll: false });
  });

  it('shows Indonesian warning, live impact preview, and disables confirm when blocker exists in Tutup Buku Gaji modal', async () => {
    getTutupBukuPreviewMock.mockResolvedValue({
      periode: '2026-12',
      totalKaryawanAktif: 3,
      akanDiprosesCount: 2,
      sudahDibayarAktifCount: 1,
      slipDibayarTotalCount: 1,
      draftExistingCount: 0,
      bulananAkanDiprosesCount: 1,
      harianAkanDiprosesCount: 1,
      estimasiTotalGajiBersih: 2500000,
      estimasiKreditGajiBulanan: 1800000,
      blockers: [
        {
          userId: 'emp-2',
          nama: 'Budi Santoso',
          reason: 'gaji_bersih_negatif',
          amount: -150000,
        },
      ],
    });

    renderWithQuery(<AdminGajiDashboard />);

    await waitFor(() => {
      expect(screen.getAllByText('Siti Aminah').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Tutup Buku Gaji/i }));

    await waitFor(() => {
      expect(getTutupBukuPreviewMock).toHaveBeenCalled();
      expect(screen.getByText(/Akan Diproses/i)).toBeInTheDocument();
      expect(screen.getByText(/kendala data/i)).toBeInTheDocument();
    });

    const initialAlerts = screen.getAllByRole('alert');
    expect(
      initialAlerts.some(
        (el) =>
          el.textContent?.includes('Budi Santoso') &&
          /gaji bersih minus/i.test(el.textContent || ''),
      ),
    ).toBe(true);
    expect(screen.getByRole('button', { name: /Ya, Proses Gaji/i })).toBeDisabled();

    // Open MonthPicker popover and pick current month to confirm Indonesian alert
    fireEvent.click(screen.getByRole('button', { name: /Pilih Periode Bulan/i }));
    const now = new Date();
    const fullMonths = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ];
    const currentMonthLabel = `${fullMonths[now.getMonth()]} ${now.getFullYear()}`;
    fireEvent.click(screen.getByRole('button', { name: currentMonthLabel }));

    const alerts = screen.getAllByRole('alert');
    expect(
      alerts.some(
        (el) =>
          el.textContent?.includes(currentMonthLabel) &&
          /bulan berjalan atau mendatang/i.test(el.textContent),
      ),
    ).toBe(true);
  });

  it('disables confirm when all active employees are already paid', async () => {
    getTutupBukuPreviewMock.mockResolvedValue({
      periode: '2026-12',
      totalKaryawanAktif: 3,
      akanDiprosesCount: 0,
      sudahDibayarAktifCount: 3,
      slipDibayarTotalCount: 3,
      draftExistingCount: 0,
      bulananAkanDiprosesCount: 0,
      harianAkanDiprosesCount: 0,
      estimasiTotalGajiBersih: 0,
      estimasiKreditGajiBulanan: 0,
      blockers: [],
    });

    renderWithQuery(<AdminGajiDashboard />);

    await waitFor(() => {
      expect(screen.getAllByText('Siti Aminah').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /Tutup Buku Gaji/i }));

    await waitFor(() => {
      expect(screen.getByText(/sudah berstatus dibayar/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Ya, Proses Gaji/i })).toBeDisabled();
  });
});
