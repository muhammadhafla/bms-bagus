import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { OnboardingBanner } from './OnboardingBanner';
import {
  ONBOARDING_BANNER_TTL_MS,
  getOnboardingDismissedStorageKey,
  getOnboardingReadyStorageKey,
  type OnboardingStatusResponse,
} from '@/lib/onboarding/types';

const { useIsAdminMock, useOnboardingStatusMock } = vi.hoisted(() => ({
  useIsAdminMock: vi.fn(),
  useOnboardingStatusMock: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  useIsAdmin: useIsAdminMock,
}));

vi.mock('@/lib/hooks/useOnboardingStatus', () => ({
  useOnboardingStatus: useOnboardingStatusMock,
}));

const INCOMPLETE_DATA: OnboardingStatusResponse = {
  checkedAt: '2026-12-28T12:00:00.000Z',
  summary: {
    requiredCompleted: 2,
    requiredTotal: 4,
    recommendedCompleted: 1,
    recommendedTotal: 5,
    optionalCompleted: 0,
    optionalTotal: 3,
    isReadyForOperations: false,
  },
  items: [
    {
      id: 'admin_username',
      tier: 'required',
      title: 'Username Akun Admin',
      description: 'desc',
      status: 'ready',
      summary: '1/1',
      href: '/users',
    },
    {
      id: 'default_gudang',
      tier: 'required',
      title: 'Master Gudang Utama',
      description: 'desc',
      status: 'missing',
      summary: '0 gudang',
      href: '/warehouse/master',
    },
    {
      id: 'kategori',
      tier: 'required',
      title: 'Kategori Barang',
      description: 'desc',
      status: 'ready',
      summary: '2 kategori',
      href: '/inventory/kategori',
    },
    {
      id: 'supplier',
      tier: 'required',
      title: 'Data Supplier',
      description: 'desc',
      status: 'missing',
      summary: '0 supplier',
      href: '/purchasing/supplier',
    },
  ],
};

describe('OnboardingBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useIsAdminMock.mockReturnValue(true);
    useOnboardingStatusMock.mockReturnValue({
      data: INCOMPLETE_DATA,
      isLoading: false,
      isError: false,
    });
  });

  it('hides banner and disables fetch for non-admin users', () => {
    useIsAdminMock.mockReturnValue(false);

    const { container } = render(<OnboardingBanner />);
    expect(container.firstChild).toBeNull();
    expect(useOnboardingStatusMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false, refetchOnWindowFocus: false }),
    );
  });

  it('renders progress and missing required items for admin', () => {
    render(<OnboardingBanner />);

    expect(screen.getByText('Setup Awal Belum Lengkap (2/4 Wajib)')).toBeInTheDocument();
    expect(screen.getByText(/Master Gudang Utama, Data Supplier/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lanjutkan Setup/i })).toHaveAttribute(
      'href',
      '/admin/setup',
    );
  });

  it('hides banner immediately when dismissed and persists scoped localStorage timestamp', () => {
    render(<OnboardingBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Nanti saja' }));

    expect(screen.queryByText(/Setup Awal Belum Lengkap/)).not.toBeInTheDocument();
    const stored = window.localStorage.getItem(getOnboardingDismissedStorageKey());
    expect(Number(stored)).toBeGreaterThan(0);
  });

  it('skips API fetch when banner was dismissed within 24 hours', () => {
    window.localStorage.setItem(getOnboardingDismissedStorageKey(), String(Date.now()));

    const { container } = render(<OnboardingBanner />);
    expect(container.firstChild).toBeNull();
    expect(useOnboardingStatusMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false, refetchOnWindowFocus: false }),
    );
  });

  it('shows banner again after 24 hour dismiss TTL expires', () => {
    const expired = Date.now() - ONBOARDING_BANNER_TTL_MS - 1000;
    window.localStorage.setItem(getOnboardingDismissedStorageKey(), String(expired));

    render(<OnboardingBanner />);
    expect(screen.getByText('Setup Awal Belum Lengkap (2/4 Wajib)')).toBeInTheDocument();
    expect(useOnboardingStatusMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, refetchOnWindowFocus: false }),
    );
  });

  it('skips API fetch when required-ready cache is fresh (< 24h)', () => {
    window.localStorage.setItem(getOnboardingReadyStorageKey(), String(Date.now()));

    const { container } = render(<OnboardingBanner />);
    expect(container.firstChild).toBeNull();
    expect(useOnboardingStatusMock).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false, refetchOnWindowFocus: false }),
    );
  });
});
