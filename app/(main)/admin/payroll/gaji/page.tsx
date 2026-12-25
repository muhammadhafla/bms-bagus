import { Suspense } from 'react';
import AdminGajiClient from './AdminGajiClient';

export const metadata = {
  title: 'Penggajian & Saldo',
};

function AdminGajiSkeleton() {
  return (
    <div
      className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-3 pt-1 pb-20 md:px-6 md:pt-4"
      aria-busy="true"
      aria-label="Memuat halaman Penggajian dan Saldo"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
          <div className="h-4 w-72 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800/80" />
        </div>
        <div className="flex gap-2">
          <div className="h-11 w-11 animate-pulse rounded-xl bg-neutral-100 sm:w-28 dark:bg-neutral-800" />
          <div className="h-11 flex-1 animate-pulse rounded-xl bg-neutral-200 sm:w-44 sm:flex-none dark:bg-neutral-800" />
        </div>
      </div>

      <div className="h-44 w-full animate-pulse rounded-3xl bg-neutral-200 md:hidden dark:bg-neutral-800" />
      <div className="hidden gap-3 md:grid md:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
          />
        ))}
      </div>
      <div className="h-12 w-full animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
      <div className="h-11 w-full animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
      <div className="space-y-2.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="h-14 w-full animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800"
          />
        ))}
      </div>
    </div>
  );
}

export default function AdminGajiPage() {
  return (
    <Suspense fallback={<AdminGajiSkeleton />}>
      <AdminGajiClient />
    </Suspense>
  );
}
