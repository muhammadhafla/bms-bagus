import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RoleGuard } from './RoleGuard';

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

describe('RoleGuard', () => {
  beforeEach(() => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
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

  it('renders fallback when profile finished loading as null or unauthorized', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-2', roles: ['kasir'] };

    render(
      <RoleGuard
        roles={['admin', 'finance']}
        loadingFallback={<div>Loading Access</div>}
        fallback={<div>Akses Ditolak</div>}
      >
        <div>Protected Content</div>
      </RoleGuard>,
    );

    expect(screen.getByText('Akses Ditolak')).toBeInTheDocument();
    expect(screen.queryByText('Loading Access')).not.toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('renders children for matching roles even when profileLoading is false', () => {
    mockAuthState.initialized = true;
    mockAuthState.profileLoading = false;
    mockAuthState.profile = { id: 'u-3', roles: ['finance'] };

    render(
      <RoleGuard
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
