'use client';

import React from 'react';
import {
  IconBan,
  IconCategory,
  IconCheck,
  IconClipboardList,
  IconGift,
  IconGitMerge,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import Button from '@/components/ui/Button';

interface InventoryBulkActionBarProps {
  selectedCount: number;
  activeSelectedCount: number;
  discontinuedSelectedCount: number;
  isAdminUser: boolean;
  canEdit: boolean;
  isBulkSnoozing: boolean;
  showBulkSnoozeOpts: boolean;
  onToggleBulkSnoozeOpts: () => void;
  bulkSnoozeRef: React.RefObject<HTMLDivElement | null>;
  onOpenBulkCategory: () => void;
  onOpenBulkComplimentary?: () => void;
  onCreateInquiry?: () => void;
  onOpenBulkMerge: () => void;
  onOpenBulkDelete: () => void;
  onOpenBulkDiscontinue: () => void;
  onOpenBulkReactivate: () => void;
  onClearSelection: () => void;
  onBulkSnooze: (days: number) => void;
}

export function InventoryBulkActionBar({
  selectedCount,
  activeSelectedCount,
  discontinuedSelectedCount,
  isAdminUser,
  canEdit,
  isBulkSnoozing,
  showBulkSnoozeOpts,
  onToggleBulkSnoozeOpts,
  bulkSnoozeRef,
  onOpenBulkCategory,
  onOpenBulkComplimentary,
  onCreateInquiry,
  onOpenBulkMerge,
  onOpenBulkDelete,
  onOpenBulkDiscontinue,
  onOpenBulkReactivate,
  onClearSelection,
  onBulkSnooze,
}: InventoryBulkActionBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className="mb-4 hidden flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 shadow-sm lg:flex dark:border-brand-900/50 dark:bg-brand-900/20">
      <div className="flex items-center gap-2.5 text-sm font-semibold text-brand-700 dark:text-brand-300">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-100 px-1.5 text-xs dark:bg-brand-800">
          {selectedCount}
        </span>
        <span>Barang Dipilih</span>
        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-neutral-600 transition-colors hover:bg-white/70 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-white"
        >
          <IconX size={14} />
          <span>Batal Pilih</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {canEdit && (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenBulkCategory}
              leftIcon={<IconCategory size={16} />}
              className="shadow-2xs whitespace-nowrap"
            >
              Ganti Kategori
            </Button>
            {onCreateInquiry && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onCreateInquiry}
                leftIcon={<IconClipboardList size={16} />}
                className="shadow-2xs whitespace-nowrap"
              >
                Buat Inquiry
              </Button>
            )}
            {onOpenBulkComplimentary && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onOpenBulkComplimentary}
                leftIcon={<IconGift size={16} />}
                className="shadow-2xs whitespace-nowrap"
              >
                Atur Pelengkap
              </Button>
            )}
          </>
        )}

        {isAdminUser && (
          <>
            {activeSelectedCount > 0 && (
              <Button
                variant="warning"
                size="sm"
                onClick={onOpenBulkDiscontinue}
                leftIcon={<IconBan size={16} />}
                className="shadow-2xs whitespace-nowrap"
              >
                {discontinuedSelectedCount > 0
                  ? `Discontinue (${activeSelectedCount})`
                  : 'Discontinue Massal'}
              </Button>
            )}
            {discontinuedSelectedCount > 0 && (
              <Button
                variant="success"
                size="sm"
                onClick={onOpenBulkReactivate}
                leftIcon={<IconCheck size={16} />}
                className="shadow-2xs whitespace-nowrap"
              >
                {activeSelectedCount > 0
                  ? `Aktifkan (${discontinuedSelectedCount})`
                  : 'Aktifkan Massal'}
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenBulkMerge}
              leftIcon={<IconGitMerge size={16} />}
              className="shadow-2xs"
            >
              Gabung Massal (Merge)
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={onOpenBulkDelete}
              leftIcon={<IconTrash size={16} />}
              className="shadow-2xs"
            >
              Hapus Massal
            </Button>
          </>
        )}

        <div className="relative" ref={bulkSnoozeRef}>
          <Button
            variant="secondary"
            size="sm"
            onClick={onToggleBulkSnoozeOpts}
            className="border-brand-300 text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:text-brand-300 dark:hover:bg-brand-800"
          >
            🕒 Snooze Massal
          </Button>

          {showBulkSnoozeOpts && (
            <div className="shadow-elevated absolute right-0 top-10 z-30 w-40 rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-700 dark:bg-neutral-800">
              <p className="mb-2 px-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Pilih Durasi
              </p>
              <div className="flex flex-col gap-1">
                {[
                  { label: '1 Hari', days: 1, icon: '⏱️' },
                  { label: '3 Hari', days: 3, icon: '🚚' },
                  { label: '1 Minggu', days: 7, icon: '📅' },
                  { label: '1 Bulan', days: 30, icon: '📦' },
                ].map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => onBulkSnooze(opt.days)}
                    disabled={isBulkSnoozing}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-700"
                  >
                    <span className="text-base">{opt.icon}</span>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
