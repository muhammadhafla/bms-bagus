'use client';

import React, { useId, useRef } from 'react';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconCopy,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import {
  CUT_MODES,
  ELEMENT_TYPE_LABELS,
  IMAGE_FALLBACKS,
  TEXT_ALIGNS,
  TEXT_FONTS,
  TEXT_SIZES,
  sanitizeDividerChar,
  type ReceiptBand,
  type ReceiptElement,
  type ReceiptTemplateDoc,
} from '@/lib/receipt-template/schema';
import type { ReceiptDataContext } from '@/lib/receipt-template/evaluator';
import type { StoredReceiptLogo } from '@/lib/receipt-template/logos';
import { ReceiptConditionBuilder } from './ReceiptConditionBuilder';
import { ReceiptLogoManager } from './ReceiptLogoManager';
import { ReceiptVariablePicker } from './ReceiptVariablePicker';

const INPUT_CLS =
  'w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-900 transition-colors focus:border-brand-500 focus:ring-1 focus:ring-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white';
const LABEL_CLS = 'mb-1 block text-[11px] font-medium text-neutral-600 dark:text-neutral-400';

export interface ReceiptElementInspectorProps {
  doc: ReceiptTemplateDoc;
  selectedBandIndex: number | null;
  selectedElementIndex: number | null;
  sampleContext: ReceiptDataContext;
  storedLogos: StoredReceiptLogo[];
  allLogoReferences: string[];
  onUpdateBand: (bandIndex: number, patch: Partial<ReceiptBand>) => void;
  onUpdateElement: (
    bandIndex: number,
    elementIndex: number,
    patch: Partial<ReceiptElement>,
  ) => void;
  onDuplicateElement: (bandIndex: number, elementIndex: number) => void;
  onMoveElementToBand: (fromBand: number, elementIndex: number, toBand: number) => void;
  onDeleteElement: (bandIndex: number, elementIndex: number) => void;
  onDeleteBand: (bandIndex: number) => void;
  onDuplicateBand: (bandIndex: number) => void;
  onLogosChanged: () => void;
}

function insertIntoInput(
  el: HTMLInputElement | HTMLTextAreaElement | null,
  current: string,
  token: string,
  apply: (next: string) => void,
) {
  if (!el) {
    apply(`${current}${token}`);
    return;
  }
  const start = el.selectionStart ?? current.length;
  const end = el.selectionEnd ?? current.length;
  const next = `${current.slice(0, start)}${token}${current.slice(end)}`;
  apply(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + token.length, start + token.length);
  });
}

