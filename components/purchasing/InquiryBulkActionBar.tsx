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
  onRemoveSelected: () => void;
  onClearSelection: () => void;
}

export function InquiryBulkActionBar({
  selectedCount,
  suppliers,
  onReplaceSupplier,
  onAddSupplier,
  onRemoveSelected,
  onClearSelection,
}: InquiryBulkActionBarProps) {
  const [targetSupplierId, setTargetSupplierId] = useState('');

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
        <div className="w-48">
          <SelectInput
            value={targetSupplierId}
            onChange={(val) => setTargetSupplierId(val || '')}
            options={options}
            placeholder="Pilih supplier..."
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
