'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { toast } from 'sonner';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconChecklist,
  IconChevronDown,
  IconChevronUp,
  IconCircleX,
  IconX,
} from '@tabler/icons-react';
import { useIsAdmin } from '@/lib/auth';
import { useOnboardingStatus } from '@/lib/hooks/useOnboardingStatus';
import {
  dismissOnboardingBanner,
  hasOnboardingAutoExpandedInSession,
  isOnboardingBannerDismissed,
  isOnboardingReadyCached,
  markOnboardingAutoExpandedInSession,
  subscribeOnboardingStorage,
  type OnboardingCheckStatus,
} from '@/lib/onboarding/types';
import { Button, getButtonClassName } from '@/components/ui';

const emptySubscribe = () => () => {};

function shouldSkipFloatingFetch(): boolean {
  return isOnboardingBannerDismissed() || isOnboardingReadyCached();
}

function isHiddenRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname.startsWith('/admin/setup') || pathname.startsWith('/help');
}

function ItemStatusIcon({ status }: { status: OnboardingCheckStatus }) {
  if (status === 'ready') {
    return (
      <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
        <IconCheck size={12} stroke={2.6} />
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300">
        <IconAlertCircle size={12} stroke={2.2} />
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
        <IconAlertTriangle size={12} stroke={2.2} />
      </span>
    );
  }
  return (
    <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-neutral-200 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
      <IconCircleX size={12} stroke={2} />
    </span>
  );
}

