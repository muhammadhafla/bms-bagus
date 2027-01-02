import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ShiftsClient } from './ShiftsClient';

const mockAuthState = vi.hoisted(() => ({
  initialized: true,
  profileLoading: true,
  user: { id: 'u-1' } as { id: string } | null,
  profile: null as { id: string; roles: string[] } | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/finance/shifts',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      initialized: mockAuthState.initialized,
      profileLoading: mockAuthState.profileLoading,
      user: mockAuthState.user,
      profile: mockAuthState.profile,
      reloadProfile: vi.fn(),
      isAdmin: () => !!mockAuthState.profile?.roles.includes('admin'),
      isFinance: () => !!mockAuthState.profile?.roles.includes('finance'),
      hasAnyRole: (roles: string[]) => {
        const userRoles = mockAuthState.profile?.roles || [];
        if (userRoles.includes('admin')) return true;
        return roles.some((r) => userRoles.includes(r));
      },
    }),
}));

vi.mock('@/lib/api', () => ({
  shiftsApi: {
    getPaginated: vi.fn().mockResolvedValue({ data: [], total: 0, error: null }),
    getSummary: vi.fn().mockResolvedValue({ data: null, error: null }),
    getKasirOptions: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

vi.mock('@/lib/api/warehouse', () => ({
  gudangApi: {
    getAll: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

vi.mock('react-simple-pull-to-refresh', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('./components/ShiftDetailSlideOver', () => ({
  ShiftDetailSlideOver: () => null,
}));

vi.mock('@/components/dashboard/TransactionModal', () => ({
  TransactionModal: () => null,
}));

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('ShiftsClient RBAC guard', () => {
  beforeEach(() => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = true;
    mockAuthState.user = { id: 'u-1' };
    mockAuthState.profile = null;
  });

  it('shows loading spinner while profile loads, then unlocks when admin profile arrives', async () => {
    const { rerender } = renderWithQuery(<ShiftsClient />);
    expect(screen.getByText('Memverifikasi akses...')).toBeInTheDocument();
    expect(screen.queryByText('Akses Dibatasi')).not.toBeInTheDocument();

    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-1', roles: ['admin'] };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={qc}>
        <ShiftsClient />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Riwayat Tutup Kasir')).toBeInTheDocument();
    expect(screen.queryByText('Akses Dibatasi')).not.toBeInTheDocument();
  });

  it('blocks unauthorized role (kasir) with Akses Dibatasi', () => {
    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-2', roles: ['kasir'] };
    renderWithQuery(<ShiftsClient />);

    expect(screen.getByText('Akses Dibatasi')).toBeInTheDocument();
  });
});
