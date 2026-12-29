import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { FloatingOnboardingChecklist } from './FloatingOnboardingChecklist';
import {
  ONBOARDING_BANNER_TTL_MS,
  getOnboardingAutoExpandedSessionKey,
  getOnboardingDismissedStorageKey,
  getOnboardingReadyStorageKey,
  markOnboardingAutoExpandedInSession,
  setOnboardingReadyCache,
  type OnboardingStatusResponse,
} from '@/lib/onboarding/types';

const {
  useIsAdminMock,
  useOnboardingStatusMock,
  usePathnameMock,
  toastSuccessMock,
} = vi.hoisted(() => ({
  useIsAdminMock: vi.fn(),
  useOnboardingStatusMock: vi.fn(),
  usePathnameMock: vi.fn(),
  toastSuccessMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: usePathnameMock,
}));

vi.mock('sonner', () => ({
  toast: {
    success: toastSuccessMock,
  },
}));

vi.mock('@/lib/auth', () => ({
  useIsAdmin: useIsAdminMock,
}));

vi.mock('@/lib/hooks/useOnboardingStatus', () => ({
  useOnboardingStatus: useOnboardingStatusMock,
}));

function makeResponse(completed: number): OnboardingStatusResponse {
  const ready = completed === 4;
  return {
    checkedAt: '2026-12-28T13:00:00.000Z',
    summary: {
      requiredCompleted: completed,
      requiredTotal: 4,
      recommendedCompleted: 0,
      recommendedTotal: 5,
      optionalCompleted: 0,
      optionalTotal: 3,
      isReadyForOperations: ready,
    },
    items: [
      {
        id: 'admin_username',
        tier: 'required',
        title: 'Username Akun Admin',
        description: 'desc',
        status: completed >= 1 ? 'ready' : 'missing',
        summary: completed >= 1 ? '1/1' : '0/1',
        href: '/users',
      },
      {
        id: 'default_gudang',
        tier: 'required',
        title: 'Master Gudang Utama',
        description: 'desc',
        status: completed >= 2 ? 'ready' : 'missing',
        summary: completed >= 2 ? '1 default' : '0 gudang',
        href: '/warehouse/master',
      },
      {
        id: 'kategori',
        tier: 'required',
        title: 'Kategori Barang',
        description: 'desc',
        status: completed >= 3 ? 'ready' : 'missing',
        summary: completed >= 3 ? '1 kategori' : '0 kategori',
        href: '/inventory/kategori',
      },
      {
        id: 'supplier',
        tier: 'required',
        title: 'Data Supplier',
        description: 'desc',
        status: completed >= 4 ? 'ready' : 'missing',
        summary: completed >= 4 ? '1 supplier' : '0 supplier',
        href: '/purchasing/supplier',
      },
    ],
  };
}

