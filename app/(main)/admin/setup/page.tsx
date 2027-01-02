'use client';

import Link from 'next/link';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconChecklist,
  IconCircleX,
  IconRefresh,
  IconShieldLock,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Badge,
  Button,
  Card,
  PageLoadingSpinner,
  getButtonClassName,
} from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { useOnboardingStatus } from '@/lib/hooks/useOnboardingStatus';
import { formatTimeWIB } from '@/lib/utils';
import type {
  OnboardingCheckItem,
  OnboardingCheckStatus,
  OnboardingTier,
} from '@/lib/onboarding/types';

const TIER_CONFIG: Array<{
  tier: OnboardingTier;
  title: string;
  subtitle: string;
  accentClass: string;
  barClass: string;
}> = [
  {
    tier: 'required',
    title: 'Wajib',
    subtitle: 'Prasyarat inti agar pembelian, stok, dan login kasir berjalan lancar.',
    accentClass: 'text-amber-700 dark:text-amber-300',
    barClass: 'bg-amber-500 dark:bg-amber-400',
  },
  {
    tier: 'recommended',
    title: 'Disarankan',
    subtitle: 'Melengkapi operasional staf, payroll, saldo awal, dan template cetak.',
    accentClass: 'text-sky-700 dark:text-sky-300',
    barClass: 'bg-sky-500 dark:bg-sky-400',
  },
  {
    tier: 'optional',
    title: 'Opsional',
    subtitle: 'Integrasi lanjutan seperti OCR nota, WhatsApp Bridge, QRIS, dan loyalty.',
    accentClass: 'text-neutral-700 dark:text-neutral-300',
    barClass: 'bg-neutral-500 dark:bg-neutral-400',
  },
];

function StatusBadge({ status }: { status: OnboardingCheckStatus }) {
  if (status === 'ready') {
    return (
      <Badge variant="success" size="sm">
        <IconCheck size={12} className="mr-1" />
        Siap
      </Badge>
    );
  }
  if (status === 'partial') {
    return (
      <Badge variant="warning" size="sm">
        <IconAlertTriangle size={12} className="mr-1" />
        Sebagian
      </Badge>
    );
  }
  if (status === 'error') {
    return (
      <Badge variant="danger" size="sm">
        <IconAlertCircle size={12} className="mr-1" />
        Gagal Cek
      </Badge>
    );
  }
  return (
    <Badge variant="default" size="sm">
      <IconCircleX size={12} className="mr-1" />
      Belum Siap
    </Badge>
  );
}

function StatusIcon({ status, tier }: { status: OnboardingCheckStatus; tier: OnboardingTier }) {
  if (status === 'ready') {
    return (
      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
        <IconCheck size={18} stroke={2.2} />
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
        <IconAlertCircle size={18} stroke={2} />
      </div>
    );
  }
  if (status === 'partial' || tier === 'required') {
    return (
      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
        <IconAlertTriangle size={18} stroke={2} />
      </div>
    );
  }
  return (
    <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
      <IconCircleX size={18} stroke={1.8} />
    </div>
  );
}

