'use client';

import React, { useMemo, useState } from 'react';
import { IconBraces, IconSearch, IconX } from '@tabler/icons-react';
import {
  FIELD_GROUP_META,
  RECEIPT_FILTERS,
  getReceiptFields,
  type ReceiptFieldDef,
  type ReceiptType,
} from '@/lib/receipt-template/schema';
import {
  applyFilter,
  resolveContextPath,
  type ReceiptDataContext,
} from '@/lib/receipt-template/evaluator';

export interface ReceiptVariablePickerProps {
  receiptType: ReceiptType;
  includeItemFields?: boolean;
  itemAlias?: string;
  mode?: 'placeholder' | 'expression';
  sampleContext: ReceiptDataContext;
  onInsert: (insertedText: string) => void;
  buttonLabel?: string;
  compact?: boolean;
}

export function ReceiptVariablePicker({
  receiptType,
  includeItemFields = false,
  itemAlias = 'item',
  mode = 'placeholder',
  sampleContext,
  onInsert,
  buttonLabel = 'Sisip Variabel',
  compact = false,
}: ReceiptVariablePickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<string>('');

  const fields = useMemo(
    () =>
      getReceiptFields(receiptType, {
        includeItemFields,
        itemAlias,
        includeDeprecated: false,
      }),
    [receiptType, includeItemFields, itemAlias],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return fields;
    return fields.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        f.path.toLowerCase().includes(q) ||
        FIELD_GROUP_META[f.group].label.toLowerCase().includes(q),
    );
  }, [fields, search]);

  const sampleScope = useMemo(() => {
    if (!includeItemFields || !sampleContext.items?.length) return null;
    const alias = itemAlias?.trim() || 'item';
    return { [alias]: sampleContext.items[0] };
  }, [includeItemFields, itemAlias, sampleContext.items]);

  const formatSampleValue = (field: ReceiptFieldDef, filterOverride: string): string => {
    const raw = resolveContextPath(field.path, sampleContext, sampleScope);
    const effective = filterOverride || field.defaultFilter || '';
    const formatted = applyFilter(raw, effective);
    if (!formatted) return '(kosong)';
    return formatted.length > 26 ? `${formatted.slice(0, 25)}…` : formatted;
  };

  const handlePick = (field: ReceiptFieldDef) => {
    if (mode === 'expression') {
      onInsert(field.path);
    } else {
      const effectiveFilter = selectedFilter || field.defaultFilter || '';
      const token = effectiveFilter
        ? `{{${field.path} | ${effectiveFilter}}}`
        : `{{${field.path}}}`;
      onInsert(token);
    }
    setOpen(false);
    setSearch('');
  };

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/50 ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
        }`}
        aria-expanded={open}
      >
        <IconBraces size={compact ? 11 : 13} stroke={1.8} />
        <span>+ {buttonLabel}</span>
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute right-0 z-50 mt-1.5 w-80 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
            <div className="flex items-center gap-1.5 border-b border-neutral-100 px-2.5 py-2 dark:border-neutral-800">
              <IconSearch size={14} className="shrink-0 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari variabel (mis. total, member)..."
                className="w-full bg-transparent text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none dark:text-white"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
                aria-label="Tutup picker variabel"
              >
                <IconX size={13} />
              </button>
            </div>

            {mode === 'placeholder' && (
              <div className="border-b border-neutral-100 bg-neutral-50 px-2.5 py-1.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                <label className="flex items-center justify-between gap-2 text-[10px] text-neutral-500 dark:text-neutral-400">
                  <span>Filter format</span>
                  <select
                    value={selectedFilter}
                    onChange={(e) => setSelectedFilter(e.target.value)}
                    className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] text-neutral-800 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                  >
                    <option value="">Otomatis (default field)</option>
                    {RECEIPT_FILTERS.filter((f) => f.value !== '').map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="max-h-64 overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <p className="py-6 text-center text-xs text-neutral-400">
                  Tidak ada variabel yang cocok.
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {filtered.map((field) => {
                    const meta = FIELD_GROUP_META[field.group];
                    return (
                      <li key={field.path}>
                        <button
                          type="button"
                          onClick={() => handlePick(field)}
                          className="flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-block h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                              />
                              <span className="text-xs font-medium text-neutral-900 dark:text-white">
                                {field.label}
                              </span>
                              {field.desktopOnly && (
                                <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                  Desktop
                                </span>
                              )}
                            </div>
                            <p className="truncate font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                              {field.path}
                              {mode === 'placeholder' && (selectedFilter || field.defaultFilter)
                                ? ` | ${selectedFilter || field.defaultFilter}`
                                : ''}
                            </p>
                          </div>
                          <span className="max-w-[96px] shrink-0 truncate rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                            {formatSampleValue(field, selectedFilter)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
