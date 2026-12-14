'use client';

import React, { useState } from 'react';
import { IconCheck, IconTrash, IconX } from '@tabler/icons-react';
import { Button } from '@/components/ui';

export interface StockOpnameReasonOption {
  value: string;
  label: string;
}

interface StockOpnameBulkActionBarProps {
  selectedCount: number;
  eligibleReasonCount: number;
  reasonOptions: StockOpnameReasonOption[];
  disabled?: boolean;
  deleting?: boolean;
  onApplyReason: (reason: string) => void;
  onRequestDelete: () => void;
  onClearSelection: () => void;
}

export function StockOpnameBulkActionBar({
  selectedCount,
  eligibleReasonCount,
  reasonOptions,
  disabled = false,
  deleting = false,
  onApplyReason,
  onRequestDelete,
  onClearSelection,
}: StockOpnameBulkActionBarProps) {
  const [selectedReason, setSelectedReason] = useState('');

  if (selectedCount === 0) return null;

  const isBusy = disabled || deleting;
  const canApplyReason = !isBusy && eligibleReasonCount > 0 && selectedReason !== '';

  const handleApply = () => {
    if (!canApplyReason) return;
    onApplyReason(selectedReason);
    setSelectedReason('');
  };

  return (
    <div
      className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-brand-200 bg-brand-50/90 px-3.5 py-2.5 shadow-sm backdrop-blur-md lg:flex-row lg:items-center lg:justify-between lg:px-4 dark:border-brand-900/50 dark:bg-brand-950/40"
      role="region"
      aria-label="Aksi massal item stock opname"
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-500 px-1.5 text-xs font-bold text-white">
          {selectedCount}
        </span>
        <span className="font-semibold text-brand-800 dark:text-brand-200">Barang Dipilih</span>
        {eligibleReasonCount < selectedCount && (
          <span className="rounded-md bg-white/70 px-2 py-0.5 text-xs font-medium text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300">
            {eligibleReasonCount} berselisih
          </span>
        )}
        <button
          type="button"
          onClick={onClearSelection}
          disabled={isBusy}
          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-neutral-600 transition-colors hover:bg-white/70 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-50 lg:ml-1 dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-white"
        >
          <IconX size={14} />
          <span>Batal Pilih</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Pilih alasan selisih massal"
          value={selectedReason}
          onChange={(e) => setSelectedReason(e.target.value)}
          disabled={isBusy || eligibleReasonCount === 0}
          className="focus:ring-brand-500 min-w-[180px] flex-1 rounded-lg border border-brand-200/80 bg-white px-2.5 py-1.5 text-sm text-neutral-800 focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial dark:border-brand-800/60 dark:bg-neutral-900 dark:text-neutral-100"
        >
          <option value="">-- Pilih Alasan Massal --</option>
          {reasonOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={handleApply}
          disabled={!canApplyReason}
          leftIcon={<IconCheck size={15} />}
          className="shadow-2xs whitespace-nowrap"
        >
          Terapkan
        </Button>

        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={onRequestDelete}
          loading={deleting}
          disabled={isBusy}
          leftIcon={<IconTrash size={15} />}
          className="shadow-2xs whitespace-nowrap"
        >
          Hapus
        </Button>
      </div>
    </div>
  );
}
