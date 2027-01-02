'use client';

import React, { useState } from 'react';
import { IconCheck, IconCopy } from '@tabler/icons-react';
import { toast } from 'sonner';
import {
  FIELD_GROUP_META,
  RECEIPT_FILTERS,
  getReceiptFields,
  type ReceiptType,
} from '@/lib/receipt-template/schema';

export interface ReceiptGuidePanelProps {
  receiptType: ReceiptType;
}

export function ReceiptGuidePanel({ receiptType }: ReceiptGuidePanelProps) {
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const fields = getReceiptFields(receiptType, {
    includeItemFields: receiptType !== 'SHIFT_REPORT',
    includeDeprecated: false,
  });

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPath(text);
      toast.success(`Disalin: ${text}`);
      setTimeout(() => setCopiedPath((prev) => (prev === text ? null : prev)), 1500);
    } catch {
      toast.error('Gagal menyalin ke clipboard.');
    }
  };

  return (
    <div className="space-y-4 text-xs text-neutral-700 dark:text-neutral-300">
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="mb-1.5 font-bold">Catatan Paritas Engine POS (Windows, Linux &amp; Android)</p>
        <ul className="list-inside list-disc space-y-1">
          <li>
            <strong>Batas keamanan:</strong> Maksimal <code>64 KB</code>, <code>20 band</code>,{' '}
            <code>100 elemen/band</code>, <code>schema_version = 2</code>.
          </li>
          <li>
            <strong>Lebar karakter:</strong> 58mm = <code>32 char</code> (<code>384 px</code>),
            80mm = <code>48 char</code> (<code>576 px</code>). <code>font: &quot;B&quot;</code> tetap
            memakai wrap 32/48 char di renderer v2 saat ini.
          </li>
          <li>
            <strong><code>qrcode</code>:</strong> Gunakan <code>max_width_px</code> (<code>1..8</code>),{' '}
            <strong>bukan</strong> <code>size</code> angka. Android saat ini fixed <code>size 2</code>.
          </li>
          <li>
            <strong><code>item.diskon</code> vs <code>discount_label</code>:</strong> Selalu gunakan{' '}
            <code>{'{{item.diskon | num}}'}</code> agar format ribuan seragam di Desktop &amp; Android.
          </li>
          <li>
            <strong><code>open_drawer</code> &amp; <code>auto_cut</code>:</strong> Laci kas tidak bisa
            dipaksa terbuka saat <em>reprint</em> atau bila auto-drawer dimatikan di POS.
          </li>
          <li>
            <strong><code>band.when</code> (repeat):</strong> Dievaluasi sebelum loop barang — jangan
            pakai <code>item.*</code> pada kondisi band.
          </li>
          <li>
            <strong>Poin member Android:</strong> Pakai <code>flags.has_member_points</code> untuk
            saldo total (Desktop) dan <code>!flags.has_member_points &amp;&amp; flags.has_points_earned</code>{' '}
            untuk poin didapat (Android).
          </li>
        </ul>
      </div>

      <div className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
        <p className="mb-2 font-bold text-neutral-900 dark:text-white">Filter Format</p>
        <div className="flex flex-wrap gap-1.5">
          {RECEIPT_FILTERS.filter((f) => f.value !== '').map((f) => (
            <span
              key={f.value}
              className="rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1 font-mono text-[10px] dark:border-neutral-700 dark:bg-neutral-900"
            >
              | {f.label}
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-neutral-100 text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300">
            <tr>
              <th className="px-3 py-2 font-semibold">Variabel</th>
              <th className="px-3 py-2 font-semibold">Keterangan</th>
              <th className="w-14 px-2 py-2 text-center font-semibold">Salin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {fields.map((field) => {
              const meta = FIELD_GROUP_META[field.group];
              const snippet = field.defaultFilter
                ? `{{${field.path} | ${field.defaultFilter}}}`
                : `{{${field.path}}}`;
              return (
                <tr key={field.path} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                  <td className="px-3 py-1.5">
                    <span className="font-mono text-[10px] text-neutral-800 dark:text-neutral-100">
                      {snippet}
                    </span>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      <span
                        className={`rounded border px-1 py-0.5 text-[9px] font-medium ${meta.chipClass}`}
                      >
                        {meta.label}
                      </span>
                      {field.desktopOnly && (
                        <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Desktop saja
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-1.5 text-neutral-600 dark:text-neutral-400">
                    <div>{field.label}</div>
                    {field.note && (
                      <div className="text-[10px] text-amber-700 dark:text-amber-300">
                        {field.note}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => handleCopy(snippet)}
                      className="rounded p-1 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 dark:hover:bg-neutral-700 dark:hover:text-white"
                      aria-label={`Salin ${snippet}`}
                    >
                      {copiedPath === snippet ? (
                        <IconCheck size={13} className="text-emerald-600" />
                      ) : (
                        <IconCopy size={13} />
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
