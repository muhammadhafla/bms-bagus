'use client';

import React, { useState } from 'react';
import { IconPlus, IconSwitchHorizontal, IconTrash, IconX } from '@tabler/icons-react';
import { Button, SelectInput } from '@/components/ui';
import type { Supplier } from '@/lib/api/supplier';

interface InquiryBulkActionBarProps {
  selectedCount: number;
  suppliers: Supplier[];
  onReplaceSupplier: (supplierId: string | null) => void;
  onAddSupplier: (supplierId: string) => void;
  onSetQty?: (qty: number) => void;
  onRemoveSelected: () => void;
  onClearSelection: () => void;
}

export function InquiryBulkActionBar({
  selectedCount,
  suppliers,
  onReplaceSupplier,
  onAddSupplier,
  onSetQty,
  onRemoveSelected,
  onClearSelection,
}: InquiryBulkActionBarProps) {
  const [targetSupplierId, setTargetSupplierId] = useState('');
  const [bulkQty, setBulkQty] = useState('');

  if (selectedCount === 0) return null;

  const options = suppliers.map((s) => ({ value: s.id, label: s.nama }));

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-brand-200 bg-brand-50/90 px-3.5 py-2.5 shadow-sm dark:border-brand-900/50 dark:bg-brand-950/40">
      <div className="flex items-center gap-2">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-600 px-1.5 text-xs font-bold text-white">
          {selectedCount}
        </span>
        <span className="text-xs font-semibold text-brand-900 sm:text-sm dark:text-brand-200">
          Baris Dipilih
        </span>
        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-neutral-600 hover:bg-white/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800"
        >
          <IconX size={13} /> Batal
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onSetQty && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              inputMode="decimal"
              aria-label="Qty massal"
              value={bulkQty}
              onChange={(e) => {
                if (/^[0-9.,]*$/.test(e.target.value)) setBulkQty(e.target.value);
              }}
              placeholder="Qty"
              className="h-[36px] w-16 rounded-xl border border-neutral-200 bg-white px-2.5 text-right text-sm font-medium text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={!bulkQty.trim() || !(Number(bulkQty.replace(',', '.')) >= 1)}
              onClick={() => {
                const parsed = Number(bulkQty.replace(',', '.'));
                if (!Number.isFinite(parsed) || parsed < 1) return;
                onSetQty(parsed);
                setBulkQty('');
              }}
            >
              Terapkan Qty
            </Button>
          </div>
        )}
        <div className="w-48">
          <SelectInput
            inputSize="sm"
            ariaLabel="Pilih supplier untuk aksi massal"
            value={targetSupplierId}
            onChange={(val) => setTargetSupplierId(val || '')}
            options={options}
            placeholder="Pilih supplier..."
            triggerClassName="h-[36px] min-h-[36px] py-0 px-3 text-sm"
          />
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={!targetSupplierId}
          leftIcon={<IconSwitchHorizontal size={15} />}
          onClick={() => {
            if (!targetSupplierId) return;
            onReplaceSupplier(targetSupplierId);
            setTargetSupplierId('');
          }}
        >
          Ganti Supplier
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={!targetSupplierId}
          leftIcon={<IconPlus size={15} />}
          onClick={() => {
            if (!targetSupplierId) return;
            onAddSupplier(targetSupplierId);
            setTargetSupplierId('');
          }}
        >
          Tambah
        </Button>
        <Button
          size="sm"
          variant="danger"
          leftIcon={<IconTrash size={15} />}
          onClick={onRemoveSelected}
        >
          Hapus
        </Button>
      </div>
    </div>
  );
}
