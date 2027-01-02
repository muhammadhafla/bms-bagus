import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WaBridgeClient from './WaBridgeClient';

const mockAuthState = vi.hoisted(() => ({
  initialized: true,
  profileLoading: true,
  user: { id: 'u-1' } as { id: string } | null,
  profile: null as { id: string; roles: string[] } | null,
}));

const useWaBridgeMock = vi.fn(() => ({
  status: null,
  settings: null,
  outboxItems: [],
  outboxTotal: 0,
  gudangList: [],
  filter: {},
  setFilter: vi.fn(),
  isLoading: false,
  isActionLoading: false,
  isBridgeOnline: false,
  qrSecondsRemaining: 0,
  resetSession: vi.fn(),
  logoutSession: vi.fn(),
  sendTestMessage: vi.fn(),
  retryMessage: vi.fn(),
  cancelMessage: vi.fn(),
  updateSettings: vi.fn(),
  resetInactivityDate: vi.fn(),
  refreshAll: vi.fn(),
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
      hasAnyRole: (roles: string[]) => {
        const userRoles = mockAuthState.profile?.roles || [];
        if (userRoles.includes('admin')) return true;
        return roles.some((r) => userRoles.includes(r));
      },
    }),
}));

vi.mock('@/lib/hooks/useWaBridge', () => ({
  useWaBridge: () => useWaBridgeMock(),
}));

vi.mock('@/components/ui', async () => {
  const actual = await vi.importActual<typeof import('@/components/ui')>('@/components/ui');
  return {
    ...actual,
    useConfirm: () => vi.fn(),
  };
});

vi.mock('@/components/admin/wa-bridge/BridgeStatusHeader', () => ({
  BridgeStatusHeader: () => <div>Bridge Status Header</div>,
}));
vi.mock('@/components/admin/wa-bridge/QrScanCard', () => ({
  QrScanCard: () => null,
}));
vi.mock('@/components/admin/wa-bridge/QueueStatsCard', () => ({
  QueueStatsCard: () => null,
}));
vi.mock('@/components/admin/wa-bridge/PromoFooterCard', () => ({
  PromoFooterCard: () => null,
}));
vi.mock('@/components/admin/wa-bridge/InactivityReminderCard', () => ({
  InactivityReminderCard: () => null,
}));
vi.mock('@/components/admin/wa-bridge/MultiBranchOutboxTable', () => ({
  MultiBranchOutboxTable: () => <div>Outbox Table</div>,
}));
vi.mock('@/components/admin/wa-bridge/TestMessageModal', () => ({
  TestMessageModal: () => null,
}));

describe('WaBridgeClient RBAC guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = true;
    mockAuthState.user = { id: 'u-1' };
    mockAuthState.profile = null;
  });

  it('does not call useWaBridge or show Akses Dibatasi while profile is loading, then unlocks for admin', () => {
    const { rerender } = render(<WaBridgeClient />);
    expect(useWaBridgeMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Akses Dibatasi')).not.toBeInTheDocument();

    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-1', roles: ['admin'] };
    rerender(<WaBridgeClient />);

    expect(useWaBridgeMock).toHaveBeenCalled();
    expect(screen.getByText('Bridge Status Header')).toBeInTheDocument();
  });

  it('shows Akses Dibatasi for non-admin without calling useWaBridge', () => {
    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-2', roles: ['kasir'] };
    render(<WaBridgeClient />);

    expect(screen.getByText('Akses Dibatasi')).toBeInTheDocument();
    expect(useWaBridgeMock).not.toHaveBeenCalled();
  });
});
