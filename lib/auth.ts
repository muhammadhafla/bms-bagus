'use client';

import { create } from 'zustand';
import { User } from '@supabase/supabase-js';
import { isDefinitiveSessionError } from '@/lib/api/retry';
import { safeQuery } from '@/lib/api/utils';
import { supabase } from './supabase';

export type AppRole = 'admin' | 'kepala_cabang' | 'kepala_gudang' | 'staff_gudang' | 'kasir' | 'finance';

export interface Profile {
  id: string;
  nama: string;
  email?: string;
  username?: string;
  avatar_url?: string;
  roles: string[];
  default_gudang_id?: string | null;
  created_at: string;
}

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  profileLoading: boolean;
  profileError: boolean;
  initialized: boolean;
  isRefreshing: boolean;
  sessionExpiryTime: number | null;
  sessionWarningShown: boolean;
  sessionWarningTimerId: ReturnType<typeof setTimeout> | null;
  initTimeoutId: ReturnType<typeof setTimeout> | null;
  authSubscription: { unsubscribe: () => void } | null;
  hasRole: (role: string) => boolean;
  hasAnyRole: (roles: string[]) => boolean;
  isAdmin: () => boolean;
  isKepalaCabang: () => boolean;
  isKepalaGudang: () => boolean;
  isStaffGudang: () => boolean;
  isKasir: () => boolean;
  isFinance: () => boolean;
  isStaff: () => boolean;
  refreshLock: () => void;
  releaseRefreshLock: () => void;
  setSessionExpiry: (expiryTimestamp: number) => void;
  refreshSession: () => Promise<boolean>;
  checkAndRefreshSession: () => Promise<boolean>;
  reloadProfile: () => Promise<boolean>;
  initialize: () => Promise<void>;
  cleanup: () => void;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  _setProfileIfLatest: (fetchId: number, profile: Profile | null, userId: string) => void;
}

// Module-level fetch ID counter to prevent stale profile overwrites
let profileFetchSeq = 0;
let sessionRefreshPromise: Promise<boolean> | null = null;

const fetchProfile = async (userId: string): Promise<Profile | null> => {
  try {
    const result = await safeQuery<Profile>(async () => {
      const response = await supabase.from('profiles').select('*').eq('id', userId).single();
      return {
        data: response.data as Profile | null,
        error: response.error as Error | null,
      };
    });

    if (result.error) {
      console.error('[fetchProfile] Error fetching profile:', result.error);
      return null;
    }

    return result.data;
  } catch (err) {
    console.error('[fetchProfile] Exception:', err);
    return null;
  }
};

const MAX_RETRY = 3;
const RETRY_DELAY = 1000;
const PROFILE_RETRY_DELAY = 1200;

async function loadProfileForUser(
  userId: string,
  set: (partial: Partial<AuthState>) => void,
  get: () => AuthState,
  options?: { allowRetry?: boolean },
): Promise<void> {
  const fetchId = ++profileFetchSeq;
  if (!get().profile) {
    set({ profileLoading: true, profileError: false });
  }

  try {
    let profile = await fetchProfile(userId);
    if (
      !profile &&
      options?.allowRetry !== false &&
      fetchId === profileFetchSeq &&
      get().user?.id === userId
    ) {
      await new Promise((resolve) => setTimeout(resolve, PROFILE_RETRY_DELAY));
      if (fetchId === profileFetchSeq && get().user?.id === userId && !get().profile) {
        profile = await fetchProfile(userId);
      }
    }

    if (fetchId === profileFetchSeq && get().user?.id === userId) {
      if (profile) {
        set({ profile, profileLoading: false, profileError: false });
      } else if (get().profile) {
        // Pertahankan profil aktif bila fetch ulang (mis. TOKEN_REFRESHED) gagal sementara
        set({ profileLoading: false, profileError: false });
      } else {
        set({ profileLoading: false, profileError: true });
      }
    }
  } catch (err) {
    console.error('[loadProfileForUser] Error:', err);
    if (fetchId === profileFetchSeq) {
      set({
        profileLoading: false,
        profileError: !get().profile,
      });
    }
  }
}

