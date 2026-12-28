import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AdminSetupPage from './page';
import type { OnboardingStatusResponse } from '@/lib/onboarding/types';

const { useOnboardingStatusMock, refetchMock, isAdminMock, profileMock } = vi.hoisted(() => ({
  useOnboardingStatusMock: vi.fn(),
  refetchMock: vi.fn(),
  isAdminMock: vi.fn(),
  profileMock: vi.fn(),
}));

vi.mock('@/lib/hooks/useOnboardingStatus', () => ({
  useOnboardingStatus: useOnboardingStatusMock,
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      profile: profileMock(),
      initialized: true,
      profileLoading: false,
      isAdmin: isAdminMock,
      hasAnyRole: () => false,
    }),
}));

const MOCK_RESPONSE: OnboardingStatusResponse = {
  checkedAt: '2026-12-28T12:00:00.000Z',
  summary: {
    requiredCompleted: 3,
    requiredTotal: 4,
    recommendedCompleted: 1,
    recommendedTotal: 2,
    optionalCompleted: 0,
    optionalTotal: 1,
    isReadyForOperations: false,
  },
  items: [
    {
      id: 'default_gudang',
      tier: 'required',
      title: 'Master Gudang Utama',
      description: 'Wajib memiliki tepat 1 gudang default.',
      status: 'missing',
      summary: 'Belum ada gudang aktif.',
      href: '/warehouse/master',
      actionLabel: 'Atur',
    },
    {
      id: 'templates',
      tier: 'recommended',
      title: 'Template Struk & Label',
      description: 'Ketersediaan template cetak aktif.',
      status: 'partial',
      summary: '1/2 jenis template memiliki versi aktif.',
      subItems: [
        {
          key: 'receipt_templates',
          label: 'Template Struk Penjualan',
          ready: true,
          detail: '1 aktif (dikelola di POS Desktop / Database)',
        },
        {
          key: 'label_templates',
          label: 'Template Label Harga',
          ready: false,
          detail: 'Belum ada template aktif',
          href: '/master/label-templates',
          actionLabel: 'Atur Label',
        },
      ],
    },
    {
      id: 'system_config',
      tier: 'optional',
      title: 'Konfigurasi & Secret Sistem',
      description: 'Status boolean tanpa ekspos value.',
      status: 'missing',
      summary: '0/1 konfigurasi terisi.',
      subItems: [
        {
          key: 'gemini_api_key',
          label: 'Gemini API Key OCR (gemini_api_key)',
          ready: false,
          detail: 'Belum diisi',
          href: '/admin/ocr-settings',
          actionLabel: 'Atur OCR',
        },
      ],
    },
  ],
};

describe('/admin/setup page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isAdminMock.mockReturnValue(true);
    profileMock.mockReturnValue({ id: 'admin-1', roles: ['admin'] });
    refetchMock.mockResolvedValue(undefined);
    useOnboardingStatusMock.mockReturnValue({
      data: MOCK_RESPONSE,
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: refetchMock,
    });
  });

  it('blocks non-admin users via RoleGuard fallback', () => {
    isAdminMock.mockReturnValue(false);
    profileMock.mockReturnValue({ id: 'kasir-1', roles: ['kasir'] });

    render(<AdminSetupPage />);
    expect(screen.getByText('Akses Khusus Administrator')).toBeInTheDocument();
    expect(screen.queryByText('Setup Awal Environment')).not.toBeInTheDocument();
  });

  it('renders 3 tiers, sub-item links, and triggers refetch on Cek Ulang', () => {
    render(<AdminSetupPage />);

    expect(screen.getByText('Setup Awal Environment')).toBeInTheDocument();
    expect(screen.getByText('Perlu Dilengkapi')).toBeInTheDocument();
    expect(screen.getByText('3/4')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByText('0/1')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Atur' })).toHaveAttribute('href', '/warehouse/master');
    expect(screen.getByRole('link', { name: 'Atur Label' })).toHaveAttribute(
      'href',
      '/master/label-templates',
    );
    expect(screen.getByRole('link', { name: 'Atur OCR' })).toHaveAttribute(
      'href',
      '/admin/ocr-settings',
    );

    fireEvent.click(screen.getByRole('button', { name: /Cek Ulang/i }));
    expect(refetchMock).toHaveBeenCalledTimes(1);
    expect(useOnboardingStatusMock).toHaveBeenCalledWith({ refetchOnWindowFocus: true });
  });
});
