'use client';

import React, { useRef, useState } from 'react';
import {
  IconPlus,
  IconTrash,
  IconCopy,
  IconArrowUp,
  IconArrowDown,
  IconUpload,
  IconAlertTriangle,
  IconChevronDown,
  IconChevronRight,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import {
  createDefaultItem,
  QR_ECC_LEVELS,
  TEMPLATE_PRESETS,
  TEXT_ALIGNS,
  type LabelTemplateContent,
  type LabelTemplateItem,
  type QrEccLevel,
  type TextAlign,
} from '@/lib/label-template/schema';
import {
  uploadLabelLogo,
  type StoredLabelLogo,
} from '@/lib/label-template/logos';

const ITEM_TYPE_LABELS: Record<LabelTemplateItem['type'], string> = {
  text: 'Teks',
  price: 'Harga',
  qrcode: 'QR Code',
  barcode: 'Barcode 128',
  line: 'Garis (BAR)',
  logo: 'Logo',
};

const INPUT_CLS =
  'w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-sm text-neutral-900 tabular-nums transition-colors focus:border-brand-500 focus:ring-1 focus:ring-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white';

const LABEL_CLS = 'mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400';

export interface ElementInspectorProps {
  content: LabelTemplateContent;
  onChange: (next: LabelTemplateContent) => void;
  selectedIndex: number | null;
  onSelectIndex: (index: number | null) => void;
  storedLogos: StoredLabelLogo[];
  onLogoUploaded: (logo: StoredLabelLogo) => void;
}

export function ElementInspector({
  content,
  onChange,
  selectedIndex,
  onSelectIndex,
  storedLogos,
  onLogoUploaded,
}: ElementInspectorProps) {
  const [showAdvancedPage, setShowAdvancedPage] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedItem =
    selectedIndex != null && selectedIndex >= 0 && selectedIndex < content.items.length
      ? content.items[selectedIndex]
      : null;

  const updatePageField = <K extends keyof LabelTemplateContent>(
    key: K,
    value: LabelTemplateContent[K],
  ) => {
    onChange({ ...content, [key]: value });
  };

  const updateItem = (index: number, patch: Partial<LabelTemplateItem>) => {
    const items = content.items.map((item, i) =>
      i === index ? ({ ...item, ...patch } as LabelTemplateItem) : item,
    );
    onChange({ ...content, items });
  };

  const addItem = (type: LabelTemplateItem['type']) => {
    const nextItem = createDefaultItem(type);
    const items = [...content.items, nextItem];
    onChange({ ...content, items });
    onSelectIndex(items.length - 1);
  };

  const duplicateItem = (index: number) => {
    const src = content.items[index];
    if (!src) return;
    const copy = {
      ...src,
      x: Number((src.x + 1).toFixed(2)),
      y: Number((src.y + 1).toFixed(2)),
    } as LabelTemplateItem;
    const items = [...content.items];
    items.splice(index + 1, 0, copy);
    onChange({ ...content, items });
    onSelectIndex(index + 1);
  };

  const removeItem = (index: number) => {
    if (content.items.length <= 1) {
      toast.error('Template minimal harus memiliki 1 elemen.');
      return;
    }
    const items = content.items.filter((_, i) => i !== index);
    onChange({ ...content, items });
    onSelectIndex(Math.max(0, Math.min(index, items.length - 1)));
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= content.items.length) return;
    const items = [...content.items];
    const [moved] = items.splice(index, 1);
    items.splice(target, 0, moved);
    onChange({ ...content, items });
    onSelectIndex(target);
  };

  const parseOptionalNumber = (raw: string): number | undefined => {
    if (raw.trim() === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || selectedIndex == null || selectedItem?.type !== 'logo') return;

    setUploadingLogo(true);
    try {
      const result = await uploadLabelLogo(file, file.name);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      onLogoUploaded({ name: result.name, publicUrl: result.publicUrl });
      updateItem(selectedIndex, { logoName: result.name });
      toast.success(`Logo "${result.name}" diunggah untuk preview web.`);
    } finally {
      setUploadingLogo(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Page Settings */}
      <section className="rounded-xl border border-neutral-200/80 bg-neutral-50/50 p-3 dark:border-neutral-800 dark:bg-neutral-900/40">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold tracking-wider text-neutral-700 uppercase dark:text-neutral-300">
            Ukuran Label &amp; Roll
          </h3>
          <div className="relative">
            <select
              aria-label="Terapkan preset ukuran template"
              defaultValue=""
              onChange={(e) => {
                const preset = TEMPLATE_PRESETS.find((p) => p.id === e.target.value);
                if (preset) {
                  onChange(structuredClone(preset.content));
                  onSelectIndex(0);
                  toast.success(`Preset "${preset.label}" diterapkan`);
                }
                e.target.value = '';
              }}
              className="rounded-lg border border-neutral-200 bg-white py-1 pr-7 pl-2.5 text-xs font-medium text-neutral-700 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <option value="" disabled>
                Terapkan Preset...
              </option>
              {TEMPLATE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div>
            <label htmlFor="lt-width-mm" className={LABEL_CLS}>
              Lebar (mm)
            </label>
            <input
              id="lt-width-mm"
              type="number"
              step={0.1}
              min={10}
              max={300}
              value={content.width_mm}
              onChange={(e) => updatePageField('width_mm', Number(e.target.value) || 10)}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label htmlFor="lt-height-mm" className={LABEL_CLS}>
              Tinggi (mm)
            </label>
            <input
              id="lt-height-mm"
              type="number"
              step={0.1}
              min={5}
              max={300}
              value={content.height_mm}
              onChange={(e) => updatePageField('height_mm', Number(e.target.value) || 5)}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label htmlFor="lt-gap-mm" className={LABEL_CLS}>
              Gap Vertikal (mm)
            </label>
            <input
              id="lt-gap-mm"
              type="number"
              step={0.1}
              min={0}
              max={50}
              value={content.gap_mm ?? 2}
              onChange={(e) => updatePageField('gap_mm', parseOptionalNumber(e.target.value))}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label htmlFor="lt-columns" className={LABEL_CLS}>
              Kolom / Baris
            </label>
            <input
              id="lt-columns"
              type="number"
              step={1}
              min={1}
              max={10}
              value={content.columns ?? 3}
              onChange={(e) =>
                updatePageField('columns', Math.max(1, Math.round(Number(e.target.value) || 1)))
              }
              className={INPUT_CLS}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvancedPage((v) => !v)}
          className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
        >
          {showAdvancedPage ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
          Pengaturan Roll &amp; Printer Lanjutan
        </button>

        {showAdvancedPage && (
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 border-t border-neutral-200/70 pt-2.5 sm:grid-cols-5 dark:border-neutral-800">
            <div>
              <label htmlFor="lt-roll-width" className={LABEL_CLS}>
                Roll (mm)
              </label>
              <input
                id="lt-roll-width"
                type="number"
                step={0.1}
                placeholder="108"
                value={content.roll_width_mm ?? ''}
                onChange={(e) =>
                  updatePageField('roll_width_mm', parseOptionalNumber(e.target.value))
                }
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="lt-col-gap" className={LABEL_CLS}>
                Gap Kolom (mm)
              </label>
              <input
                id="lt-col-gap"
                type="number"
                step={0.1}
                placeholder="1.0"
                value={content.col_gap_mm ?? ''}
                onChange={(e) => updatePageField('col_gap_mm', parseOptionalNumber(e.target.value))}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="lt-margin-x" className={LABEL_CLS}>
                Margin X (mm)
              </label>
              <input
                id="lt-margin-x"
                type="number"
                step={0.1}
                placeholder="auto"
                value={content.margin_x_mm ?? ''}
                onChange={(e) =>
                  updatePageField('margin_x_mm', parseOptionalNumber(e.target.value))
                }
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="lt-speed" className={LABEL_CLS}>
                Speed (1–14)
              </label>
              <input
                id="lt-speed"
                type="number"
                step={0.5}
                min={1}
                max={14}
                placeholder="4"
                value={content.speed ?? ''}
                onChange={(e) => updatePageField('speed', parseOptionalNumber(e.target.value))}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="lt-density" className={LABEL_CLS}>
                Density (0–15)
              </label>
              <input
                id="lt-density"
                type="number"
                step={1}
                min={0}
                max={15}
                placeholder="8"
                value={content.density ?? ''}
                onChange={(e) => updatePageField('density', parseOptionalNumber(e.target.value))}
                className={INPUT_CLS}
              />
            </div>
          </div>
        )}
      </section>

      {/* Element List */}
      <section className="rounded-xl border border-neutral-200/80 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900/40">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold tracking-wider text-neutral-700 uppercase dark:text-neutral-300">
            Elemen ({content.items.length})
          </h3>
          <div className="flex flex-wrap gap-1">
            {(['text', 'price', 'qrcode', 'barcode', 'line', 'logo'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => addItem(type)}
                className="inline-flex items-center gap-0.5 rounded-md border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-brand-600 dark:hover:bg-brand-900/30"
              >
                <IconPlus size={11} />
                {ITEM_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {content.items.map((item, idx) => {
            const isSelected = selectedIndex === idx;
            const subtitle =
              item.type === 'logo'
                ? item.logoName
                : item.type === 'line'
                  ? `w ${item.width}mm · h ${item.thickness} dot`
                  : item.field;
            return (
              <div
                key={idx}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                  isSelected
                    ? 'border-brand-500 bg-brand-50/70 text-brand-900 dark:border-brand-500 dark:bg-brand-900/30 dark:text-brand-100'
                    : 'border-neutral-200/70 bg-neutral-50/40 text-neutral-700 hover:bg-neutral-100/70 dark:border-neutral-800 dark:bg-neutral-900/40 dark:text-neutral-300 dark:hover:bg-neutral-800/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none"
                >
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-neutral-200/80 font-mono text-[10px] font-bold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    {idx + 1}
                  </span>
                  <span className="font-semibold">{ITEM_TYPE_LABELS[item.type]}</span>
                  <span className="truncate font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                    {subtitle}
                  </span>
                  <span className="ml-auto hidden shrink-0 font-mono text-[10px] text-neutral-400 sm:inline">
                    ({item.x}, {item.y})
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Pindah elemen ${idx + 1} ke atas`}
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 disabled:opacity-30 dark:hover:bg-neutral-700"
                  >
                    <IconArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Pindah elemen ${idx + 1} ke bawah`}
                    disabled={idx === content.items.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 disabled:opacity-30 dark:hover:bg-neutral-700"
                  >
                    <IconArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Duplikat elemen ${idx + 1}`}
                    onClick={() => duplicateItem(idx)}
                    className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-neutral-700"
                  >
                    <IconCopy size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus elemen ${idx + 1}`}
                    onClick={() => removeItem(idx)}
                    className="text-accent-rose-600 hover:bg-accent-rose-50 dark:text-accent-rose-400 dark:hover:bg-accent-rose-900/30 rounded p-1"
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Selected Element Properties */}
      {selectedItem && selectedIndex != null ? (
        <section className="rounded-xl border border-brand-200/80 bg-brand-50/30 p-3 dark:border-brand-800/50 dark:bg-brand-950/20">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-brand-900 dark:text-brand-200 text-xs font-bold tracking-wider uppercase">
              Properti #{selectedIndex + 1} · {ITEM_TYPE_LABELS[selectedItem.type]}
            </h3>
            <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
              Panah = 0.5 mm · Shift+Panah = 0.1 mm
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div>
              <label htmlFor="el-x" className={LABEL_CLS}>
                X (mm)
              </label>
              <input
                id="el-x"
                type="number"
                step={0.1}
                value={selectedItem.x}
                onChange={(e) => updateItem(selectedIndex, { x: Number(e.target.value) || 0 })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="el-y" className={LABEL_CLS}>
                Y (mm)
              </label>
              <input
                id="el-y"
                type="number"
                step={0.1}
                value={selectedItem.y}
                onChange={(e) => updateItem(selectedIndex, { y: Number(e.target.value) || 0 })}
                className={INPUT_CLS}
              />
            </div>

            {selectedItem.type !== 'line' && selectedItem.type !== 'logo' && (
              <div className="col-span-2">
                <label htmlFor="el-field" className={LABEL_CLS}>
                  Field (atau literal &quot;TEKS&quot;)
                </label>
                <input
                  id="el-field"
                  type="text"
                  list="label-field-suggestions"
                  value={selectedItem.field ?? ''}
                  onChange={(e) => updateItem(selectedIndex, { field: e.target.value })}
                  className={INPUT_CLS}
                />
                <datalist id="label-field-suggestions">
                  <option value="nama_barang" />
                  <option value="harga_jual" />
                  <option value="kode_barcode" />
                </datalist>
              </div>
            )}

            {selectedItem.type === 'text' && (
              <>
                <div>
                  <label htmlFor="el-font" className={LABEL_CLS}>
                    fontSize (TSPL)
                  </label>
                  <select
                    id="el-font"
                    value={selectedItem.fontSize ?? 8}
                    onChange={(e) =>
                      updateItem(selectedIndex, { fontSize: Number(e.target.value) })
                    }
                    className={INPUT_CLS}
                  >
                    <option value={6}>6 (Font 1 · 8×12)</option>
                    <option value={8}>8 (Font 2 · 12×20)</option>
                    <option value={12}>12 (Font 3 · 16×24)</option>
                    <option value={16}>16 (Font 4 · 24×32)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="el-align" className={LABEL_CLS}>
                    Align
                  </label>
                  <select
                    id="el-align"
                    value={selectedItem.align ?? 'left'}
                    onChange={(e) =>
                      updateItem(selectedIndex, { align: e.target.value as TextAlign })
                    }
                    className={INPUT_CLS}
                  >
                    {TEXT_ALIGNS.map((a) => (
                      <option key={a} value={a}>
                        {a === 'center' ? 'Center (x = tengah)' : 'Left (x = kiri)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="el-maxlen" className={LABEL_CLS}>
                    maxLength (char)
                  </label>
                  <input
                    id="el-maxlen"
                    type="number"
                    min={1}
                    max={200}
                    placeholder="tanpa batas"
                    value={selectedItem.maxLength ?? ''}
                    onChange={(e) =>
                      updateItem(selectedIndex, { maxLength: parseOptionalNumber(e.target.value) })
                    }
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label htmlFor="el-maxwidth" className={LABEL_CLS}>
                    maxWidth (mm)
                  </label>
                  <input
                    id="el-maxwidth"
                    type="number"
                    step={0.1}
                    min={0}
                    placeholder="auto"
                    value={selectedItem.maxWidth ?? ''}
                    onChange={(e) =>
                      updateItem(selectedIndex, { maxWidth: parseOptionalNumber(e.target.value) })
                    }
                    className={INPUT_CLS}
                  />
                </div>
              </>
            )}

            {selectedItem.type === 'price' && (
              <>
                <div>
                  <label htmlFor="el-price-font" className={LABEL_CLS}>
                    fontSize (TSPL)
                  </label>
                  <select
                    id="el-price-font"
                    value={selectedItem.fontSize ?? 12}
                    onChange={(e) =>
                      updateItem(selectedIndex, { fontSize: Number(e.target.value) })
                    }
                    className={INPUT_CLS}
                  >
                    <option value={6}>6 (Font 1 · 8×12)</option>
                    <option value={8}>8 (Font 2 · 12×20)</option>
                    <option value={12}>12 (Font 3 · 16×24)</option>
                    <option value={16}>16 (Font 4 · 24×32)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="el-prefix" className={LABEL_CLS}>
                    Prefix Harga
                  </label>
                  <input
                    id="el-prefix"
                    type="text"
                    placeholder='Default: "Rp "'
                    value={selectedItem.prefix ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateItem(selectedIndex, { prefix: val });
                    }}
                    className={INPUT_CLS}
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="el-price-maxwidth" className={LABEL_CLS}>
                    maxWidth auto-downscale (mm)
                  </label>
                  <input
                    id="el-price-maxwidth"
                    type="number"
                    step={0.1}
                    min={0}
                    placeholder="auto"
                    value={selectedItem.maxWidth ?? ''}
                    onChange={(e) =>
                      updateItem(selectedIndex, { maxWidth: parseOptionalNumber(e.target.value) })
                    }
                    className={INPUT_CLS}
                  />
                </div>
              </>
            )}

            {selectedItem.type === 'qrcode' && (
              <>
                <div>
                  <label htmlFor="el-qr-size" className={LABEL_CLS}>
                    size (module dot)
                  </label>
                  <input
                    id="el-qr-size"
                    type="number"
                    step={1}
                    min={1}
                    max={12}
                    value={selectedItem.size ?? 3}
                    onChange={(e) =>
                      updateItem(selectedIndex, {
                        size: Math.max(1, Math.round(Number(e.target.value) || 3)),
                      })
                    }
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label htmlFor="el-qr-ecc" className={LABEL_CLS}>
                    ECC Level
                  </label>
                  <select
                    id="el-qr-ecc"
                    value={selectedItem.ecc ?? 'M'}
                    onChange={(e) =>
                      updateItem(selectedIndex, { ecc: e.target.value as QrEccLevel })
                    }
                    className={INPUT_CLS}
                  >
                    {QR_ECC_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                        {lvl === 'M' ? ' (rekomendasi)' : lvl === 'H' ? ' (lebih besar)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {selectedItem.type === 'barcode' && (
              <div className="col-span-2">
                <label htmlFor="el-bar-height" className={LABEL_CLS}>
                  height (mm) — narrow/wide tetap 2/2 di POS
                </label>
                <input
                  id="el-bar-height"
                  type="number"
                  step={0.1}
                  min={1}
                  max={100}
                  value={selectedItem.height ?? 4.375}
                  onChange={(e) =>
                    updateItem(selectedIndex, { height: Number(e.target.value) || 4.375 })
                  }
                  className={INPUT_CLS}
                />
              </div>
            )}

            {selectedItem.type === 'line' && (
              <>
                <div>
                  <label htmlFor="el-line-w" className={LABEL_CLS}>
                    width (mm)
                  </label>
                  <input
                    id="el-line-w"
                    type="number"
                    step={0.05}
                    min={0.1}
                    value={selectedItem.width}
                    onChange={(e) =>
                      updateItem(selectedIndex, { width: Number(e.target.value) || 0.25 })
                    }
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label htmlFor="el-line-t" className={LABEL_CLS}>
                    thickness (dot!)
                  </label>
                  <input
                    id="el-line-t"
                    type="number"
                    step={1}
                    min={1}
                    value={selectedItem.thickness ?? 120}
                    onChange={(e) =>
                      updateItem(selectedIndex, {
                        thickness: Math.max(1, Math.round(Number(e.target.value) || 2)),
                      })
                    }
                    className={INPUT_CLS}
                  />
                </div>
              </>
            )}

            {selectedItem.type === 'logo' && (
              <>
                <div>
                  <label htmlFor="el-logo-w" className={LABEL_CLS}>
                    Lebar Box (mm)
                  </label>
                  <input
                    id="el-logo-w"
                    type="number"
                    step={0.1}
                    min={1}
                    value={selectedItem.width}
                    onChange={(e) =>
                      updateItem(selectedIndex, { width: Number(e.target.value) || 1 })
                    }
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label htmlFor="el-logo-h" className={LABEL_CLS}>
                    Tinggi Box (mm)
                  </label>
                  <input
                    id="el-logo-h"
                    type="number"
                    step={0.1}
                    min={1}
                    value={selectedItem.height ?? 6}
                    onChange={(e) =>
                      updateItem(selectedIndex, { height: Number(e.target.value) || 1 })
                    }
                    className={INPUT_CLS}
                  />
                </div>

                <div className="col-span-2 sm:col-span-4">
                  <label htmlFor="el-logo-name" className={LABEL_CLS}>
                    File Logo (`logoName`)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="el-logo-name"
                      type="text"
                      value={selectedItem.logoName}
                      onChange={(e) => updateItem(selectedIndex, { logoName: e.target.value })}
                      className={`${INPUT_CLS} flex-1 font-mono`}
                      placeholder="BAGUS_LABEL.bmp"
                    />
                    {storedLogos.length > 0 && (
                      <select
                        aria-label="Pilih logo yang sudah tersimpan di Storage"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            updateItem(selectedIndex, { logoName: e.target.value });
                          }
                        }}
                        className="rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-700 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                      >
                        <option value="">Pilih dari Storage...</option>
                        {storedLogos.map((logo) => (
                          <option key={logo.name} value={logo.name}>
                            {logo.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".bmp,.png,.jpg,.jpeg,.webp,.gif"
                      className="hidden"
                      onChange={handleUploadFile}
                    />
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:opacity-50 dark:border-brand-700 dark:bg-neutral-900 dark:text-brand-300 dark:hover:bg-brand-900/30"
                    >
                      <IconUpload size={14} />
                      {uploadingLogo ? 'Mengunggah...' : 'Upload Logo (PNG/BMP)'}
                    </button>
                  </div>

                  <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/90 p-2 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                    <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>
                      Upload di sini disimpan ke bucket <code>logo/label-logos/</code> untuk{' '}
                      <strong>preview web</strong>. Agar tercetak di printer POS fisik, file
                      bernama sama (mis. <code>{selectedItem.logoName}</code>) tetap wajib
                      tersedia di folder aplikasi POS lokal.
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      ) : (
        <p className="rounded-xl border border-dashed border-neutral-300 p-3 text-center text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
          Klik elemen di daftar atau langsung di preview untuk mengedit properti.
        </p>
      )}
    </div>
  );
}
