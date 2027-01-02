import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import LokasiKerjaAdminPage from './page';
import WarehouseMasterPage from '@/app/(main)/warehouse/master/page';
import { lokasiKerjaApi, type LokasiKerja } from '@/lib/api/payroll/lokasi_kerja';
import { gudangApi } from '@/lib/api/warehouse';
import { queryKeys } from '@/lib/queryKeys';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
  },
}));

vi.mock('@/lib/api/payroll/lokasi_kerja', () => ({
  lokasiKerjaApi: {
    getAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('@/lib/api/warehouse', () => ({
  gudangApi: {
    getAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('@/components/role', () => ({
  AdminOnly: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoleGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/ui/Portal', () => ({
  Portal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/hooks/useBodyScrollLock', () => ({
  useBodyScrollLock: () => {},
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}));

vi.mock('@/hooks/useHaptic', () => ({
  useHaptic: () => ({ light: vi.fn(), medium: vi.fn(), heavy: vi.fn() }),
}));

vi.mock('@/lib/hooks/useFocusTrap', () => ({
  useFocusTrap: () => React.createRef<HTMLDivElement>(),
}));

const sampleLocations: LokasiKerja[] = [
  {
    id: 'loc-1',
    nama: 'Toko Pusat',
    latitude: -6.97825,
    longitude: 109.634,
    radius_meter: 100,
    is_active: true,
    created_at: '2026-08-28T00:00:00Z',
    updated_at: '2026-08-28T00:00:00Z',
  },
];

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 5 * 60 * 1000,
      },
      mutations: { retry: false },
    },
  });
}

describe('LokasiKerjaAdminPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lokasiKerjaApi.getAll).mockResolvedValue({
      data: sampleLocations,
      error: null,
    });
    vi.mocked(gudangApi.getAll).mockResolvedValue({
      data: [],
      error: null,
    });
  });

  it('renders locations after visiting WarehouseMasterPage with shared query cache', async () => {
    const queryClient = createTestQueryClient();

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <WarehouseMasterPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(queryClient.getQueryData(queryKeys.payroll.adminLokasiKerja)).toEqual(
        sampleLocations,
      );
    });
    unmount();

    render(
      <QueryClientProvider client={queryClient}>
        <LokasiKerjaAdminPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Toko Pusat').length).toBeGreaterThan(0);
    });
  });

  it('does not crash when cached query data is unexpectedly non-array', async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(queryKeys.payroll.adminLokasiKerja, {
      data: sampleLocations,
      error: null,
    });

    render(
      <QueryClientProvider client={queryClient}>
        <LokasiKerjaAdminPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Lokasi Outlet')).toBeInTheDocument();
      expect(screen.getByText('Belum ada data lokasi outlet.')).toBeInTheDocument();
    });
  });
});
