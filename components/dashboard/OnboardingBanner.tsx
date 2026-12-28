'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { IconArrowRight, IconChecklist, IconX } from '@tabler/icons-react';
import { useIsAdmin } from '@/lib/auth';
import { useOnboardingStatus } from '@/lib/hooks/useOnboardingStatus';
import {
  dismissOnboardingBanner,
  isOnboardingBannerDismissed,
  isOnboardingReadyCached,
} from '@/lib/onboarding/types';
import { Button, getButtonClassName } from '@/components/ui';

const emptySubscribe = () => () => {};

function shouldSkipDashboardFetch(): boolean {
  return isOnboardingBannerDismissed() || isOnboardingReadyCached();
}

export function OnboardingBanner() {
  const isAdminUser = useIsAdmin();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const skipInitialFetch = useSyncExternalStore(
    emptySubscribe,
    shouldSkipDashboardFetch,
    () => true,
  );
  const [dismissedLocally, setDismissedLocally] = useState(false);

  const shouldFetch = mounted && isAdminUser && !skipInitialFetch && !dismissedLocally;
  const { data, isLoading, isError } = useOnboardingStatus({
    enabled: shouldFetch,
    refetchOnWindowFocus: false,
  });

  if (!mounted || !isAdminUser || skipInitialFetch || dismissedLocally) {
    return null;
  }

  if (isLoading || isError || !data) {
    return null;
  }

  const { requiredCompleted, requiredTotal, isReadyForOperations } = data.summary;
  if (isReadyForOperations || requiredTotal === 0) {
    return null;
  }

  const missingRequired = data.items
    .filter((item) => item.tier === 'required' && item.status !== 'ready')
    .map((item) => item.title);
  const progressPercent = Math.round((requiredCompleted / requiredTotal) * 100);

  const handleDismiss = () => {
    dismissOnboardingBanner();
    setDismissedLocally(true);
  };

  return (
    <section
      aria-label="Checklist setup awal environment"
      className="mb-6 rounded-xl border border-amber-200 bg-amber-50/90 p-4 shadow-sm dark:border-amber-800/60 dark:bg-amber-950/30"
    >
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
            <IconChecklist size={20} stroke={1.85} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
                Setup Awal Belum Lengkap ({requiredCompleted}/{requiredTotal} Wajib)
              </h4>
            </div>
            {missingRequired.length > 0 && (
              <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
                Belum siap: {missingRequired.join(', ')}.
              </p>
            )}
            <div className="mt-2.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-amber-200/80 dark:bg-amber-900/60">
              <div
                className="h-full rounded-full bg-amber-600 transition-all duration-300 dark:bg-amber-400"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <Button variant="ghost" size="sm" onClick={handleDismiss}>
            Nanti saja
          </Button>
          <Link
            href="/admin/setup"
            className={getButtonClassName({ variant: 'primary', size: 'sm' })}
          >
            Lanjutkan Setup
            <IconArrowRight size={16} />
          </Link>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Tutup banner setup awal"
            className="ml-1 rounded-lg p-1 text-neutral-500 transition-colors hover:bg-amber-100 hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-amber-900/40 dark:hover:text-white"
          >
            <IconX size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}
