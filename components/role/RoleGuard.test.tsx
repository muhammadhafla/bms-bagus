import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RoleGuard } from './RoleGuard';

const reloadProfileMock = vi.fn();

const mockAuthState = vi.hoisted(() => ({
  initialized: true,
  profileLoading: false,
  user: { id: 'u-1' } as { id: string } | null,
  profile: { id: 'u-1', roles: ['admin'] } as { id: string; roles: string[] } | null,
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      initialized: mockAuthState.initialized,
      profileLoading: mockAuthState.profileLoading,
      user: mockAuthState.user,
      profile: mockAuthState.profile,
      reloadProfile: reloadProfileMock,
      isAdmin: () => !!mockAuthState.profile?.roles.includes('admin'),
      hasAnyRole: (roles: string[]) => {
        const userRoles = mockAuthState.profile?.roles || [];
        if (userRoles.includes('admin')) return true;
        return roles.some((r) => userRoles.includes(r));
      },
    }),
}));

describe('RoleGuard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.user = { id: 'u-1' };
    mockAuthState.profile = { id: 'u-1', roles: ['admin'] };
  });

  it('renders loadingFallback while auth is not initialized instead of fallback', () => {
    mockAuthState.initialized = false;
    mockAuthState.profile = null;

    render(
      <RoleGuard
        roles={['admin', 'finance']}
        loadingFallback={<div>Loading Access</div>}
        fallback={<div>Akses Ditolak</div>}
      >
        <div>Protected Content</div>
      </RoleGuard>,
    );

    expect(screen.getByText('Loading Access')).toBeInTheDocument();
    expect(screen.queryByText('Akses Ditolak')).not.toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('renders loadingFallback while initialized=true and profile is still loading', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = true;
    mockAuthState.profile = null;

    render(
      <RoleGuard
        mode="page"
        roles={['admin', 'finance']}
        loadingFallback={<div>Loading Access</div>}
        fallback={<div>Akses Ditolak</div>}
      >
        <div>Protected Content</div>
      </RoleGuard>,
    );

    expect(screen.getByText('Loading Access')).toBeInTheDocument();
    expect(screen.queryByText('Akses Ditolak')).not.toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('renders ProfileLoadErrorCard with retry button in page mode BEFORE custom fallback when user exists but profile failed to load', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.user = { id: 'u-1' };
    mockAuthState.profile = null;

    render(
      <RoleGuard
        mode="page"
        roles={['admin', 'finance']}
        fallback={<div>Custom Akses Ditolak</div>}
      >
        <div>Protected Content</div>
      </RoleGuard>,
    );

    expect(screen.getByText('Gagal Memuat Hak Akses')).toBeInTheDocument();
    expect(screen.queryByText('Custom Akses Ditolak')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /coba lagi/i }));
    expect(reloadProfileMock).toHaveBeenCalledTimes(1);
  });

  it('renders SessionRedirectNotice in page mode when user is null', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.user = null;
    mockAuthState.profile = null;

    render(
      <RoleGuard mode="page" roles={['admin']}>
        <div>Protected Content</div>
      </RoleGuard>,
    );

    expect(screen.getByText(/sesi berakhir/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /buka halaman login/i })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('renders standard AccessDeniedCard in page mode when role does not match', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-2', roles: ['kasir'] };

    render(
      <RoleGuard mode="page" roles={['admin', 'finance']} description="Khusus Admin/Finance.">
        <div>Protected Content</div>
      </RoleGuard>,
    );

    expect(screen.getByText('Akses Ditolak')).toBeInTheDocument();
    expect(screen.getByText('Khusus Admin/Finance.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /kembali ke dashboard/i })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });

  it('renders nothing in inline mode when profile is missing or unauthorized without fallback', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.user = { id: 'u-1' };
    mockAuthState.profile = null;

    const { container } = render(
      <RoleGuard roles={['admin']}>
        <div>Admin Button</div>
      </RoleGuard>,
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders children for matching roles even when profileLoading is false', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-3', roles: ['finance'] };

    render(
      <RoleGuard
        mode="page"
        roles={['admin', 'finance']}
        loadingFallback={<div>Loading Access</div>}
        fallback={<div>Akses Ditolak</div>}
      >
        <div>Protected Content</div>
      </RoleGuard>,
    );

    expect(screen.getByText('Protected Content')).toBeInTheDocument();
    expect(screen.queryByText('Akses Ditolak')).not.toBeInTheDocument();
  });
});