export function ReceiptElementInspector({
  doc,
  selectedBandIndex,
  selectedElementIndex,
  sampleContext,
  storedLogos,
  allLogoReferences,
  onUpdateBand,
  onUpdateElement,
  onDuplicateElement,
  onMoveElementToBand,
  onDeleteElement,
  onDeleteBand,
  onDuplicateBand,
  onLogosChanged,
}: ReceiptElementInspectorProps) {
  const valueRef = useRef<HTMLTextAreaElement>(null);
  const leftRef = useRef<HTMLInputElement>(null);
  const rightRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLInputElement>(null);
  const footerLineRefs = useRef<Array<HTMLInputElement | null>>([]);
  const idPrefix = useId();

  const band =
    selectedBandIndex !== null && selectedBandIndex >= 0 && selectedBandIndex < doc.bands.length
      ? doc.bands[selectedBandIndex]
      : null;

  if (!band || selectedBandIndex === null) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-300 p-4 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
        Pilih band atau elemen pada Designer (atau klik langsung baris di Preview) untuk mengatur propertinya.
      </div>
    );
  }

  const isRepeatBand = band.kind === 'repeat';
  const itemAlias = band.as?.trim() || 'item';
  const element =
    selectedElementIndex !== null &&
    selectedElementIndex >= 0 &&
    selectedElementIndex < band.elements.length
      ? band.elements[selectedElementIndex]
      : null;

  if (!element || selectedElementIndex === null) {
    return (
      <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-2 dark:border-neutral-800">
          <div>
            <p className="text-[10px] font-semibold tracking-wider text-brand-600 uppercase dark:text-brand-400">
              Band Inspector
            </p>
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">{band.name}</h4>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onDuplicateBand(selectedBandIndex)}
              className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800"
              title="Duplikasi band"
              aria-label="Duplikasi band"
            >
              <IconCopy size={14} />
            </button>
            <button
              type="button"
              disabled={doc.bands.length <= 1}
              onClick={() => onDeleteBand(selectedBandIndex)}
              className="rounded-md p-1.5 text-neutral-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 dark:hover:bg-rose-950/40"
              title="Hapus band"
              aria-label="Hapus band"
            >
              <IconTrash size={14} />
            </button>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-band-name`} className={LABEL_CLS}>Nama Band</label>
            <input
              id={`${idPrefix}-band-name`}
              type="text"
              value={band.name}
              onChange={(e) => onUpdateBand(selectedBandIndex, { name: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-band-kind`} className={LABEL_CLS}>Jenis Band</label>
            <select
              id={`${idPrefix}-band-kind`}
              value={band.kind}
              onChange={(e) => {
                const nextKind = e.target.value as 'static' | 'repeat';
                onUpdateBand(selectedBandIndex, {
                  kind: nextKind,
                  source: nextKind === 'repeat' ? band.source || 'items' : undefined,
                  as: nextKind === 'repeat' ? band.as || 'item' : undefined,
                });
              }}
              className={INPUT_CLS}
            >
              <option value="static">Static (1x)</option>
              <option value="repeat">Repeat (Loop Barang)</option>
            </select>
          </div>
        </div>

        {isRepeatBand && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor={`${idPrefix}-band-source`} className={LABEL_CLS}>Source Data</label>
              <input
                id={`${idPrefix}-band-source`}
                type="text"
                value={band.source ?? 'items'}
                onChange={(e) => onUpdateBand(selectedBandIndex, { source: e.target.value })}
                className={`${INPUT_CLS} font-mono`}
                placeholder="items"
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-band-as`} className={LABEL_CLS}>Alias Item (`as`)</label>
              <input
                id={`${idPrefix}-band-as`}
                type="text"
                value={band.as ?? 'item'}
                onChange={(e) => onUpdateBand(selectedBandIndex, { as: e.target.value })}
                className={`${INPUT_CLS} font-mono`}
                placeholder="item"
              />
            </div>
          </div>
        )}

        <ReceiptConditionBuilder
          value={band.when ?? ''}
          onChange={(nextWhen) =>
            onUpdateBand(selectedBandIndex, { when: nextWhen.trim() ? nextWhen : undefined })
          }
          receiptType={doc.type}
          includeItemFields={false}
          itemAlias={itemAlias}
          isBandCondition
          sampleContext={sampleContext}
        />
      </div>
    );
  }

  const patchEl = (patch: Partial<ReceiptElement>) =>
    onUpdateElement(selectedBandIndex, selectedElementIndex, patch);

  const footerLines = Array.isArray(element.lines) ? element.lines : [];
  const hasLrNewline =
    element.type === 'lr' &&
    (/[\r\n]/.test(element.left ?? '') || /[\r\n]/.test(element.right ?? ''));

  return (
    <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2 dark:border-neutral-800">
        <div>
          <p className="text-[10px] font-semibold tracking-wider text-brand-600 uppercase dark:text-brand-400">
            {band.name} · Elemen #{selectedElementIndex + 1}
          </p>
          <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
            {ELEMENT_TYPE_LABELS[element.type]}
          </h4>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onDuplicateElement(selectedBandIndex, selectedElementIndex)}
            className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800"
            title="Duplikasi elemen"
            aria-label="Duplikasi elemen"
          >
            <IconCopy size={14} />
          </button>
          <button
            type="button"
            onClick={() => onDeleteElement(selectedBandIndex, selectedElementIndex)}
            className="rounded-md p-1.5 text-neutral-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
            title="Hapus elemen"
            aria-label="Hapus elemen"
          >
            <IconTrash size={14} />
          </button>
        </div>
      </div>

      {/* Move to another band (non-drag accessible alternative) */}
      {doc.bands.length > 1 && (
        <div className="flex items-center gap-2 rounded-lg bg-neutral-50 px-2.5 py-1.5 dark:bg-neutral-950/60">
          <IconArrowRight size={13} className="shrink-0 text-neutral-400" />
          <span className="text-[10px] text-neutral-500">Pindah ke band:</span>
          <select
            value={selectedBandIndex}
            onChange={(e) => {
              const target = Number(e.target.value);
              if (target !== selectedBandIndex) {
                onMoveElementToBand(selectedBandIndex, selectedElementIndex, target);
              }
            }}
            className="flex-1 rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[11px] dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
          >
            {doc.bands.map((b, idx) => (
              <option key={`${b.name}-${idx}`} value={idx}>
                {b.name} {b.kind === 'repeat' ? '(repeat)' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Element-specific controls */}
      {element.type === 'text' && (
        <div className="space-y-2.5">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label htmlFor={`${idPrefix}-el-text`} className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                Isi Teks
              </label>
              <ReceiptVariablePicker
                receiptType={doc.type}
                includeItemFields={isRepeatBand}
                itemAlias={itemAlias}
                sampleContext={sampleContext}
                onInsert={(token) =>
                  insertIntoInput(valueRef.current, element.value ?? '', token, (next) =>
                    patchEl({ value: next }),
                  )
                }
                compact
              />
            </div>
            <textarea
              id={`${idPrefix}-el-text`}
              ref={valueRef}
              rows={2}
              value={element.value ?? ''}
              onChange={(e) => patchEl({ value: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={LABEL_CLS}>Align</label>
              <select
                value={element.align ?? 'left'}
                onChange={(e) => patchEl({ align: e.target.value as (typeof TEXT_ALIGNS)[number] })}
                className={INPUT_CLS}
              >
                {TEXT_ALIGNS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Font</label>
              <select
                value={element.font ?? 'A'}
                onChange={(e) => patchEl({ font: e.target.value as (typeof TEXT_FONTS)[number] })}
                className={INPUT_CLS}
              >
                {TEXT_FONTS.map((f) => (
                  <option key={f} value={f}>
                    Font {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Ukuran</label>
              <select
                value={element.size ?? '1x1'}
                onChange={(e) => patchEl({ size: e.target.value as (typeof TEXT_SIZES)[number] })}
                className={INPUT_CLS}
              >
                {TEXT_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {element.font === 'B' && (
            <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
              Catatan: Di renderer v2 saat ini, Font B tetap memakai batas wrap 32/48 karakter.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={Boolean(element.bold)}
                onChange={(e) => patchEl({ bold: e.target.checked })}
                className="rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
              />
              <span>Tebal (Bold)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={element.wrap ?? true}
                onChange={(e) => patchEl({ wrap: e.target.checked })}
                className="rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
              />
              <span>Auto Wrap</span>
            </label>
          </div>
        </div>
      )}

      {element.type === 'lr' && (
        <div className="space-y-2.5">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                Kolom Kiri
              </label>
              <ReceiptVariablePicker
                receiptType={doc.type}
                includeItemFields={isRepeatBand}
                itemAlias={itemAlias}
                sampleContext={sampleContext}
                onInsert={(token) =>
                  insertIntoInput(leftRef.current, element.left ?? '', token, (next) =>
                    patchEl({ left: next }),
                  )
                }
                compact
              />
            </div>
            <input
              ref={leftRef}
              type="text"
              value={element.left ?? ''}
              onChange={(e) => patchEl({ left: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                Kolom Kanan
              </label>
              <ReceiptVariablePicker
                receiptType={doc.type}
                includeItemFields={isRepeatBand}
                itemAlias={itemAlias}
                sampleContext={sampleContext}
                onInsert={(token) =>
                  insertIntoInput(rightRef.current, element.right ?? '', token, (next) =>
                    patchEl({ right: next }),
                  )
                }
                compact
              />
            </div>
            <input
              ref={rightRef}
              type="text"
              value={element.right ?? ''}
              onChange={(e) => patchEl({ right: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          {hasLrNewline && (
            <p className="flex items-start gap-1 text-[10px] text-amber-700 dark:text-amber-300">
              <IconAlertTriangle size={12} className="mt-0.5 shrink-0" />
              <span>Karakter newline pada kolom LR akan dibuang tanpa memecah baris di POS.</span>
            </p>
          )}

          {/* Note: `align` is intentionally omitted because C# & Dart always force LeftAlign for `lr`. */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={LABEL_CLS}>Font</label>
              <select
                value={element.font ?? 'A'}
                onChange={(e) => patchEl({ font: e.target.value as (typeof TEXT_FONTS)[number] })}
                className={INPUT_CLS}
              >
                {TEXT_FONTS.map((f) => (
                  <option key={f} value={f}>
                    Font {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Ukuran</label>
              <select
                value={element.size ?? '1x1'}
                onChange={(e) => patchEl({ size: e.target.value as (typeof TEXT_SIZES)[number] })}
                className={INPUT_CLS}
              >
                {TEXT_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-neutral-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={Boolean(element.bold)}
              onChange={(e) => patchEl({ bold: e.target.checked })}
              className="rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
            />
            <span>Tebal (Bold)</span>
          </label>
        </div>
      )}

      {element.type === 'divider' && (
        <div className="space-y-2">
          <label className={LABEL_CLS}>Karakter Pemisah</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={1}
              value={element.char ?? '-'}
              onChange={(e) => patchEl({ char: e.target.value.slice(0, 1) || '-' })}
              className={`${INPUT_CLS} w-16 text-center font-mono text-sm`}
            />
            <div className="flex gap-1">
              {['-', '=', '*', '_'].map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => patchEl({ char: ch })}
                  className={`h-8 w-8 rounded-md border font-mono text-sm transition-colors ${
                    (element.char ?? '-') === ch
                      ? 'border-brand-500 bg-brand-50 font-bold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
            Karakter ASCII efektif di POS:{' '}
            <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono dark:bg-neutral-800">
              {sanitizeDividerChar(element.char)}
            </code>{' '}
            (selalu Font A, rata kiri).
          </p>
        </div>
      )}

      {element.type === 'spacer' && (
        <div>
          <label className={LABEL_CLS}>Jumlah Baris Kosong (1..5)</label>
          <input
            type="number"
            min={1}
            max={5}
            value={typeof element.lines === 'number' ? element.lines : 1}
            onChange={(e) => {
              const num = Math.max(1, Math.min(5, Number(e.target.value) || 1));
              patchEl({ lines: num });
            }}
            className={`${INPUT_CLS} w-28 tabular-nums`}
          />
        </div>
      )}

      {element.type === 'image' && (
        <div className="space-y-2.5">
          <ReceiptLogoManager
            selectedLogoName={element.logo_name ?? ''}
            maxWidthPx={element.max_width_px ?? 90}
            threshold={element.threshold ?? 128}
            storedLogos={storedLogos}
            allLogoReferences={allLogoReferences}
            onSelect={(name) => patchEl({ logo_name: name })}
            onLogosChanged={onLogosChanged}
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`${idPrefix}-img-align`} className={LABEL_CLS}>Align</label>
              <select
                id={`${idPrefix}-img-align`}
                value={element.align ?? 'center'}
                onChange={(e) => patchEl({ align: e.target.value as (typeof TEXT_ALIGNS)[number] })}
                className={INPUT_CLS}
              >
                {TEXT_ALIGNS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-img-fallback`} className={LABEL_CLS}>Fallback</label>
              <select
                id={`${idPrefix}-img-fallback`}
                value={element.fallback ?? 'store_logo'}
                onChange={(e) =>
                  patchEl({ fallback: e.target.value as (typeof IMAGE_FALLBACKS)[number] })
                }
                className={INPUT_CLS}
              >
                <option value="store_logo">Logo Lokal Toko</option>
                <option value="none">Tanpa Fallback</option>
              </select>
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-img-width`}
                className={LABEL_CLS}
                title="Rentang 8–576 piksel (dibulatkan kelipatan 8)"
              >
                Lebar Maks (px)
              </label>
              <input
                id={`${idPrefix}-img-width`}
                type="number"
                min={8}
                max={576}
                step={8}
                value={element.max_width_px ?? 90}
                onChange={(e) =>
                  patchEl({
                    max_width_px: Math.max(8, Math.min(576, Number(e.target.value) || 90)),
                  })
                }
                className={`${INPUT_CLS} tabular-nums`}
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-img-threshold`}
                className={LABEL_CLS}
                title="Rentang 1–254 (ambang hitam-putih thermal)"
              >
                Threshold
              </label>
              <input
                id={`${idPrefix}-img-threshold`}
                type="number"
                min={1}
                max={254}
                value={element.threshold ?? 128}
                onChange={(e) =>
                  patchEl({
                    threshold: Math.max(1, Math.min(254, Number(e.target.value) || 128)),
                  })
                }
                className={`${INPUT_CLS} tabular-nums`}
              />
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={254}
            value={element.threshold ?? 128}
            onChange={(e) => patchEl({ threshold: Number(e.target.value) })}
            className="w-full accent-brand-600"
            aria-label="Slider threshold hitam-putih logo"
          />
        </div>
      )}

      {element.type === 'qrcode' && (
        <div className="space-y-2.5">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                Data QR Code
              </label>
              <ReceiptVariablePicker
                receiptType={doc.type}
                includeItemFields={isRepeatBand}
                itemAlias={itemAlias}
                sampleContext={sampleContext}
                onInsert={(token) =>
                  insertIntoInput(qrRef.current, element.value ?? element.qr ?? '', token, (next) =>
                    patchEl({ value: next }),
                  )
                }
                compact
              />
            </div>
            <input
              ref={qrRef}
              type="text"
              value={element.value ?? element.qr ?? ''}
              onChange={(e) => patchEl({ value: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={LABEL_CLS}>Align</label>
              <select
                value={element.align ?? 'center'}
                onChange={(e) => patchEl({ align: e.target.value as (typeof TEXT_ALIGNS)[number] })}
                className={INPUT_CLS}
              >
                {TEXT_ALIGNS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Ukuran Modul (max_width_px 1..8)</label>
              <input
                type="number"
                min={1}
                max={8}
                value={Math.max(1, Math.min(8, element.max_width_px ?? 2))}
                onChange={(e) =>
                  patchEl({
                    max_width_px: Math.max(1, Math.min(8, Number(e.target.value) || 2)),
                  })
                }
                className={`${INPUT_CLS} tabular-nums`}
              />
            </div>
          </div>
          <p className="rounded-md bg-amber-50 p-2 text-[10px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Menyimpan ukuran modul di <code>max_width_px</code> (bukan <code>size</code> angka agar kompatibel dengan Desktop C#). Di Android saat ini ukuran QR tetap 2.
          </p>
        </div>
      )}

      {element.type === 'qr_footer' && (
        <div className="space-y-2.5">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                Data QR Footer
              </label>
              <ReceiptVariablePicker
                receiptType={doc.type}
                includeItemFields={isRepeatBand}
                itemAlias={itemAlias}
                sampleContext={sampleContext}
                onInsert={(token) =>
                  insertIntoInput(qrRef.current, element.qr ?? '', token, (next) =>
                    patchEl({ qr: next }),
                  )
                }
                compact
              />
            </div>
            <input
              ref={qrRef}
              type="text"
              value={element.qr ?? ''}
              onChange={(e) => patchEl({ qr: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                Baris Teks Kanan (maks. 3 baris)
              </label>
              {footerLines.length < 3 && (
                <button
                  type="button"
                  onClick={() => patchEl({ lines: [...footerLines, ''] })}
                  className="inline-flex items-center gap-0.5 text-[10px] font-medium text-brand-600 hover:underline dark:text-brand-400"
                >
                  <IconPlus size={11} /> Tambah baris
                </button>
              )}
            </div>
            {footerLines.map((ln, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex items-center gap-1">
                  <input
                    ref={(node) => {
                      footerLineRefs.current[idx] = node;
                    }}
                    type="text"
                    value={ln}
                    onChange={(e) => {
                      const next = [...footerLines];
                      next[idx] = e.target.value;
                      patchEl({ lines: next });
                    }}
                    placeholder={`Baris ${idx + 1}`}
                    className={`${INPUT_CLS} font-mono`}
                  />
                  <ReceiptVariablePicker
                    receiptType={doc.type}
                    includeItemFields={isRepeatBand}
                    itemAlias={itemAlias}
                    sampleContext={sampleContext}
                    onInsert={(token) =>
                      insertIntoInput(footerLineRefs.current[idx], ln, token, (val) => {
                        const next = [...footerLines];
                        next[idx] = val;
                        patchEl({ lines: next });
                      })
                    }
                    buttonLabel="Var"
                    compact
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchEl({ lines: footerLines.filter((_, i) => i !== idx) })
                    }
                    className="rounded p-1 text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    aria-label={`Hapus baris ${idx + 1}`}
                  >
                    <IconTrash size={12} />
                  </button>
                </div>
                {ln.length > 28 && (
                  <p className="text-[10px] text-amber-700 dark:text-amber-300">
                    {ln.length} karakter (&gt;28): teks dapat terpotong pada Android 58mm.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {element.type === 'cut' && (
        <div>
          <label className={LABEL_CLS}>Mode Potong Kertas</label>
          <select
            value={element.mode ?? 'full'}
            onChange={(e) => patchEl({ mode: e.target.value as (typeof CUT_MODES)[number] })}
            className={INPUT_CLS}
          >
            <option value="full">Full Cut</option>
            <option value="partial">Partial Cut</option>
          </select>
        </div>
      )}

      {element.type === 'open_drawer' && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          Elemen ini selalu dibatasi oleh pengaturan <strong>Auto-Open Drawer</strong> di POS dan
          otomatis <strong>diblokir saat cetak ulang (reprint)</strong>.
        </div>
      )}

      {/* Conditional visibility builder on every element */}
      <ReceiptConditionBuilder
        value={element.when ?? ''}
        onChange={(nextWhen) => patchEl({ when: nextWhen.trim() ? nextWhen : undefined })}
        receiptType={doc.type}
        includeItemFields={isRepeatBand}
        itemAlias={itemAlias}
        sampleContext={sampleContext}
      />
    </div>
  );
}
