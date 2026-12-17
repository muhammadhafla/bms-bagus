import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AnalyticsPage from './page';

const mockAuthState = vi.hoisted(() => ({
  initialized: true,
  profileLoading: false,
  profile: { id: 'u-1', roles: ['admin'] } as { id: string; roles: string[] } | null,
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      initialized: mockAuthState.initialized,
      profileLoading: mockAuthState.profileLoading,
      profile: mockAuthState.profile,
      isAdmin: () => !!mockAuthState.profile?.roles.includes('admin'),
      hasAnyRole: (roles: string[]) => {
        const userRoles = mockAuthState.profile?.roles || [];
        if (userRoles.includes('admin')) return true;
        return roles.some((r) => userRoles.includes(r));
      },
    }),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/analytics',
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    return function MockDynamic({ children }: { children?: React.ReactNode }) {
      return <>{children}</>;
    };
  },
}));

vi.mock('@/lib/api', () => ({
  analyticsApi: {
    getDashboardSummary: vi.fn().mockResolvedValue({ data: null, error: null }),
  },
  kategoriApi: {
    getAll: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

vi.mock('@/lib/api/warehouse', () => ({
  gudangApi: {
    getAll: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

vi.mock('@/components/analytics/AlertThresholdPopover', () => ({
  AlertThresholdPopover: () => <div />,
}));
vi.mock('@/components/analytics/ActionableInsightsBanner', () => ({
  ActionableInsightsBanner: () => <div />,
}));
vi.mock('@/components/analytics/ShareAnalyticsMenu', () => ({
  ShareAnalyticsMenu: () => <div />,
}));
vi.mock('@/components/analytics/ExecutivePrintReport', () => ({
  ExecutivePrintReport: () => <div />,
}));
vi.mock('@/components/analytics/ReportState', () => ({
  ReportState: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

function renderAnalyticsPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AnalyticsPage />
    </QueryClientProvider>,
  );
}

describe('AnalyticsPage auth guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-1', roles: ['admin'] };
  });

  it('shows loading spinner before auth initializes without flashing Akses Ditolak', () => {
    mockAuthState.initialized = false;
    mockAuthState.profile = null;

    renderAnalyticsPage();

    expect(screen.getByText('Memeriksa hak akses...')).toBeInTheDocument();
    expect(screen.queryByText('Akses Ditolak')).not.toBeInTheDocument();
  });

  it('shows loading spinner while initialized=true and profile is still loading', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = true;
    mockAuthState.profile = null;

    renderAnalyticsPage();

    expect(screen.getByText('Memeriksa hak akses...')).toBeInTheDocument();
    expect(screen.queryByText('Akses Ditolak')).not.toBeInTheDocument();
  });

  it('shows Akses Ditolak for unauthorized role such as kasir', () => {
    mockAuthState.profile = { id: 'u-2', roles: ['kasir'] };

    renderAnalyticsPage();

    expect(screen.getByText('Akses Ditolak')).toBeInTheDocument();
  });

  it('renders Analisis & Laporan for admin and finance roles', () => {
    mockAuthState.profile = { id: 'u-3', roles: ['finance'] };

    renderAnalyticsPage();

    expect(screen.getByRole('heading', { name: 'Analisis & Laporan' })).toBeInTheDocument();
    expect(screen.queryByText('Akses Ditolak')).not.toBeInTheDocument();
  });
});
