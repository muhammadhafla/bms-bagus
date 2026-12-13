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

describe('AdminGajiDashboard (Dashboard Keuangan)', () => {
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
      ],
      total: 2,
      globalTotalDompet: 2500000,
      globalTotalKasbon: 350000,
      globalPendingCount: 2,
    });
  });

  it('blocks unauthorized roles with Akses Ditolak without querying balances', () => {
    authState.roles = ['kasir'];
    renderWithQuery(<AdminGajiDashboard />);

    expect(screen.getByText('Akses Ditolak')).toBeInTheDocument();
    expect(getAllBalancesMock).not.toHaveBeenCalled();
  });

  it('renders global KPI totals, pending banner, accessible links, and safe avatar fallback', async () => {
    renderWithQuery(<AdminGajiDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Rp 2.500.000')).toBeInTheDocument();
      expect(screen.getByText('Rp 350.000')).toBeInTheDocument();
    });

    expect(screen.getByText(/menunggu persetujuan/i)).toBeInTheDocument();
    expect(screen.getByText('2 pending')).toBeInTheDocument();
    expect(screen.getByText('Nonaktif')).toBeInTheDocument();

    const sitiLink = screen.getByRole('link', { name: /Siti Aminah/i });
    expect(sitiLink).toHaveAttribute('href', '/admin/payroll/gaji/emp-1');

    // External avatar host must fall back to initial letter instead of rendering <img>
    expect(screen.queryByRole('img', { name: 'Siti Aminah' })).not.toBeInTheDocument();

    // Clicking KPI card toggles filter in URL
    fireEvent.click(screen.getByRole('button', { name: /Total Dompet/i }));
    expect(replaceMock).toHaveBeenCalledWith('/admin/payroll/gaji?filter=dompet&page=1', {
      scroll: false,
    });
  });

  it('renders error state with retry button when query fails', async () => {
    getAllBalancesMock.mockRejectedValueOnce(new Error('Network down'));
    renderWithQuery(<AdminGajiDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Gagal memuat data Dashboard Keuangan')).toBeInTheDocument();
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

  it('warns in Tutup Buku Gaji modal when selecting ongoing/current month', async () => {
    renderWithQuery(<AdminGajiDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Siti Aminah')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Tutup Buku Gaji/i }));

    // Open MonthPicker popover and pick current month (in case day <= 10 defaults to previous month)
    fireEvent.click(screen.getByRole('button', { name: /Pilih Periode Bulan/i }));
    const now = new Date();
    const fullMonths = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ];
    const currentMonthLabel = `${fullMonths[now.getMonth()]} ${now.getFullYear()}`;
    fireEvent.click(screen.getByRole('button', { name: currentMonthLabel }));

    expect(screen.getByRole('alert')).toHaveTextContent(/bulan berjalan atau mendatang/i);
  });
});