describe('FloatingOnboardingChecklist', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    useIsAdminMock.mockReturnValue(true);
    usePathnameMock.mockReturnValue('/dashboard');
    useOnboardingStatusMock.mockReturnValue({
      data: makeResponse(2),
      isLoading: false,
      isError: false,
    });
  });

  it('hides widget and disables fetch for non-admin users', () => {
    useIsAdminMock.mockReturnValue(false);

    const { container } = render(<FloatingOnboardingChecklist />);
    expect(container.firstChild).toBeNull();
    expect(useOnboardingStatusMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false, refetchOnWindowFocus: false }),
    );
  });

  it('hides widget on /admin/setup and /help routes', () => {
    usePathnameMock.mockReturnValue('/admin/setup');
    const { container, rerender } = render(<FloatingOnboardingChecklist />);
    expect(container.firstChild).toBeNull();
    expect(useOnboardingStatusMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );

    usePathnameMock.mockReturnValue('/help/pos');
    rerender(<FloatingOnboardingChecklist />);
    expect(container.firstChild).toBeNull();
  });

  it('auto-expands once per session on first visit and persists sessionStorage flag', () => {
    render(<FloatingOnboardingChecklist />);

    const pill = screen.getByRole('button', { name: /Setup Awal · 2\/4/i });
    expect(pill).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Setup Awal (2/4 Wajib)')).toBeInTheDocument();
    expect(window.sessionStorage.getItem(getOnboardingAutoExpandedSessionKey())).toBe('1');
  });

  it('starts collapsed when sessionStorage already recorded auto-expand, expands on click, and shows "Di sini" on active route', () => {
    markOnboardingAutoExpandedInSession();
    usePathnameMock.mockReturnValue('/inventory/kategori');
    render(<FloatingOnboardingChecklist />);

    const pill = screen.getByRole('button', { name: /Setup Awal · 2\/4/i });
    expect(pill).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(pill);
    expect(pill).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Setup Awal (2/4 Wajib)')).toBeInTheDocument();
    expect(screen.getByText('Username Akun Admin')).toBeInTheDocument();
    expect(screen.getByText('Master Gudang Utama')).toBeInTheDocument();
    expect(screen.getByText('Kategori Barang')).toBeInTheDocument();
    expect(screen.getByText('Data Supplier')).toBeInTheDocument();
    expect(screen.getByText('Di sini')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lihat semua/i })).toHaveAttribute(
      'href',
      '/admin/setup',
    );
  });

  it('auto-collapses panel on route change and closes on Escape key', () => {
    markOnboardingAutoExpandedInSession();
    const { rerender } = render(<FloatingOnboardingChecklist />);
    fireEvent.click(screen.getByRole('button', { name: /Setup Awal · 2\/4/i }));
    expect(screen.getByText('Setup Awal (2/4 Wajib)')).toBeInTheDocument();

    usePathnameMock.mockReturnValue('/purchasing/supplier');
    rerender(<FloatingOnboardingChecklist />);
    expect(screen.queryByText('Setup Awal (2/4 Wajib)')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Setup Awal · 2\/4/i }));
    expect(screen.getByText('Setup Awal (2/4 Wajib)')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Setup Awal (2/4 Wajib)')).not.toBeInTheDocument();
  });

  it('shows progress toast when requiredCompleted increases and auto-hides at 4/4', () => {
    markOnboardingAutoExpandedInSession();
    const { rerender, container } = render(<FloatingOnboardingChecklist />);
    expect(toastSuccessMock).not.toHaveBeenCalled();

    useOnboardingStatusMock.mockReturnValue({
      data: makeResponse(3),
      isLoading: false,
      isError: false,
    });
    rerender(<FloatingOnboardingChecklist />);
    expect(toastSuccessMock).toHaveBeenCalledWith(
      'Setup awal diperbarui: 3/4 item wajib selesai.',
    );
    expect(screen.getByRole('button', { name: /Setup Awal · 3\/4/i })).toBeInTheDocument();

    useOnboardingStatusMock.mockReturnValue({
      data: makeResponse(4),
      isLoading: false,
      isError: false,
    });
    rerender(<FloatingOnboardingChecklist />);
    expect(toastSuccessMock).toHaveBeenCalledWith(
      'Semua setup wajib selesai! Environment siap beroperasi.',
    );
    expect(container.firstChild).toBeNull();
  });

  it('dismisses for 24h via localStorage and wakes back up when ready cache is cleared', () => {
    markOnboardingAutoExpandedInSession();
    window.localStorage.setItem(getOnboardingReadyStorageKey(), String(Date.now()));
    const { container } = render(<FloatingOnboardingChecklist />);
    expect(container.firstChild).toBeNull();

    act(() => {
      setOnboardingReadyCache(false);
    });
    expect(screen.getByRole('button', { name: /Setup Awal · 2\/4/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Setup Awal · 2\/4/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan 24 jam' }));
    expect(container.firstChild).toBeNull();
    expect(Number(window.localStorage.getItem(getOnboardingDismissedStorageKey()))).toBeGreaterThan(
      Date.now() - ONBOARDING_BANNER_TTL_MS,
    );
  });
});
