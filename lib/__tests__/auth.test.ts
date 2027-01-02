import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  getSessionMock,
  refreshSessionMock,
  signInWithPasswordMock,
  signOutMock,
  onAuthStateChangeMock,
  fromMock,
} = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  refreshSessionMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  signOutMock: vi.fn(),
  onAuthStateChangeMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: getSessionMock,
      refreshSession: refreshSessionMock,
      signInWithPassword: signInWithPasswordMock,
      signOut: signOutMock,
      onAuthStateChange: onAuthStateChangeMock,
    },
    from: fromMock,
  },
}));

import { useAuthStore } from '../auth';

const baseProfile = {
  id: 'u-1',
  nama: 'Tester',
  roles: ['kasir'],
  default_gudang_id: 'g-1',
  created_at: '2026-01-01T00:00:00Z',
};

describe('useAuthStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onAuthStateChangeMock.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    fromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: vi.fn().mockResolvedValue({ data: baseProfile, error: null }),
        }),
      }),
    });
    useAuthStore.setState({
      user: null,
      profile: null,
      loading: false,
      profileLoading: false,
      profileError: false,
      initialized: false,
      isRefreshing: false,
      sessionExpiryTime: null,
      sessionWarningShown: false,
      sessionWarningTimerId: null,
      initTimeoutId: null,
      authSubscription: null,
    });
  });

  describe('role helpers', () => {
    it('treats admin as having all roles and resolves kepala_cabang/kepala_gudang alias', () => {
      useAuthStore.setState({
        profile: { ...baseProfile, roles: ['admin'] },
      });
      expect(useAuthStore.getState().isAdmin()).toBe(true);
      expect(useAuthStore.getState().hasRole('finance')).toBe(true);
      expect(useAuthStore.getState().hasAnyRole(['kasir'])).toBe(true);
      expect(useAuthStore.getState().isStaff()).toBe(false);

      useAuthStore.setState({
        profile: { ...baseProfile, roles: ['kepala_gudang'] },
      });
      expect(useAuthStore.getState().isAdmin()).toBe(false);
      expect(useAuthStore.getState().hasRole('kepala_cabang')).toBe(true);
      expect(useAuthStore.getState().isKepalaGudang()).toBe(true);
      expect(useAuthStore.getState().hasRole('finance')).toBe(false);
      expect(useAuthStore.getState().isStaff()).toBe(true);
    });

    it('returns false when profile is missing', () => {
      expect(useAuthStore.getState().hasRole('kasir')).toBe(false);
      expect(useAuthStore.getState().hasAnyRole(['kasir'])).toBe(false);
    });
  });

  describe('_setProfileIfLatest', () => {
    it('ignores stale fetch IDs, null profiles, or mismatched users', () => {
      useAuthStore.setState({ user: { id: 'u-1' } as any, profile: null });

      // Non-latest fetchId should be ignored
      useAuthStore.getState()._setProfileIfLatest(999, baseProfile, 'u-1');
      expect(useAuthStore.getState().profile).toBeNull();

      // Mismatched userId should be ignored even with fetchId 0
      useAuthStore.getState()._setProfileIfLatest(0, baseProfile, 'other-user');
      expect(useAuthStore.getState().profile).toBeNull();

      // Null profile should be ignored
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      useAuthStore.getState()._setProfileIfLatest(0, null, 'u-1');
      expect(useAuthStore.getState().profile).toBeNull();
      errSpy.mockRestore();

      // Matching latest fetchId + user updates profile
      useAuthStore.getState()._setProfileIfLatest(0, baseProfile, 'u-1');
      expect(useAuthStore.getState().profile).toEqual(baseProfile);
    });
  });

  describe('refreshSession', () => {
    it('reuses existing fresh session (>2 min remaining) without calling supabase.auth.refreshSession', async () => {
      const freshExpiresAt = Math.floor(Date.now() / 1000) + 600;
      useAuthStore.setState({ user: { id: 'u-1' } as any, profile: baseProfile });
      getSessionMock.mockResolvedValue({
        data: {
          session: {
            user: { id: 'u-1' },
            expires_at: freshExpiresAt,
          },
        },
      });

      const ok = await useAuthStore.getState().refreshSession();
      expect(ok).toBe(true);
      expect(refreshSessionMock).not.toHaveBeenCalled();
      expect(useAuthStore.getState().isRefreshing).toBe(false);
      expect(useAuthStore.getState().initialized).toBe(true);
    });

    it('calls supabase.auth.refreshSession when near expiry and clears auth only on definitive session error', async () => {
      const staleExpiresAt = Math.floor(Date.now() / 1000) + 30;
      useAuthStore.setState({ user: { id: 'u-1' } as any, profile: baseProfile });
      getSessionMock.mockResolvedValue({
        data: { session: { user: { id: 'u-1' }, expires_at: staleExpiresAt } },
      });
      refreshSessionMock.mockResolvedValue({
        data: { session: null },
        error: {
          name: 'AuthApiError',
          status: 400,
          code: 'refresh_token_not_found',
          message: 'Invalid Refresh Token: Refresh Token Not Found',
        },
      });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const ok = await useAuthStore.getState().refreshSession();
      expect(ok).toBe(false);
      expect(refreshSessionMock).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().user).toBeNull();
      expect(useAuthStore.getState().profile).toBeNull();
      errSpy.mockRestore();
    });

    it('preserves user and profile when refreshSession fails with transient AuthRetryableFetchError or 5xx', async () => {
      const staleExpiresAt = Math.floor(Date.now() / 1000) + 30;
      useAuthStore.setState({ user: { id: 'u-1' } as any, profile: baseProfile });
      getSessionMock.mockResolvedValue({
        data: { session: { user: { id: 'u-1' }, expires_at: staleExpiresAt } },
      });
      refreshSessionMock.mockResolvedValue({
        data: { session: null },
        error: {
          name: 'AuthRetryableFetchError',
          status: 0,
          message: 'Failed to fetch',
        },
      });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const ok = await useAuthStore.getState().refreshSession();
      expect(ok).toBe(false);
      expect(useAuthStore.getState().user?.id).toBe('u-1');
      expect(useAuthStore.getState().profile).toEqual(baseProfile);
      errSpy.mockRestore();
    });

    it('verifies via getSession when refreshSession returns null session without error', async () => {
      const staleExpiresAt = Math.floor(Date.now() / 1000) + 30;
      useAuthStore.setState({ user: { id: 'u-1' } as any, profile: baseProfile });
      getSessionMock
        .mockResolvedValueOnce({
          data: { session: { user: { id: 'u-1' }, expires_at: staleExpiresAt } },
        })
        .mockResolvedValueOnce({
          data: { session: { user: { id: 'u-1' }, expires_at: staleExpiresAt } },
          error: null,
        });
      refreshSessionMock.mockResolvedValue({ data: { session: null }, error: null });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const ok = await useAuthStore.getState().refreshSession();
      expect(ok).toBe(false);
      expect(getSessionMock).toHaveBeenCalledTimes(2);
      expect(useAuthStore.getState().user?.id).toBe('u-1');
      expect(useAuthStore.getState().profile).toEqual(baseProfile);
      errSpy.mockRestore();
    });

    it('reloadProfile clears profileError when profile fetch succeeds', async () => {
      useAuthStore.setState({
        user: { id: 'u-1' } as any,
        profile: null,
        profileError: true,
        initialized: true,
      });

      const ok = await useAuthStore.getState().reloadProfile();
      expect(ok).toBe(true);
      expect(useAuthStore.getState().profile).toEqual(baseProfile);
      expect(useAuthStore.getState().profileError).toBe(false);
    });

    it('keeps existing profile and profileError=false if TOKEN_REFRESHED profile refetch fails', async () => {
      let authCallback!: (event: string, session: any) => Promise<void>;
      onAuthStateChangeMock.mockImplementation((cb: any) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });
      fromMock.mockReturnValue({
        select: () => ({
          eq: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: new Error('network hiccup') }),
          }),
        }),
      });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      useAuthStore.setState({
        user: { id: 'u-1' } as any,
        profile: baseProfile,
        profileError: false,
      });
      await useAuthStore.getState().initialize();
      await authCallback('TOKEN_REFRESHED', {
        user: { id: 'u-1' },
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      });

      await vi.waitFor(() => {
        expect(useAuthStore.getState().profileLoading).toBe(false);
      });
      expect(useAuthStore.getState().profile).toEqual(baseProfile);
      expect(useAuthStore.getState().profileError).toBe(false);
      errSpy.mockRestore();
    });
  });

  describe('initialize, signIn, signOut & checkAndRefreshSession', () => {
    it('handles SIGNED_IN and SIGNED_OUT events via initialize() and prevents duplicate subscriptions', async () => {
      let authCallback!: (event: string, session: any) => Promise<void>;
      const unsubscribeMock = vi.fn();
      onAuthStateChangeMock.mockImplementation((cb: any) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: unsubscribeMock } } };
      });

      await useAuthStore.getState().initialize();
      expect(onAuthStateChangeMock).toHaveBeenCalledTimes(1);

      // Re-initializing while active should be a no-op
      useAuthStore.setState({ initialized: true });
      await useAuthStore.getState().initialize();
      expect(onAuthStateChangeMock).toHaveBeenCalledTimes(1);

      await authCallback('SIGNED_IN', {
        user: { id: 'u-1' },
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      });
      await vi.waitFor(() => {
        expect(useAuthStore.getState().profile).toEqual(baseProfile);
      });

      await authCallback('SIGNED_OUT', null);
      expect(useAuthStore.getState().user).toBeNull();
      expect(useAuthStore.getState().profile).toBeNull();

      useAuthStore.getState().cleanup();
      expect(unsubscribeMock).toHaveBeenCalledTimes(1);
    });

    it('signIn blocks concurrent attempts, returns error on failure, and sets user on success', async () => {
      useAuthStore.setState({ loading: true });
      const concurrent = await useAuthStore.getState().signIn('a@b.com', '123456');
      expect(concurrent).toEqual({
        success: false,
        error: 'Masih memproses permintaan sebelumnya',
      });

      useAuthStore.setState({ loading: false, isRefreshing: false });
      signInWithPasswordMock.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials' },
      });
      const failed = await useAuthStore.getState().signIn('a@b.com', 'wrong');
      expect(failed).toEqual({ success: false, error: 'Invalid login credentials' });

      signInWithPasswordMock.mockResolvedValueOnce({
        data: {
          user: { id: 'u-1', email: 'a@b.com' },
          session: { expires_at: Math.floor(Date.now() / 1000) + 3600 },
        },
        error: null,
      });
      const ok = await useAuthStore.getState().signIn('a@b.com', 'secret123');
      expect(ok).toEqual({ success: true });
      expect(useAuthStore.getState().user?.id).toBe('u-1');
    });

    it('signOut clears state and Supabase auth keys from storage', async () => {
      window.localStorage.setItem('sb-test-auth-token', 'abc');
      window.sessionStorage.setItem('supabase.auth.token', 'def');
      signOutMock.mockResolvedValue({ error: null });
      useAuthStore.setState({ user: { id: 'u-1' } as any, profile: baseProfile });

      await useAuthStore.getState().signOut();
      expect(useAuthStore.getState().user).toBeNull();
      expect(window.localStorage.getItem('sb-test-auth-token')).toBeNull();
      expect(window.sessionStorage.getItem('supabase.auth.token')).toBeNull();
    });

    it('checkAndRefreshSession triggers proactive refresh when token expires in under 2 minutes', async () => {
      const expiringSoon = Math.floor(Date.now() / 1000) + 60;
      const freshExpires = Math.floor(Date.now() / 1000) + 3600;
      useAuthStore.setState({ user: { id: 'u-1' } as any, profile: baseProfile });

      getSessionMock
        .mockResolvedValueOnce({
          data: { session: { user: { id: 'u-1' }, expires_at: expiringSoon } },
          error: null,
        })
        .mockResolvedValueOnce({
          data: { session: { user: { id: 'u-1' }, expires_at: expiringSoon } },
          error: null,
        });
      refreshSessionMock.mockResolvedValueOnce({
        data: { session: { user: { id: 'u-1' }, expires_at: freshExpires } },
        error: null,
      });

      const ok = await useAuthStore.getState().checkAndRefreshSession();
      expect(ok).toBe(true);
      expect(refreshSessionMock).toHaveBeenCalledTimes(1);
    });

    it('recovers missing profile in refreshSession when session is fresh and user is already set', async () => {
      const freshExpiresAt = Math.floor(Date.now() / 1000) + 600;
      useAuthStore.setState({
        user: { id: 'u-1' } as any,
        profile: null,
        initialized: true,
        profileLoading: false,
      });
      getSessionMock.mockResolvedValue({
        data: {
          session: {
            user: { id: 'u-1' },
            expires_at: freshExpiresAt,
          },
        },
      });

      const ok = await useAuthStore.getState().refreshSession();
      expect(ok).toBe(true);
      expect(useAuthStore.getState().profile).toEqual(baseProfile);
      expect(useAuthStore.getState().profileLoading).toBe(false);
    });

    it('recovers missing profile in checkAndRefreshSession when user matches session', async () => {
      const freshExpiresAt = Math.floor(Date.now() / 1000) + 600;
      useAuthStore.setState({
        user: { id: 'u-1' } as any,
        profile: null,
        initialized: true,
        profileLoading: false,
      });
      getSessionMock.mockResolvedValueOnce({
        data: {
          session: {
            user: { id: 'u-1' },
            expires_at: freshExpiresAt,
          },
        },
        error: null,
      });

      const ok = await useAuthStore.getState().checkAndRefreshSession();
      expect(ok).toBe(true);
      expect(useAuthStore.getState().profile).toEqual(baseProfile);
      expect(useAuthStore.getState().profileLoading).toBe(false);
    });

    it('retries profile fetch once on INITIAL_SESSION when initial fetch returns null', async () => {
      let authCallback!: (event: string, session: any) => Promise<void>;
      onAuthStateChangeMock.mockImplementation((cb: any) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });
      const singleMock = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: new Error('temporary error') })
        .mockResolvedValueOnce({ data: baseProfile, error: null });
      fromMock.mockReturnValue({
        select: () => ({
          eq: () => ({
            single: singleMock,
          }),
        }),
      });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await useAuthStore.getState().initialize();
      await authCallback('INITIAL_SESSION', {
        user: { id: 'u-1' },
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      });

      expect(useAuthStore.getState().initialized).toBe(true);
      expect(useAuthStore.getState().profileLoading).toBe(true);

      await vi.waitFor(
        () => {
          expect(useAuthStore.getState().profile).toEqual(baseProfile);
        },
        { timeout: 3000 },
      );
      expect(useAuthStore.getState().profileLoading).toBe(false);
      expect(singleMock).toHaveBeenCalledTimes(2);
      errSpy.mockRestore();
    });
  });
});
