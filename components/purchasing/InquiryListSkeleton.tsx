'use client';

import React from 'react';

export function InquiryListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat daftar inquiry">
      {/* Desktop Table Skeleton */}
      <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white md:block dark:border-neutral-800 dark:bg-neutral-900">
        <div className="grid grid-cols-7 gap-4 border-b border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-800/60">
          {Array.from({ length: 7 }).map((_, idx) => (
            <div
              key={idx}
              className="h-3 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700"
            />
          ))}
        </div>
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {Array.from({ length: 5 }).map((_, rowIdx) => (
            <div key={rowIdx} className="grid grid-cols-7 items-center gap-4 px-4 py-3.5">
              <div className="space-y-1.5">
                <div className="h-3.5 w-28 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                <div className="h-3 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3.5 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                <div className="h-3 w-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              </div>
              <div className="h-3.5 w-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              <div className="h-3.5 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              <div className="mx-auto space-y-1.5 text-center">
                <div className="mx-auto h-3.5 w-8 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                <div className="mx-auto h-3 w-16 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              </div>
              <div className="h-5 w-20 animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-700" />
              <div className="ml-auto h-3.5 w-16 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
            </div>
          ))}
        </div>
      </div>

      {/* Mobile Cards Skeleton */}
      <div className="space-y-2.5 md:hidden">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="h-3 w-28 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                <div className="h-4 w-36 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </div>
              <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-700" />
            </div>
            <div className="mt-3 flex gap-2">
              <div className="h-3 w-16 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              <div className="h-3 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              <div className="h-3 w-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
