'use client';

import React, { useState } from 'react';
import { IconCheck, IconRotate, IconTrash, IconX } from '@tabler/icons-react';
import { Button } from '@/components/ui';
import { PriceInput } from '@/components/ui/PriceInput';
import { PercentInput } from './PercentInput';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';

interface PurchasingBulkActionBarProps {
  selectedCount: number;
  canViewHpp: boolean;
  onApplyDiscount: (value: number, mode: DiscountMode) => void;
  onResetDiscount: () => void;
  onRemoveSelected: () => void;
  onClearSelection: () => void;
}

export function PurchasingBulkActionBar({
  selectedCount,
  canViewHpp,
  onApplyDiscount,
  onResetDiscount,
  onRemoveSelected,
  onClearSelection,
}: PurchasingBulkActionBarProps) {
  const [mode, setMode] = useState<DiscountMode>('rp');
  const [value, setValue] = useState<number>(0);

  if (selectedCount === 0) return null;

  const handleModeChange = (nextMode: DiscountMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setValue(0);
  };

  const handleApply = () => {
    onApplyDiscount(value, mode);
    setValue(0);
  };

  return (
    <div className="mb-3 hidden items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50/90 px-4 py-2.5 shadow-sm backdrop-blur-md lg:flex dark:border-brand-900/50 dark:bg-brand-950/40">
      <div className="flex items-center gap-2.5">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-500 px-1.5 text-xs font-bold text-white">
          {selectedCount}
        </span>
        <span className="text-sm font-semibold text-brand-800 dark:text-brand-200">
          Barang Dipilih
        </span>
        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-neutral-600 transition-colors hover:bg-white/70 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-white"
        >
          <IconX size={14} />
          <span>Batal Pilih</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        {canViewHpp && (
          <>
            <div className="flex items-center gap-1.5 rounded-xl border border-brand-200/80 bg-white/90 p-1 dark:border-brand-800/60 dark:bg-neutral-900/90">
              <div
                className="flex rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
                role="group"
                aria-label="Mode diskon massal"
              >
                <button
                  type="button"
                  onClick={() => handleModeChange('rp')}
                  className={`rounded-md px-2 py-1 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                    mode === 'rp'
                      ? 'bg-brand-500 text-white shadow-2xs'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  Rp
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('persen')}
                  className={`rounded-md px-2 py-1 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                    mode === 'persen'
                      ? 'bg-brand-500 text-white shadow-2xs'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  %
                </button>
              </div>

              <div
                className="w-28"
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApply();
                  }
                }}
              >
                {mode === 'rp' ? (
                  <PriceInput
                    key="bulk-discount-rp"
                    value={value}
                    onChange={setValue}
                    min={0}
                    placeholder="0"
                    className="!rounded-lg border-0 bg-transparent !px-2 !py-1 text-sm focus:ring-0"
                  />
                ) : (
                  <PercentInput
                    key="bulk-discount-persen"
                    value={value}
                    onChange={setValue}
                    onEnter={handleApply}
                    ariaLabel="Persentase diskon massal"
                    className="border-0 bg-transparent !py-1 text-sm focus:ring-0"
                  />
                )}
              </div>
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={handleApply}
              leftIcon={<IconCheck size={15} />}
              className="shadow-2xs"
            >
              Terapkan
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onResetDiscount();
                setValue(0);
              }}
              leftIcon={<IconRotate size={15} />}
              title="Hapus diskon pada item terpilih"
            >
              Reset Diskon
            </Button>
          </>
        )}

        <Button
          variant="danger"
          size="sm"
          onClick={onRemoveSelected}
          leftIcon={<IconTrash size={15} />}
          className="shadow-2xs"
        >
          Hapus Item
        </Button>
      </div>
    </div>
  );
}
