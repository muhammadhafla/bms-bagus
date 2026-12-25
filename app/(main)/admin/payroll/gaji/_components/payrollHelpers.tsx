'use client';

import { useState } from 'react';
import Image from 'next/image';
import { parse, format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { IconClock } from '@tabler/icons-react';
import { formatCurrency } from '@/lib/utils';

export function formatPeriodeLabel(periode: string): string {
  if (!periode || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periode)) {
    return periode || '-';
  }
  try {
    const parsed = parse(periode, 'yyyy-MM', new Date());
    return format(parsed, 'MMMM yyyy', { locale: idLocale });
  } catch {
    return periode;
  }
}

export function getPreviousPeriodeWib(todayWib: string): string {
  const [yearStr, monthStr] = todayWib.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const prev = new Date(year, month - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export function getDefaultTutupBukuPeriode(todayWib: string): string {
  const [yearStr, monthStr, dayStr] = todayWib.split('-');
  const day = Number(dayStr);
  if (day <= 10) {
    return getPreviousPeriodeWib(todayWib);
  }
  return `${yearStr}-${monthStr}`;
}

export function isAllowedAvatarUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.supabase.co') &&
      parsed.pathname.startsWith('/storage/')
    );
  } catch {
    return false;
  }
}

export function EmployeeAvatar({
  nama,
  avatarUrl,
  size = 'md',
}: {
  nama: string;
  avatarUrl: string | null;
  size?: 'sm' | 'md';
}) {
  const [imgError, setImgError] = useState(false);
  const initial = (nama || '?').trim().charAt(0).toUpperCase() || '?';
  const canRenderImage = !imgError && isAllowedAvatarUrl(avatarUrl);
  const sizeClass = size === 'sm' ? 'h-9 w-9 text-xs' : 'h-11 w-11 text-sm';
  const imgSize = size === 'sm' ? '36px' : '44px';

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-brand-100/60 bg-brand-50 font-bold text-brand-700 dark:border-brand-800/60 dark:bg-brand-900/30 dark:text-brand-300 ${sizeClass}`}
    >
      {canRenderImage ? (
        <Image
          src={avatarUrl}
          alt={nama || 'Karyawan'}
          fill
          sizes={imgSize}
          className="object-cover"
          onError={() => setImgError(true)}
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </div>
  );
}

export function StatusKaryawanBadge({ status }: { status: 'aktif' | 'nonaktif' }) {
  const isAktif = status === 'aktif';
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        isAktif
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
          : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          isAktif ? 'bg-emerald-500' : 'bg-neutral-400 dark:bg-neutral-500'
        }`}
      />
      {isAktif ? 'Aktif' : 'Nonaktif'}
    </span>
  );
}

export function PendingCountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 tabular-nums dark:bg-amber-900/40 dark:text-amber-300">
      <IconClock className="h-3 w-3 shrink-0" stroke={2} aria-hidden="true" />
      {count} pending
    </span>
  );
}

export function SaldoDisplay({
  saldo,
  compact = false,
}: {
  saldo: number;
  compact?: boolean;
}) {
  const isDebt = saldo < 0;
  const isCredit = saldo > 0;
  const label = isDebt ? 'Kasbon' : isCredit ? 'Dompet' : 'Lunas';

  return (
    <div className="flex flex-col items-end">
      <span
        className={`mb-0.5 text-[10px] font-bold tracking-wider uppercase ${
          isDebt
            ? 'text-rose-600/80 dark:text-rose-400/80'
            : isCredit
              ? 'text-emerald-600/80 dark:text-emerald-400/80'
              : 'text-neutral-500 dark:text-neutral-400'
        }`}
      >
        {label}
      </span>
      <span
        className={`font-black tabular-nums ${compact ? 'text-sm' : 'text-sm'} ${
          isDebt
            ? 'text-rose-600 dark:text-rose-400'
            : isCredit
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-neutral-500 dark:text-neutral-400'
        }`}
      >
        {isDebt ? `-${formatCurrency(Math.abs(saldo))}` : formatCurrency(saldo)}
      </span>
    </div>
  );
}