export function FloatingOnboardingChecklist() {
  const pathname = usePathname();
  const isAdminUser = useIsAdmin();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const skipFetch = useSyncExternalStore(
    subscribeOnboardingStorage,
    shouldSkipFloatingFetch,
    () => true,
  );
  const canAutoExpand = useSyncExternalStore(
    emptySubscribe,
    () => !hasOnboardingAutoExpandedInSession(),
    () => false,
  );
  const [initialPath] = useState<string | null>(pathname);
  const [userInteracted, setUserInteracted] = useState(false);
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const prevCompletedRef = useRef<number | null>(null);

  const hiddenByRoute = isHiddenRoute(pathname);
  const shouldFetch = mounted && isAdminUser && !hiddenByRoute && !skipFetch;
  const { data, isLoading, isError } = useOnboardingStatus({
    enabled: shouldFetch,
    refetchOnWindowFocus: false,
  });

  const canRenderWidget = Boolean(
    mounted &&
      isAdminUser &&
      !hiddenByRoute &&
      !skipFetch &&
      !isLoading &&
      !isError &&
      data &&
      !data.summary.isReadyForOperations &&
      data.summary.requiredTotal > 0,
  );

  const isAutoExpanded = Boolean(
    canRenderWidget && !userInteracted && canAutoExpand && pathname === initialPath,
  );
  const isExpanded = isAutoExpanded || (expandedPath !== null && expandedPath === pathname);

  // Tandai sessionStorage setelah widget benar-benar auto-expand 1x pada sesi ini
  useEffect(() => {
    if (isAutoExpanded) {
      markOnboardingAutoExpandedInSession();
    }
  }, [isAutoExpanded]);

  // Tutup card dengan tombol Escape
  useEffect(() => {
    if (!isExpanded) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserInteracted(true);
        setExpandedPath(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExpanded]);

  // Toast singkat ketika progres item wajib bertambah
  useEffect(() => {
    if (!data) return;
    const { requiredCompleted, requiredTotal } = data.summary;
    const prev = prevCompletedRef.current;
    prevCompletedRef.current = requiredCompleted;

    if (prev !== null && requiredCompleted > prev) {
      if (requiredTotal > 0 && requiredCompleted === requiredTotal) {
        toast.success('Semua setup wajib selesai! Environment siap beroperasi.');
      } else {
        toast.success(
          `Setup awal diperbarui: ${requiredCompleted}/${requiredTotal} item wajib selesai.`,
        );
      }
    }
  }, [data]);

  if (!canRenderWidget || !data) {
    return null;
  }

  const { requiredCompleted, requiredTotal } = data.summary;

  const requiredItems = data.items.filter((item) => item.tier === 'required');
  const progressPercent = Math.round((requiredCompleted / requiredTotal) * 100);

  const handleDismiss = () => {
    setUserInteracted(true);
    setExpandedPath(null);
    dismissOnboardingBanner();
  };

  const handleCollapse = () => {
    setUserInteracted(true);
    setExpandedPath(null);
  };

  const handleToggle = () => {
    const nextOpen = !isExpanded;
    setUserInteracted(true);
    setExpandedPath(nextOpen ? (pathname ?? '/') : null);
  };

  return (
    <aside
      aria-label="Checklist setup awal environment"
      className="fixed right-4 bottom-20 z-[60] flex flex-col items-end print:hidden lg:right-5 lg:bottom-5"
    >
      {isExpanded && (
        <div
          id="floating-onboarding-panel"
          className="animate-fade-in-up mb-3 w-[min(calc(100vw-2rem),23rem)] overflow-hidden rounded-2xl border border-amber-300/80 bg-white shadow-2xl dark:border-amber-600/60 dark:bg-neutral-900 dark:shadow-black/60"
        >
          {/* Header */}
          <div className="border-b border-amber-200/80 bg-amber-50 px-4 py-3 dark:border-amber-800/60 dark:bg-amber-900/35">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-800 dark:bg-amber-500/25 dark:text-amber-300">
                  <IconChecklist size={18} stroke={2} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                    Setup Awal ({requiredCompleted}/{requiredTotal} Wajib)
                  </h2>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-300">
                    Otomatis diperbarui saat data disimpan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCollapse}
                aria-label="Perkecil checklist setup awal"
                className="rounded-lg p-1 text-neutral-600 transition-colors hover:bg-amber-200/70 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-neutral-300 dark:hover:bg-amber-800/50 dark:hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-200 dark:bg-amber-950/90">
              <div
                className="h-full rounded-full bg-amber-600 transition-all duration-300 dark:bg-amber-400"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* List 4 Item Wajib */}
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {requiredItems.map((item) => {
              const isActive = item.href ? pathname?.startsWith(item.href) : false;
              return (
                <li key={item.id} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ItemStatusIcon status={item.status} />
                      <div className="min-w-0">
                        <p
                          className={`truncate text-xs font-semibold ${
                            item.status === 'ready'
                              ? 'text-neutral-500 line-through dark:text-neutral-400'
                              : 'text-neutral-900 dark:text-white'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                          {item.summary}
                        </p>
                      </div>
                    </div>

                    {item.href && item.status !== 'ready' && !isActive && (
                      <Link
                        href={item.href}
                        className="inline-flex flex-shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-brand-600 transition-colors hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-950/40"
                      >
                        Atur
                        <IconArrowRight size={12} />
                      </Link>
                    )}
                    {isActive && item.status !== 'ready' && (
                      <span className="flex-shrink-0 rounded-md bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                        Di sini
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 border-t border-neutral-100 bg-neutral-50/80 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/80">
            <Button variant="ghost" size="sm" onClick={handleDismiss}>
              Sembunyikan 24 jam
            </Button>
            <Link
              href="/admin/setup"
              className={getButtonClassName({ variant: 'primary', size: 'sm' })}
            >
              Lihat semua
              <IconArrowRight size={14} />
            </Link>
          </div>
        </div>
      )}

      {/* Floating Toggle Pill (high-contrast solid amber for light & dark mode) */}
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isExpanded}
        aria-controls="floating-onboarding-panel"
        className="relative inline-flex items-center gap-2 rounded-full bg-amber-500 px-4 py-2.5 text-sm font-bold text-neutral-950 shadow-xl shadow-amber-500/30 ring-2 ring-white/90 transition-all hover:bg-amber-400 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none active:scale-95 dark:bg-amber-400 dark:text-neutral-950 dark:shadow-amber-400/25 dark:ring-neutral-950 dark:hover:bg-amber-300"
      >
        <span className="relative flex h-2.5 w-2.5 flex-shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-rose-600 opacity-80 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
        </span>
        <IconChecklist size={18} stroke={2.2} />
        <span>
          Setup Awal · {requiredCompleted}/{requiredTotal}
        </span>
        {isExpanded ? <IconChevronDown size={16} /> : <IconChevronUp size={16} />}
      </button>
    </aside>
  );
}
