'use client';

import React, { useState, useRef, useEffect, useId } from 'react';
import { IconAdjustmentsHorizontal, IconRotate } from '@tabler/icons-react';
import { Button } from '@/components/ui';
import {
  AnalyticsThresholds,
  DEFAULT_ANALYTICS_THRESHOLDS,
} from '@/lib/analytics/thresholds';

interface AlertThresholdPopoverProps {
  thresholds: AnalyticsThresholds;
  onChange: (next: Partial<AnalyticsThresholds>) => void;
  onReset: () => void;
}

export function AlertThresholdPopover({
  thresholds,
  onChange,
  onReset,
}: AlertThresholdPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const baseId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const isModified =
    thresholds.criticalStockDays !== DEFAULT_ANALYTICS_THRESHOLDS.criticalStockDays ||
    thresholds.warningStockDays !== DEFAULT_ANALYTICS_THRESHOLDS.warningStockDays ||
    thresholds.lowMarginPct !== DEFAULT_ANALYTICS_THRESHOLDS.lowMarginPct ||
    thresholds.returnRateWarningPct !== DEFAULT_ANALYTICS_THRESHOLDS.returnRateWarningPct;

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label="Pengaturan Ambang Alert"
        title="Pengaturan Ambang Alert"
        className="relative h-9 gap-1.5 px-2.5"
      >
        <IconAdjustmentsHorizontal size={17} stroke={1.75} />
        <span className="hidden sm:inline">Ambang</span>
        {isModified && (
          <span
            className="bg-brand-500 h-2 w-2 rounded-full"
            aria-label="Ambang kustom aktif"
          />
        )}
      </Button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Pengaturan Ambang Batas Alert"
          className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
        >
          <div className="mb-3 flex items-center justify-between border-b border-neutral-100 pb-2 dark:border-neutral-800">
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
              Ambang Batas Peringatan
            </h4>
            <button
              type="button"
              onClick={onReset}
              className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 text-xs font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
            >
              <IconRotate size={13} />
              Reset
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label
                htmlFor={`${baseId}-crit`}
                className="mb-1 block font-medium text-neutral-700 dark:text-neutral-300"
              >
                Stok Kritis (&lt; hari habis)
              </label>
              <input
                id={`${baseId}-crit`}
                type="number"
                min={1}
                max={90}
                value={thresholds.criticalStockDays}
                onChange={(e) => onChange({ criticalStockDays: Number(e.target.value) })}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-sm font-semibold text-neutral-900 tabular-nums focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor={`${baseId}-warn`}
                className="mb-1 block font-medium text-neutral-700 dark:text-neutral-300"
              >
                Stok Waspada (&lt; hari habis)
              </label>
              <input
                id={`${baseId}-warn`}
                type="number"
                min={thresholds.criticalStockDays}
                max={180}
                value={thresholds.warningStockDays}
                onChange={(e) => onChange({ warningStockDays: Number(e.target.value) })}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-sm font-semibold text-neutral-900 tabular-nums focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor={`${baseId}-margin`}
                className="mb-1 block font-medium text-neutral-700 dark:text-neutral-300"
              >
                Margin Rendah (&lt; %)
              </label>
              <input
                id={`${baseId}-margin`}
                type="number"
                min={0}
                max={80}
                step={0.5}
                value={thresholds.lowMarginPct}
                onChange={(e) => onChange({ lowMarginPct: Number(e.target.value) })}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-sm font-semibold text-neutral-900 tabular-nums focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor={`${baseId}-ret`}
                className="mb-1 block font-medium text-neutral-700 dark:text-neutral-300"
              >
                Waspada Retur (&gt; % omzet)
              </label>
              <input
                id={`${baseId}-ret`}
                type="number"
                min={0.1}
                max={50}
                step={0.1}
                value={thresholds.returnRateWarningPct}
                onChange={(e) => onChange({ returnRateWarningPct: Number(e.target.value) })}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-sm font-semibold text-neutral-900 tabular-nums focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
              />
            </div>
          </div>

          <p className="mt-3 text-[11px] text-neutral-500 dark:text-neutral-400">
            Disimpan otomatis di perangkat ini.
          </p>
        </div>
      )}
    </div>
  );
}
