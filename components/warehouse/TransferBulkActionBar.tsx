'use client';

import React, { useState } from 'react';
import { IconArrowUp, IconCheck, IconEraser, IconTrash, IconX } from '@tabler/icons-react';
import { Button } from '@/components/ui';
import type { TransferBulkQtyMode } from '@/lib/store/useTransferStore';

interface TransferBulkActionBarProps {
  selectedCount: number;
  onApplyQty: (value: number, mode: TransferBulkQtyMode) => void;
  onSetMaxQty: () => void;
  onApplyCatatan: (catatan: string) => void;
  onClearCatatan: () => void;
  onRemoveSelected: () => void;
  onClearSelection: () => void;
}

export function TransferBulkActionBar({
  selectedCount,
  onApplyQty,
  onSetMaxQty,
  onApplyCatatan,
  onClearCatatan,
  onRemoveSelected,
  onClearSelection,
}: TransferBulkActionBarProps) {
  const [activeTool, setActiveTool] = useState<'qty' | 'catatan'>('qty');
  const [qtyMode, setQtyMode] = useState<TransferBulkQtyMode>('fixed');
  const [qtyInput, setQtyInput] = useState('');
  const [catatanInput, setCatatanInput] = useState('');

  if (selectedCount === 0) return null;

  const parsedQty = Number(qtyInput);
  const canApplyQty = qtyInput.trim() !== '' && Number.isFinite(parsedQty) && parsedQty > 0;
  const canApplyCatatan = catatanInput.trim().length > 0;

  const handleQtyModeChange = (nextMode: TransferBulkQtyMode) => {
    if (nextMode === qtyMode) return;
    setQtyMode(nextMode);
    setQtyInput('');
  };

  const handleQtyInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/\D/g, '');
    if (digitsOnly === '') {
      setQtyInput('');
      return;
    }
    const num = parseInt(digitsOnly, 10);
    if (Number.isNaN(num)) {
      setQtyInput('');
      return;
    }
    if (qtyMode === 'percent' && num > 1000) {
      setQtyInput('1000');
      return;
    }
    setQtyInput(String(num));
  };

  const handleApplyQty = () => {
    if (!canApplyQty) return;
    onApplyQty(parsedQty, qtyMode);
    setQtyInput('');
  };

  const handleApplyCatatan = () => {
    if (!canApplyCatatan) return;
    onApplyCatatan(catatanInput.trim());
    setCatatanInput('');
  };

  const handleClearCatatan = () => {
    onClearCatatan();
    setCatatanInput('');
  };

  return (
    <div className="mb-3 flex flex-col gap-2.5 rounded-2xl border border-brand-200 bg-brand-50/90 px-3.5 py-2.5 shadow-sm backdrop-blur-md lg:flex-row lg:items-center lg:justify-between dark:border-brand-900/50 dark:bg-brand-950/40">
      <div className="flex items-center justify-between gap-2.5 lg:justify-start">
        <div className="flex items-center gap-2">
          <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-500 px-1.5 text-xs font-bold text-white">
            {selectedCount}
          </span>
          <span className="text-sm font-semibold text-brand-800 dark:text-brand-200">
            Barang Dipilih
          </span>
        </div>

        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-white/70 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-white"
        >
          <IconX size={14} />
          <span>Batal Pilih</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex rounded-xl border border-brand-200/80 bg-white/90 p-0.5 dark:border-brand-800/60 dark:bg-neutral-900/90"
          role="group"
          aria-label="Pilih aksi massal"
        >
          <button
            type="button"
            onClick={() => setActiveTool('qty')}
            aria-pressed={activeTool === 'qty'}
            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
              activeTool === 'qty'
                ? 'bg-brand-500 text-white shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            Qty
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('catatan')}
            aria-pressed={activeTool === 'catatan'}
            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
              activeTool === 'catatan'
                ? 'bg-brand-500 text-white shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            Catatan
          </button>
        </div>

        {activeTool === 'qty' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-brand-200/80 bg-white/90 p-1 dark:border-brand-800/60 dark:bg-neutral-900/90">
              <div
                className="flex rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
                role="group"
                aria-label="Mode qty massal"
              >
                <button
                  type="button"
                  onClick={() => handleQtyModeChange('fixed')}
                  aria-pressed={qtyMode === 'fixed'}
                  className={`rounded-md px-2 py-1 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                    qtyMode === 'fixed'
                      ? 'bg-brand-500 text-white shadow-2xs'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  Qty
                </button>
                <button
                  type="button"
                  onClick={() => handleQtyModeChange('percent')}
                  aria-pressed={qtyMode === 'percent'}
                  className={`rounded-md px-2 py-1 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                    qtyMode === 'percent'
                      ? 'bg-brand-500 text-white shadow-2xs'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  %
                </button>
              </div>

              <div className="relative flex w-24 items-center">
                <input
                  type="text"
                  inputMode="numeric"
                  value={qtyInput}
                  onChange={handleQtyInputChange}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyQty();
                    }
                  }}
                  placeholder={qtyMode === 'percent' ? '50' : 'Qty'}
                  aria-label={
                    qtyMode === 'percent'
                      ? 'Persentase qty kirim massal'
                      : 'Nilai qty kirim massal'
                  }
                  autoComplete="off"
                  className={`w-full rounded-lg border-0 bg-transparent py-1 text-right text-sm font-semibold text-neutral-900 tabular-nums focus:ring-0 focus:outline-none dark:text-white ${
                    qtyMode === 'percent' ? 'pr-6 pl-2' : 'px-2'
                  }`}
                />
                {qtyMode === 'percent' && (
                  <span className="pointer-events-none absolute right-2 text-xs font-bold text-neutral-400 dark:text-neutral-500">
                    %
                  </span>
                )}
              </div>
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={handleApplyQty}
              disabled={!canApplyQty}
              leftIcon={<IconCheck size={15} />}
              className="shadow-2xs"
            >
              Terapkan
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-brand-200/80 bg-white/90 px-2.5 py-1.5 dark:border-brand-800/60 dark:bg-neutral-900/90">
              <input
                type="text"
                value={catatanInput}
                onChange={(e) => setCatatanInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyCatatan();
                  }
                }}
                placeholder="Tulis catatan item..."
                aria-label="Catatan item massal"
                maxLength={120}
                autoComplete="off"
                className="w-36 bg-transparent py-0.5 text-sm text-neutral-900 placeholder-neutral-400 focus:ring-0 focus:outline-none sm:w-52 dark:text-white"
              />
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={handleApplyCatatan}
              disabled={!canApplyCatatan}
              leftIcon={<IconCheck size={15} />}
              className="shadow-2xs"
            >
              Terapkan
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleClearCatatan}
              leftIcon={<IconEraser size={15} />}
              title="Hapus catatan pada item terpilih"
            >
              Kosongkan
            </Button>
          </div>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={onSetMaxQty}
          leftIcon={<IconArrowUp size={15} />}
          title="Samakan Qty kirim dengan stok tersedia"
        >
          Penuhkan Stok
        </Button>

        <Button
          variant="danger"
          size="sm"
          onClick={onRemoveSelected}
          leftIcon={<IconTrash size={15} />}
          className="shadow-2xs"
        >
          Hapus
        </Button>
      </div>
    </div>
  );
}