function ChecklistItemRow({ item }: { item: OnboardingCheckItem }) {
  return (
    <div className="flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <StatusIcon status={item.status} tier={item.tier} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                {item.title}
              </h3>
              <StatusBadge status={item.status} />
            </div>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
              {item.description}
            </p>
            <p className="mt-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {item.summary}
            </p>
          </div>
        </div>

        {item.href && (
          <div className="pl-12 sm:flex-shrink-0 sm:pl-0">
            <Link
              href={item.href}
              className={getButtonClassName({
                variant: item.status === 'ready' ? 'ghost' : 'secondary',
                size: 'sm',
              })}
            >
              {item.actionLabel || 'Atur'}
              <IconArrowRight size={15} />
            </Link>
          </div>
        )}
      </div>

      {item.subItems && item.subItems.length > 0 && (
        <ul className="ml-12 divide-y divide-neutral-100 rounded-lg border border-neutral-200/80 bg-neutral-50/70 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/50">
          {item.subItems.map((sub) => (
            <li
              key={sub.key}
              className="flex flex-col justify-between gap-2 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full ${
                    sub.ready
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                      : 'bg-neutral-200 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}
                >
                  {sub.ready ? <IconCheck size={11} stroke={2.5} /> : <IconCircleX size={11} />}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-neutral-800 dark:text-neutral-100">
                    {sub.label}
                  </p>
                  {sub.detail && (
                    <p className="text-neutral-500 dark:text-neutral-400">{sub.detail}</p>
                  )}
                </div>
              </div>

              {sub.href && (
                <Link
                  href={sub.href}
                  className="inline-flex flex-shrink-0 items-center gap-1 font-semibold text-brand-600 hover:underline dark:text-brand-400"
                >
                  {sub.actionLabel || 'Atur'}
                  <IconArrowRight size={13} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SetupAccessDenied() {
  return (
    <AmbientLayout>
      <Card className="mx-auto mt-12 max-w-md p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-300">
          <IconShieldLock size={24} />
        </div>
        <h1 className="text-lg font-bold text-neutral-900 dark:text-white">
          Akses Khusus Administrator
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Halaman checklist setup awal environment hanya dapat diakses oleh akun Admin.
        </p>
        <div className="mt-4">
          <Link href="/dashboard" className={getButtonClassName({ variant: 'primary', size: 'sm' })}>
            Kembali ke Dashboard
          </Link>
        </div>
      </Card>
    </AmbientLayout>
  );
}

function SetupContent() {
  const { data, isLoading, isFetching, isError, error, refetch } = useOnboardingStatus({
    refetchOnWindowFocus: true,
  });

  if (isLoading) {
    return <PageLoadingSpinner />;
  }

  if (isError || !data) {
    return (
      <AmbientLayout>
        <Card className="mx-auto mt-10 max-w-lg p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-300">
            <IconAlertCircle size={24} />
          </div>
          <h1 className="text-lg font-bold text-neutral-900 dark:text-white">
            Gagal Memuat Status Setup Awal
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {error instanceof Error ? error.message : 'Terjadi kesalahan saat memeriksa environment.'}
          </p>
          <div className="mt-4 flex justify-center">
            <Button size="sm" onClick={() => void refetch()}>
              <IconRefresh size={16} />
              Coba Lagi
            </Button>
          </div>
        </Card>
      </AmbientLayout>
    );
  }

  const tierProgress: Record<OnboardingTier, { completed: number; total: number }> = {
    required: {
      completed: data.summary.requiredCompleted,
      total: data.summary.requiredTotal,
    },
    recommended: {
      completed: data.summary.recommendedCompleted,
      total: data.summary.recommendedTotal,
    },
    optional: {
      completed: data.summary.optionalCompleted,
      total: data.summary.optionalTotal,
    },
  };

  return (
    <AmbientLayout>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 pb-8">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">
                <IconChecklist size={22} />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 sm:text-2xl dark:text-white">
                  Setup Awal Environment
                </h1>
                <p className="text-xs text-neutral-500 sm:text-sm dark:text-neutral-400">
                  Checklist kesiapan data dasar dan konfigurasi sistem. Terakhir dicek pukul{' '}
                  {formatTimeWIB(data.checkedAt)} WIB.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant={data.summary.isReadyForOperations ? 'success' : 'warning'}
              size="md"
            >
              {data.summary.isReadyForOperations ? 'Siap Beroperasi' : 'Perlu Dilengkapi'}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              <IconRefresh size={16} className={isFetching ? 'animate-spin' : ''} />
              {isFetching ? 'Memeriksa...' : 'Cek Ulang'}
            </Button>
          </div>
        </div>

        {/* Tier Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {TIER_CONFIG.map((cfg) => {
            const { completed, total } = tierProgress[cfg.tier];
            const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
            return (
              <Card key={cfg.tier} className="p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`text-xs font-bold tracking-wider uppercase ${cfg.accentClass}`}>
                    {cfg.title}
                  </span>
                  <span className="text-lg font-black text-neutral-900 dark:text-white">
                    {completed}/{total}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${cfg.barClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                  {cfg.subtitle}
                </p>
              </Card>
            );
          })}
        </div>

        {/* Checklist Groups */}
        {TIER_CONFIG.map((cfg) => {
          const items = data.items.filter((item) => item.tier === cfg.tier);
          return (
            <section key={cfg.tier} aria-labelledby={`tier-heading-${cfg.tier}`}>
              <div className="mb-2.5 flex items-center justify-between">
                <h2
                  id={`tier-heading-${cfg.tier}`}
                  className="text-sm font-bold tracking-wide text-neutral-800 uppercase dark:text-neutral-200"
                >
                  {cfg.title}
                </h2>
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  {tierProgress[cfg.tier].completed} dari {tierProgress[cfg.tier].total} siap
                </span>
              </div>
              <Card className="divide-y divide-neutral-100 overflow-hidden dark:divide-neutral-800">
                {items.map((item) => (
                  <ChecklistItemRow key={item.id} item={item} />
                ))}
              </Card>
            </section>
          );
        })}
      </div>
    </AmbientLayout>
  );
}

export default function AdminSetupPage() {
  return (
    <RoleGuard
      mode="page"
      roles={['admin']}
      loadingFallback={<PageLoadingSpinner />}
      fallback={<SetupAccessDenied />}
    >
      <SetupContent />
    </RoleGuard>
  );
}
