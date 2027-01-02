'use client';

import React from 'react';
import { useAuthStore, AppRole } from '@/lib/auth';
import { PageLoadingSpinner } from '@/components/ui/PageLoadingSpinner';
import {
  AccessDeniedCard,
  ProfileLoadErrorCard,
  SessionRedirectNotice,
} from './AccessDeniedCard';

interface RoleGuardProps {
  children: React.ReactNode;
  roles?: (AppRole | string)[];
  role?: AppRole | string;
  mode?: 'page' | 'inline';
  title?: string;
  description?: string;
  fallback?: React.ReactNode;
  loadingFallback?: React.ReactNode;
  errorFallback?: React.ReactNode;
  sessionExpiredFallback?: React.ReactNode;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({
  children,
  roles,
  role,
  mode = 'inline',
  title,
  description,
  fallback,
  loadingFallback,
  errorFallback,
  sessionExpiredFallback,
}) => {
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const initialized = useAuthStore((state) => state.initialized);
  const profileLoading = useAuthStore((state) => state.profileLoading);
  const isAdmin = useAuthStore((state) => state.isAdmin());
  const targetRoles = roles || (role ? [role] : []);
  const hasMatchingRole = useAuthStore((state) =>
    targetRoles.length === 0 ? true : state.hasAnyRole(targetRoles as string[]),
  );

  const isPageMode = mode === 'page';

  // 1. Belum terinisialisasi atau profil sedang dimuat
  if (!initialized || (user !== null && !profile && profileLoading)) {
    if (loadingFallback !== undefined) {
      return <>{loadingFallback}</>;
    }
    return isPageMode ? <PageLoadingSpinner message="Memeriksa hak akses..." /> : null;
  }

  // 2. Sesi benar-benar kosong (Sidebar menangani redirect ke /login)
  if (user === null) {
    if (!isPageMode) {
      return null;
    }
    return <>{sessionExpiredFallback ?? <SessionRedirectNotice />}</>;
  }

  // 3. User terautentikasi tetapi profil gagal dimuat (BUKAN Akses Ditolak)
  if (!profile) {
    if (!isPageMode) {
      return null;
    }
    return <>{errorFallback ?? <ProfileLoadErrorCard />}</>;
  }

  // 4. Admin selalu punya akses penuh
  if (isAdmin || targetRoles.length === 0 || hasMatchingRole) {
    return <>{children}</>;
  }

  // 5. Profil sudah termuat dan role tidak memenuhi syarat
  if (fallback !== undefined) {
    return <>{fallback}</>;
  }

  return isPageMode ? <AccessDeniedCard title={title} description={description} /> : null;
};
