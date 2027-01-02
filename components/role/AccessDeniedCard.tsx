'use client';

import React from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconLock, IconRefresh } from '@tabler/icons-react';
import { useAuthStore } from '@/lib/auth';
import { PageLoadingSpinner } from '@/components/ui/PageLoadingSpinner';
import { getButtonClassName } from '@/components/ui/Button/Button';

export interface AccessDeniedCardProps {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}

export const AccessDeniedCard: React.FC<AccessDeniedCardProps> = ({
  title = 'Akses Ditolak',
  description = 'Anda tidak memiliki izin untuk mengakses halaman ini.',
  backHref = '/dashboard',
  backLabel = 'Kembali ke Dashboard',
}) => {
  return (
    <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-8 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400">
        <IconLock className="h-8 w-8" aria-hidden="true" />
      </div>
      <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">{title}</h2>
      <p className="mb-5 max-w-md text-sm text-neutral-500 dark:text-neutral-400">
        {description}
      </p>
      <Link
        href={backHref}
        className={getButtonClassName({ variant: 'primary', size: 'sm' })}
      >
        {backLabel}
      </Link>
    </div>
  );
};

export interface ProfileLoadErrorCardProps {
  title?: string;
  description?: string;
  onRetry?: () => void | Promise<unknown>;
}

export const ProfileLoadErrorCard: React.FC<ProfileLoadErrorCardProps> = ({
  title = 'Gagal Memuat Hak Akses',
  description = 'Koneksi terganggu saat memverifikasi peran akun Anda. Silakan coba lagi.',
  onRetry,
}) => {
  const profileLoading = useAuthStore((state) => state.profileLoading);
  const reloadProfile = useAuthStore((state) => state.reloadProfile);

  const handleRetry = () => {
    if (onRetry) {
      void onRetry();
    } else if (typeof reloadProfile === 'function') {
      void reloadProfile();
    }
  };

  return (
    <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-8 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
        <IconAlertTriangle className="h-8 w-8" aria-hidden="true" />
      </div>
      <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">{title}</h2>
      <p className="mb-5 max-w-md text-sm text-neutral-500 dark:text-neutral-400">
        {description}
      </p>
      <button
        type="button"
        onClick={handleRetry}
        disabled={profileLoading}
        className={getButtonClassName({ variant: 'primary', size: 'sm' })}
      >
        <IconRefresh className={`h-4 w-4 ${profileLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
        <span>{profileLoading ? 'Memuat Ulang...' : 'Coba Lagi'}</span>
      </button>
    </div>
  );
};

export interface SessionRedirectNoticeProps {
  message?: string;
}

export const SessionRedirectNotice: React.FC<SessionRedirectNoticeProps> = ({
  message = 'Sesi berakhir, mengarahkan ke halaman login...',
}) => {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <PageLoadingSpinner message={message} />
      <Link
        href="/login"
        className="text-brand-600 hover:text-brand-700 dark:text-brand-400 text-xs font-medium underline underline-offset-4"
      >
        Buka halaman login
      </Link>
    </div>
  );
};
