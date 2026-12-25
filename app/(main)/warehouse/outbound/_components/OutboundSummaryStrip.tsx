'use client';

import React from 'react';
import {
  IconClock,
  IconCircleCheck,
  IconPackageExport,
  IconCurrencyDollar,
  IconRefresh,
} from '@tabler/icons-react';
import { formatCurrency } from '@/lib/utils';

interface OutboundSummaryData {
  counts: { ALL: number; DRAFT: number; APPROVED: number; REJECTED: number };
  totalQty: number;
  totalNominal: number;
  isCapped: boolean;
}

interface OutboundSummaryStripProps {
  summary: OutboundSummaryData | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onClickDraft: () => void;
  onClickApproved: () => void;
}

export function OutboundSummaryStrip({
  summary,
  isLoading,
  isError,
  onRetry,
  onClickDraft,
  onClickApproved,
}: OutboundSummaryStripProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-neutral-200/70 bg-white p-3.5 dark:border-neutral-800/70 dark:bg-neutral-900"
          >
            <div className="skeleton-shimmer h-3 w-24 rounded-full" />
            <div className="skeleton-shimmer mt-2.5 h-6 w-20 rounded-lg" />
            <div className="skeleton-shimmer mt-1.5 h-2.5 w-28 rounded-full" />
          </div>
        ))}
      </div>
    );
  }

  if (isError || !summary) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
        <span>Ringkasan KPI belum dapat dimuat. Daftar dokumen tetap dapat digunakan.</span>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200 dark:hover:bg-amber-900/60"
        >
          <IconRefresh size={13} aria-hidden="true" />
          Coba Lagi
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
      <button
        type="button"
        onClick={onClickDraft}
        className="group rounded-2xl border border-amber-200/70 bg-white p-3.5 text-left transition-all hover:border-amber-300 hover:bg-amber-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:scale-[0.99] dark:border-amber-900/50 dark:bg-neutral-900 dark:hover:border-amber-700/70 dark:hover:bg-amber-950/20"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
            Menunggu Acc
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <IconClock size={15} stroke={2} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums sm:text-2xl dark:text-white">
          {summary.counts.DRAFT}{' '}
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">dok</span>
        </p>
        <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
          Klik untuk tinjau antrean
        </p>
      </button>

      <button
        type="button"
        onClick={onClickApproved}
        className="group rounded-2xl border border-emerald-200/70 bg-white p-3.5 text-left transition-all hover:border-emerald-300 hover:bg-emerald-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:scale-[0.99] dark:border-emerald-900/50 dark:bg-neutral-900 dark:hover:border-emerald-700/70 dark:hover:bg-emerald-950/20"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
            Disetujui
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <IconCircleCheck size={15} stroke={2} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums sm:text-2xl dark:text-white">
          {summary.counts.APPROVED}{' '}
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">dok</span>
        </p>
        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
          Stok telah dipotong
        </p>
      </button>

      <div className="rounded-2xl border border-neutral-200/70 bg-white p-3.5 dark:border-neutral-800/70 dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
            Total Unit Keluar
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
            <IconPackageExport size={15} stroke={2} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums sm:text-2xl dark:text-white">
          {summary.totalQty.toLocaleString('id-ID')}
          {summary.isCapped ? '+' : ''}{' '}
          <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">unit</span>
        </p>
        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
          Dari dokumen disetujui{summary.isCapped ? ' (maks. 500 dok)' : ''}
        </p>
      </div>

      <div className="rounded-2xl border border-rose-200/70 bg-white p-3.5 dark:border-rose-900/50 dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
            Total Nilai HPP
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            <IconCurrencyDollar size={15} stroke={2} aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 truncate text-lg font-extrabold text-rose-700 tabular-nums sm:text-xl dark:text-rose-400">
          {formatCurrency(summary.totalNominal)}
          {summary.isCapped ? '+' : ''}
        </p>
        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
          Beban susut disetujui
        </p>
      </div>
    </div>
  );
}
