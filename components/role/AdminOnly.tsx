'use client';

import { useAuthStore } from '@/lib/auth';

interface AdminOnlyProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  loadingFallback?: React.ReactNode;
}

/**
 * Helper inline untuk menyembunyikan tombol/elemen khusus admin.
 * Untuk proteksi halaman penuh, gunakan `<RoleGuard mode="page" roles={['admin']}>`.
 */
export const AdminOnly: React.FC<AdminOnlyProps> = ({
  children,
  fallback = null,
  loadingFallback = null,
}) => {
  const isAdmin = useAuthStore((state) => state.isAdmin());
  const initialized = useAuthStore((state) => state.initialized);
  const profile = useAuthStore((state) => state.profile);
  const profileLoading = useAuthStore((state) => state.profileLoading);

  if (!initialized || (!profile && profileLoading)) {
    return <>{loadingFallback}</>;
  }

  if (!profile) {
    return <>{fallback}</>;
  }

  return isAdmin ? <>{children}</> : <>{fallback}</>;
};