async function retryWithBackoff<T>(fn: () => Promise<T>, retries = MAX_RETRY): Promise<T> {
  let lastError: Error | null = null;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : (error as any)?.message || String(error);
      lastError = error instanceof Error ? error : new Error(errorMessage);
      if (i < retries - 1) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY * (i + 1)));
      }
    }
  }
  throw lastError;
}

/**
 * Web Locks API helper untuk mencegah multi-tab race condition saat refresh session.
 * Jika pengguna membuka banyak tab sekaligus, hanya 1 tab utama (leader) yang
 * memanggil endpoint /token Supabase, sedangkan tab lain menunggu dan menggunakan sesi baru.
 */
async function withCrossTabLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  if (typeof window !== 'undefined' && 'locks' in navigator && navigator.locks?.request) {
    try {
      return await navigator.locks.request(name, { mode: 'exclusive' }, async () => {
        return await fn();
      });
    } catch {
      // Fallback jika browser lock tidak tersedia
      return await fn();
    }
  }
  return await fn();
}

export const useAuthStore = create<AuthState>((set, get) => ({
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

  hasRole: (role: string) => {
    const profile = get().profile;
    if (!profile || !profile.roles) return false;
    if (profile.roles.includes('admin')) {
      return true;
    }
    if (role === 'kepala_cabang' || role === 'kepala_gudang') {
      return profile.roles.includes('kepala_cabang') || profile.roles.includes('kepala_gudang');
    }
    return profile.roles.includes(role);
  },

  hasAnyRole: (roles: string[]) => {
    const profile = get().profile;
    if (!profile || !profile.roles) return false;
    if (profile.roles.includes('admin')) {
      return true;
    }
    return roles.some((r) => {
      if (r === 'kepala_cabang' || r === 'kepala_gudang') {
        return profile.roles.includes('kepala_cabang') || profile.roles.includes('kepala_gudang');
      }
      return profile.roles.includes(r);
    });
  },

  isAdmin: () => {
    const profile = get().profile;
    return !!profile?.roles?.includes('admin');
  },

  isKepalaCabang: () => {
    return get().hasRole('kepala_cabang');
  },

  isKepalaGudang: () => {
    return get().hasRole('kepala_cabang');
  },

  isStaffGudang: () => {
    return get().hasRole('staff_gudang');
  },

  isKasir: () => {
    return get().hasRole('kasir');
  },

  isFinance: () => {
    return get().hasRole('finance');
  },

  isStaff: () => {
    const profile = get().profile;
    return !!profile && !profile.roles?.includes('admin');
  },

  refreshLock: () => {
    set({ isRefreshing: true });
  },

  releaseRefreshLock: () => {
    set({ isRefreshing: false });
  },

  // Internal: set profile only if this fetch is the latest
  _setProfileIfLatest: (fetchId: number, profile: Profile | null, userId: string) => {
    // Check if this fetch is still the latest
    if (fetchId !== profileFetchSeq) {
      return;
    }
    const currentUser = get().user;
    if (!profile) {
      console.error('Profile fetch returned null for user', userId);
      return;
    }
    if (!currentUser || currentUser.id !== userId) {
      return;
    }
    set({ profile });
  },

  setSessionExpiry: (expiryTimestamp: number) => {
    const { sessionWarningShown, sessionWarningTimerId } = get();
    // Batalkan timer sebelumnya
    if (sessionWarningTimerId) clearTimeout(sessionWarningTimerId);

    set({ sessionExpiryTime: expiryTimestamp });

    const warningTime = expiryTimestamp - 5 * 60 * 1000;
    const now = Date.now();

    if (warningTime > now && !sessionWarningShown) {
      const timerId = setTimeout(() => {
        const currentExpiry = get().sessionExpiryTime;
        if (currentExpiry === expiryTimestamp && !get().sessionWarningShown) {
          window.dispatchEvent(
            new CustomEvent('auth:session-warning', {
              detail: { message: 'Sesi Anda akan berakhir dalam 5 menit.' },
            }),
          );
          set({ sessionWarningShown: true });
        }
      }, warningTime - now);
      set({ sessionWarningTimerId: timerId });
    }
  },

  refreshSession: async () => {
    if (sessionRefreshPromise) return sessionRefreshPromise;

    const doRefresh = async () => {
      // Gunakan Web Locks API untuk memastikan hanya 1 tab yang memanggil /token ke Supabase
      return await withCrossTabLock('bms:auth-session-refresh', async () => {
        set({ isRefreshing: true });

        try {
          // Double check: sebelum memanggil /token, periksa apakah tab lain baru saja me-refresh sesi
          const { data: currentData } = await supabase.auth.getSession();
          if (currentData?.session?.expires_at) {
            const remainingMs = currentData.session.expires_at * 1000 - Date.now();
            // Jika token masih valid lebih dari 2 menit, berarti tab lain sudah berhasil me-refresh!
            if (remainingMs > 2 * 60 * 1000) {
              const currentUser = get().user;
              const currentProfile = get().profile;
              const isSameUser = currentUser?.id === currentData.session.user.id;
              if (!isSameUser || !currentProfile) {
                set({ profileLoading: true, profileError: false });
                const fetchId = ++profileFetchSeq;
                const profile = await fetchProfile(currentData.session.user.id);
                const nextProfile =
                  fetchId === profileFetchSeq
                    ? (profile ?? (isSameUser ? currentProfile : null))
                    : get().profile;
                set({
                  user: currentData.session.user,
                  profile: nextProfile,
                  isRefreshing: false,
                  initialized: true,
                  profileLoading: false,
                  profileError: !nextProfile,
                });
              } else {
                set({
                  user: currentData.session.user,
                  isRefreshing: false,
                  initialized: true,
                  profileLoading: false,
                  profileError: false,
                });
              }
              get().setSessionExpiry(currentData.session.expires_at * 1000);
              return true;
            }
          }

          // Gunakan explicit refreshSession
          const { data, error } = await supabase.auth.refreshSession();

          if (error || !data.session) {
            console.error('Session refresh failed:', error);
            const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
            if (isOffline) {
              set({ isRefreshing: false });
              return false;
            }

            let shouldClearSession = isDefinitiveSessionError(error);
            if (!error && !data.session) {
              // Bila SDK mengembalikan null tanpa error, verifikasi ulang lewat getSession()
              const { data: verifyData, error: verifyError } = await supabase.auth.getSession();
              shouldClearSession =
                !verifyError && !verifyData?.session;
            }

            if (!shouldClearSession) {
              // Error transient (jaringan baru bangun/timeout/5xx) — pertahankan sesi aktif
              set({ isRefreshing: false });
              return false;
            }

            set({
              user: null,
              profile: null,
              profileError: false,
              isRefreshing: false,
              initialized: true,
              profileLoading: false,
            });
            return false;
          }

          // Fetch profile with guard
          const isSameUser = get().user?.id === data.session.user.id;
          const existingProfile = isSameUser ? get().profile : null;
          if (!existingProfile) {
            set({ profileLoading: true, profileError: false });
          }
          const fetchId = ++profileFetchSeq;
          const profile = await fetchProfile(data.session.user.id);

          if (fetchId === profileFetchSeq) {
            const nextProfile = profile ?? existingProfile;
            set({
              user: data.session.user,
              profile: nextProfile,
              isRefreshing: false,
              initialized: true,
              profileLoading: false,
              profileError: !nextProfile,
            });
          } else {
            set({
              user: data.session.user,
              isRefreshing: false,
              initialized: true,
              profileLoading: false,
            });
          }

          if (data.session.expires_at) {
            get().setSessionExpiry(data.session.expires_at * 1000);
          }

          return true;
        } catch (error) {
          console.error('Session refresh exception:', error);
          const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
          if (isOffline || !isDefinitiveSessionError(error)) {
            set({ isRefreshing: false });
            return false;
          }
          set({
            user: null,
            profile: null,
            profileError: false,
            isRefreshing: false,
            initialized: true,
            profileLoading: false,
          });
          return false;
        }
      });
    };

    sessionRefreshPromise = doRefresh().finally(() => {
      sessionRefreshPromise = null;
    });
    return sessionRefreshPromise;
  },

  checkAndRefreshSession: async () => {
    const { user, isRefreshing } = get();

    // If no user, try to refresh to restore session
    if (!user) {
      if (isRefreshing) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return !!get().user;
      }
      return await get().refreshSession();
    }

    // User exists, check session status
    try {
      const { data, error } = await supabase.auth.getSession();

      if (error || !data.session) {
        // Session invalid, force refresh
        return await get().refreshSession();
      }

      // Session exists and belongs to current user (or profile missing)
      if (data.session.user.id !== user.id || !get().profile) {
        const isSameUser = data.session.user.id === user.id;
        if (!get().profile || !isSameUser) {
          set({ profileLoading: true });
        }
        const fetchId = ++profileFetchSeq;
        const profile = await fetchProfile(data.session.user.id);
        if (fetchId === profileFetchSeq) {
          set({
            user: data.session.user,
            profile: profile ?? (isSameUser ? get().profile : null),
            profileLoading: false,
          });
        } else {
          set({ profileLoading: false });
        }
      }

      // Update expiry tracking
      if (data.session.expires_at) {
        const expiresAt = data.session.expires_at * 1000;
        get().setSessionExpiry(expiresAt);

        // Jika token akan kedaluwarsa dalam < 2 menit, lakukan proactive refresh dengan cross-tab lock
        const timeLeft = expiresAt - Date.now();
        if (timeLeft < 2 * 60 * 1000) {
          return await get().refreshSession();
        }
      }

      return true;
    } catch (error) {
      console.error('Session check failed:', error);
      return await get().refreshSession();
    }
  },

  reloadProfile: async () => {
    const currentUser = get().user;
    if (!currentUser) {
      return false;
    }
    await loadProfileForUser(currentUser.id, set, get, { allowRetry: true });
    return Boolean(get().profile);
  },

  cleanup: () => {
    const { authSubscription, sessionWarningTimerId, initTimeoutId } = get();
    profileFetchSeq++;
    if (authSubscription) {
      authSubscription.unsubscribe();
    }
    if (sessionWarningTimerId) clearTimeout(sessionWarningTimerId);
    if (initTimeoutId) clearTimeout(initTimeoutId);
    set({
      authSubscription: null,
      initialized: false,
      profileLoading: false,
      profileError: false,
      sessionWarningTimerId: null,
      initTimeoutId: null,
      isRefreshing: false,
      sessionExpiryTime: null,
      sessionWarningShown: false,
    });
  },

  initialize: async () => {
    // Guard: prevent re-initialization only if listener is still active
    const { initialized, authSubscription } = get();
    if (initialized && authSubscription) return;

    try {
      // Unsubscribe existing subscription before creating new one
      const existingSubscription = get().authSubscription;
      if (existingSubscription) {
        existingSubscription.unsubscribe();
      }

      // Track last user ID to prevent stale event updates
      let lastUserId: string | null = null;

      // Set up auth state change listener - fires immediately with current session
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (event, session) => {
        const eventUserId = session?.user?.id || null;

        // Prevent stale events from previous user
        if (
          eventUserId &&
          lastUserId &&
          eventUserId !== lastUserId &&
          event !== 'SIGNED_IN' &&
          event !== 'INITIAL_SESSION'
        ) {
          return;
        }

        switch (event) {
          case 'SIGNED_OUT':
            lastUserId = null;
            profileFetchSeq++;
            set({
              user: null,
              profile: null,
              profileError: false,
              initialized: true,
              isRefreshing: false,
              profileLoading: false,
            });
            break;

          case 'TOKEN_REFRESHED':
            if (!session) {
              lastUserId = null;
              profileFetchSeq++;
              set({ user: null, profile: null, profileError: false, profileLoading: false });
              return;
            }
            // Token refreshed, update user
            set({ user: session.user });
            if (session.expires_at) {
              get().setSessionExpiry(session.expires_at * 1000);
            }
            // Fetch profile with guard (avoid flickering if profile is already loaded)
            void loadProfileForUser(session.user.id, set, get, { allowRetry: false });
            break;

          case 'SIGNED_IN':
          case 'INITIAL_SESSION':
            if (session?.user) {
              lastUserId = session.user.id;
              const userId = session.user.id;
              const isSameUser = get().user?.id === userId;
              const existingProfile = isSameUser ? get().profile : null;
              // Set user and initialized immediately to unblock UI; mark profileLoading when profile is not yet loaded
              set({
                user: session.user,
                profile: existingProfile,
                initialized: true,
                isRefreshing: false,
                profileLoading: !existingProfile,
                profileError: false,
              });
              // Set session expiry tracking
              if (session.expires_at) {
                get().setSessionExpiry(session.expires_at * 1000);
              }
              // Fetch profile with guard and automatic single retry on transient failure
              void loadProfileForUser(userId, set, get);
            } else {
              lastUserId = null;
              profileFetchSeq++;
              set({
                user: null,
                profile: null,
                profileError: false,
                initialized: true,
                isRefreshing: false,
                profileLoading: false,
              });
            }
            break;

          case 'USER_UPDATED':
            if (session?.user) {
              const userId = session.user.id;
              const fetchId = ++profileFetchSeq;
              const profile = await fetchProfile(userId);
              get()._setProfileIfLatest(fetchId, profile, userId);
              // Always update user
              set({ user: session.user });
              if (session.expires_at) {
                get().setSessionExpiry(session.expires_at * 1000);
              }
            }
            break;

          case 'MFA_CHALLENGE_VERIFIED':
            if (session?.user) {
              lastUserId = session.user.id;
              const userId = session.user.id;
              const fetchId = ++profileFetchSeq;
              const profile = await fetchProfile(userId);
              get()._setProfileIfLatest(fetchId, profile, userId);
              // Always update user
              set({ user: session.user });
              if (session.expires_at) {
                get().setSessionExpiry(session.expires_at * 1000);
              }
            }
            break;

          default:
            console.warn('Unhandled auth event:', event);
            // Jangan mengubah auth state untuk event yang tidak dikenal
            if (!get().initialized) {
              set({ initialized: true });
            }
            break;
        }
      });

      set({ authSubscription: subscription });

      // Safety timeout: if initialization hasn't completed within 10 seconds, force ready state
      // tanpa menghapus user/profile yang sudah sempat tersedia.
      const timerId = setTimeout(() => {
        if (!get().initialized) {
          console.warn('Auth initialization timeout - forcing initialized');
          set({ initialized: true, profileLoading: false });
        }
      }, 10000);
      set({ initTimeoutId: timerId });
    } catch (error) {
      console.error('Auth initialization error:', error);
      set({ user: null, profile: null, initialized: true, isRefreshing: false, profileLoading: false });
    }
  },

  signIn: async (email: string, password: string) => {
    const { isRefreshing } = get();

    // Prevent concurrent sign-ins
    if (isRefreshing || get().loading) {
      return { success: false, error: 'Masih memproses permintaan sebelumnya' };
    }

    set({ loading: true, isRefreshing: true });

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        set({ loading: false, isRefreshing: false });
        return { success: false, error: error.message };
      }

      if (data.user) {
        const loggedInUser = data.user;
        // Set user immediately so login navigation is not blocked by profile query/retry
        set({
          user: loggedInUser,
          profile: null,
          loading: false,
          isRefreshing: false,
          initialized: true,
          profileLoading: true,
        });

        // Set session expiry tracking
        if (data.session?.expires_at) {
          get().setSessionExpiry(data.session.expires_at * 1000);
        }

        // Fetch profile in background for callers that stay mounted on the same page
        void loadProfileForUser(loggedInUser.id, set, get, { allowRetry: false });
      } else {
        set({ loading: false, isRefreshing: false });
      }

      return { success: true };
    } catch (error) {
      console.error('Sign in error:', error);
      set({ loading: false, isRefreshing: false });
      return { success: false, error: 'Terjadi kesalahan saat login' };
    }
  },

  signOut: async () => {
    const { authSubscription } = get();

    // Unsubscribe first to prevent auth state updates during signout
    if (authSubscription) {
      authSubscription.unsubscribe();
    }

    // Optimistically clear state to allow immediate redirect
    profileFetchSeq++;
    set({
      user: null,
      profile: null,
      loading: false,
      profileLoading: false,
      profileError: false,
      initialized: true,
      authSubscription: null,
      isRefreshing: false,
      sessionExpiryTime: null,
      sessionWarningShown: false,
    });

    const logout = async () => {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    };

    try {
      await retryWithBackoff(logout);
    } catch (error) {
      console.warn('Sign out failed, forcing local logout:', error);
    } finally {
      // Kirim Clear-Site-Data via subresource endpoint lalu bersihkan token lokal & non-precache CacheStorage
      // pada setiap logout untuk mencegah kebocoran sesi/data antar-staf pada perangkat kasir bersama.
      try {
        if (typeof window !== 'undefined') {
          if (typeof fetch === 'function') {
            await fetch('/api/auth/logout', {
              method: 'POST',
              credentials: 'same-origin',
            }).catch(() => {});
          }

          const projectRef =
            process.env.NEXT_PUBLIC_SUPABASE_URL?.split('//')[1]?.split('.')[0] || 'auth';

          const keysToRemove = new Set<string>([
            `sb-${projectRef}-auth-token`,
            `sb-${projectRef}-refresh-token`,
            `sb-${projectRef}-persisted-session`,
            'supabase.auth.token',
          ]);

          for (const storage of [window.localStorage, window.sessionStorage]) {
            for (let i = 0; i < storage.length; i++) {
              const key = storage.key(i);
              if (
                key &&
                ((key.startsWith('sb-') && key.includes('-auth-token')) ||
                  key.includes('supabase.auth'))
              ) {
                keysToRemove.add(key);
              }
            }
          }

          keysToRemove.forEach((key) => {
            window.localStorage.removeItem(key);
            window.sessionStorage.removeItem(key);
          });

          if ('caches' in window) {
            const cacheKeys = await window.caches.keys();
            await Promise.all(
              cacheKeys
                .filter((k) => !k.startsWith('serwist-precache'))
                .map((k) => window.caches.delete(k)),
            );
          }
        }
      } catch (e) {
        console.error('Failed to clear auth storage and runtime cache:', e);
      }
    }
  },
}));

// Standar resmi hook RBAC reaktif berbasis nilai primitif `boolean`.
// Jangan mengambil referensi fungsi mentah seperti `useAuthStore((s) => s.hasRole)` tanpa `profile`.

// Custom hook to check if current user is an admin
export const useIsAdmin = () => {
  return useAuthStore((state) => !!state.profile?.roles?.includes('admin'));
};

// Custom hook to check if current user has a specific role
export const useHasRole = (role: string) => {
  return useAuthStore((state) => state.hasRole(role));
};

// Custom hook to check if current user has any of the specified roles
export const useHasAnyRole = (roles: string[]) => {
  return useAuthStore((state) => state.hasAnyRole(roles));
};

export const useIsKepalaCabang = () => useHasRole('kepala_cabang');
export const useIsKepalaGudang = () => useHasRole('kepala_cabang');
export const useIsStaffGudang = () => useHasRole('staff_gudang');
export const useIsKasir = () => useHasRole('kasir');
export const useIsFinance = () => useHasRole('finance');
