'use client';

import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  IconAdjustments,
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBook,
  IconCode,
  IconEye,
  IconRotate2,
  IconSparkles,
  IconX,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Badge, Button, CheckboxInput, Modal, Tabs, useConfirm } from '@/components/ui';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { fetchApi } from '@/lib/fetchApi';
import {
  MAX_TEMPLATE_JSON_BYTES,
  RECEIPT_TYPES,
  RECEIPT_TYPE_LABELS,
  createStarterTemplate,
  getTemplateByteSize,
  parseReceiptTemplateDoc,
  type ReceiptBand,
  type ReceiptElement,
  type ReceiptTemplateDoc,
  type ReceiptType,
} from '@/lib/receipt-template/schema';
import { getDefaultPreset, getPresetsForType } from '@/lib/receipt-template/presets';
import type { StoredReceiptLogo } from '@/lib/receipt-template/logos';
import type { PaperWidthMm } from '@/lib/receipt-template/simulator';
import { ReceiptDnDDesigner } from './ReceiptDnDDesigner';
import { ReceiptElementInspector } from './ReceiptElementInspector';
import { ReceiptGuidePanel } from './ReceiptGuidePanel';
import { ReceiptPreview } from './ReceiptPreview';

const MAX_HISTORY = 20;

export interface GudangOption {
  id: string;
  nama: string;
  kode_gudang: string;
  is_active: boolean;
}

export interface EditableReceiptTemplate {
  id?: string;
  name: string;
  type: ReceiptType;
  gudang_id: string | null;
  schema_version: number;
  is_active: boolean;
  template: unknown;
}

export interface ReceiptTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  template: EditableReceiptTemplate | null;
  gudangList: GudangOption[];
  storedLogos: StoredReceiptLogo[];
  allLogoReferences: string[];
  onLogosChanged: () => void;
  onSaved: () => void;
}

type EditorTab = 'visual' | 'json' | 'guide' | 'preview';

export function ReceiptTemplateModal({
  isOpen,
  onClose,
  template,
  gudangList,
  storedLogos,
  allLogoReferences,
  onLogosChanged,
  onSaved,
}: ReceiptTemplateModalProps) {
  const confirm = useConfirm();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { submitting: saving, runWithLock } = useSubmitLock();
  const nameInputId = useId();
  const typeSelectId = useId();
  const scopeSelectId = useId();

  const editingId = template?.id ?? null;
  const wasOriginallyActive = Boolean(template?.is_active);
  const initialType: ReceiptType = template?.type ?? 'SALE';

  const resolveInitialDoc = useCallback((tpl: EditableReceiptTemplate | null): ReceiptTemplateDoc => {
    const t = tpl?.type ?? 'SALE';
    const parsed = parseReceiptTemplateDoc(tpl?.template);
    return parsed.data ?? createStarterTemplate(t);
  }, []);

  const [name, setName] = useState(template?.name ?? '');
  const [receiptType, setReceiptType] = useState<ReceiptType>(initialType);
  const [gudangId, setGudangId] = useState<string>(template?.gudang_id ?? '');
  const [isActive, setIsActive] = useState<boolean>(template?.is_active ?? false);
  const [doc, setDoc] = useState<ReceiptTemplateDoc>(() => resolveInitialDoc(template));
  const [jsonText, setJsonText] = useState<string>(() =>
    JSON.stringify(resolveInitialDoc(template), null, 2),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<EditorTab>('visual');
  const [selectedBandIndex, setSelectedBandIndex] = useState<number | null>(0);
  const [selectedElementIndex, setSelectedElementIndex] = useState<number | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<{
    bandIndex: number;
    elementIndex: number;
  } | null>(null);
  const [paperWidthMm, setPaperWidthMm] = useState<PaperWidthMm>(58);
  const [presetId, setPresetId] = useState<string>(() => getDefaultPreset(initialType).id);

  // Undo / Redo history stacks
  const [past, setPast] = useState<ReceiptTemplateDoc[]>([]);
  const [future, setFuture] = useState<ReceiptTemplateDoc[]>([]);
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');
  const [prevOpenKey, setPrevOpenKey] = useState<string | null>(null);

  const openKey = isOpen
    ? `${editingId ?? 'new'}|${template?.name ?? ''}|${template?.type ?? 'SALE'}|${template?.gudang_id ?? ''}|${template?.is_active ? '1' : '0'}`
    : null;

  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (isOpen) {
      const nextDoc = resolveInitialDoc(template);
      const nextJson = JSON.stringify(nextDoc, null, 2);
      setName(template?.name ?? '');
      setReceiptType(template?.type ?? 'SALE');
      setGudangId(template?.gudang_id ?? '');
      setIsActive(Boolean(template?.is_active));
      setDoc(nextDoc);
      setJsonText(nextJson);
      setJsonError(null);
      setFormError(null);
      setSelectedBandIndex(0);
      setSelectedElementIndex(null);
      setActiveTab('visual');
      setPresetId(getDefaultPreset(template?.type ?? 'SALE').id);
      setPast([]);
      setFuture([]);
      setInitialSnapshot(
        JSON.stringify({
          name: template?.name ?? '',
          type: template?.type ?? 'SALE',
          gudangId: template?.gudang_id ?? '',
          isActive: Boolean(template?.is_active),
          doc: nextDoc,
        }),
      );
    }
  }

  const currentSnapshot = useMemo(
    () => JSON.stringify({ name, type: receiptType, gudangId, isActive, doc }),
    [name, receiptType, gudangId, isActive, doc],
  );
  const isDirty = isOpen && initialSnapshot !== '' && currentSnapshot !== initialSnapshot;

  const commitDoc = useCallback(
    (nextDoc: ReceiptTemplateDoc) => {
      setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), doc]);
      setFuture([]);
      setDoc(nextDoc);
      setJsonText(JSON.stringify(nextDoc, null, 2));
      setJsonError(null);
    },
    [doc],
  );

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((f) => [doc, ...f.slice(0, MAX_HISTORY - 1)]);
    setDoc(previous);
    setJsonText(JSON.stringify(previous, null, 2));
    setJsonError(null);
  }, [past, doc]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture(future.slice(1));
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), doc]);
    setDoc(next);
    setJsonText(JSON.stringify(next, null, 2));
    setJsonError(null);
  }, [future, doc]);

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleUndo, handleRedo]);

  const activePreset = useMemo(() => {
    const list = getPresetsForType(receiptType);
    return list.find((p) => p.id === presetId) ?? list[0];
  }, [receiptType, presetId]);

  const byteSize = useMemo(() => getTemplateByteSize(doc), [doc]);

  const handleTypeChange = (nextType: ReceiptType) => {
    if (editingId) return;
    setReceiptType(nextType);
    setPresetId(getDefaultPreset(nextType).id);
    const starter = createStarterTemplate(nextType);
    commitDoc(starter);
    setSelectedBandIndex(0);
    setSelectedElementIndex(null);
  };

  const handleJsonChange = (rawText: string) => {
    setJsonText(rawText);
    try {
      const parsedObj: unknown = JSON.parse(rawText);
      const validated = parseReceiptTemplateDoc(parsedObj);
      if (!validated.data) {
        setJsonError(validated.error);
        return;
      }
      if (validated.data.type !== receiptType) {
        setJsonError(`template.type harus '${receiptType}'`);
        return;
      }
      setJsonError(null);
      setDoc(validated.data);
    } catch (err) {
      setJsonError(err instanceof Error ? `JSON tidak valid: ${err.message}` : 'JSON tidak valid.');
    }
  };

  const handleFormatJson = () => {
    try {
      const formatted = JSON.stringify(JSON.parse(jsonText), null, 2);
      setJsonText(formatted);
    } catch {
      toast.error('JSON belum valid untuk dirapikan.');
    }
  };

  const handleResetStarter = async () => {
    const ok = await confirm({
      title: 'Reset ke Template Default v2?',
      message: `Seluruh perubahan band & elemen saat ini akan diganti dengan template bawaan ${RECEIPT_TYPE_LABELS[receiptType]}. Anda tetap bisa Undo sebelum menyimpan.`,
      confirmLabel: 'Reset',
      cancelLabel: 'Batal',
    });
    if (!ok) return;
    commitDoc(createStarterTemplate(receiptType));
    setSelectedBandIndex(0);
    setSelectedElementIndex(null);
  };

  const handleUpdateBand = (bandIndex: number, patch: Partial<ReceiptBand>) => {
    const nextBands = doc.bands.map((b, idx) => (idx === bandIndex ? { ...b, ...patch } : b));
    commitDoc({ ...doc, bands: nextBands });
  };

  const handleDuplicateBand = (bandIndex: number) => {
    if (doc.bands.length >= 20) {
      toast.error('Maksimal 20 band per template.');
      return;
    }
    const source = doc.bands[bandIndex];
    if (!source) return;
    const copy: ReceiptBand = {
      ...source,
      name: `${source.name}_copy`,
      elements: source.elements.map((el) => ({ ...el })),
    };
    const nextBands = [...doc.bands];
    nextBands.splice(bandIndex + 1, 0, copy);
    commitDoc({ ...doc, bands: nextBands });
    setSelectedBandIndex(bandIndex + 1);
    setSelectedElementIndex(null);
  };

  const handleDeleteBand = (bandIndex: number) => {
    if (doc.bands.length <= 1) {
      toast.error('Template minimal harus memiliki 1 band.');
      return;
    }
    const nextBands = doc.bands.filter((_, idx) => idx !== bandIndex);
    commitDoc({ ...doc, bands: nextBands });
    setSelectedBandIndex(Math.max(0, Math.min(bandIndex, nextBands.length - 1)));
    setSelectedElementIndex(null);
  };

  const handleUpdateElement = (
    bandIndex: number,
    elementIndex: number,
    patch: Partial<ReceiptElement>,
  ) => {
    const nextBands = doc.bands.map((b, bIdx) => {
      if (bIdx !== bandIndex) return b;
      return {
        ...b,
        elements: b.elements.map((el, eIdx) =>
          eIdx === elementIndex ? ({ ...el, ...patch } as ReceiptElement) : el,
        ),
      };
    });
    commitDoc({ ...doc, bands: nextBands });
  };

  const handleDuplicateElement = (bandIndex: number, elementIndex: number) => {
    const band = doc.bands[bandIndex];
    const source = band?.elements[elementIndex];
    if (!band || !source) return;
    if (band.elements.length >= 100) {
      toast.error('Maksimal 100 elemen per band.');
      return;
    }
    const copy: ReceiptElement = {
      ...source,
      lines: Array.isArray(source.lines) ? [...source.lines] : source.lines,
    };
    const nextBands = doc.bands.map((b, bIdx) => {
      if (bIdx !== bandIndex) return b;
      const els = [...b.elements];
      els.splice(elementIndex + 1, 0, copy);
      return { ...b, elements: els };
    });
    commitDoc({ ...doc, bands: nextBands });
    setSelectedBandIndex(bandIndex);
    setSelectedElementIndex(elementIndex + 1);
  };

  const handleMoveElementToBand = (fromBand: number, elementIndex: number, toBand: number) => {
    const moving = doc.bands[fromBand]?.elements[elementIndex];
    if (!moving || fromBand === toBand) return;
    let newIndex = 0;
    const nextBands = doc.bands.map((b, idx) => {
      if (idx === fromBand) {
        return { ...b, elements: b.elements.filter((_, i) => i !== elementIndex) };
      }
      if (idx === toBand) {
        newIndex = b.elements.length;
        return { ...b, elements: [...b.elements, moving] };
      }
      return b;
    });
    commitDoc({ ...doc, bands: nextBands });
    setSelectedBandIndex(toBand);
    setSelectedElementIndex(newIndex);
  };

  const handleDeleteElement = (bandIndex: number, elementIndex: number) => {
    const nextBands = doc.bands.map((b, bIdx) =>
      bIdx === bandIndex
        ? { ...b, elements: b.elements.filter((_, i) => i !== elementIndex) }
        : b,
    );
    commitDoc({ ...doc, bands: nextBands });
    setSelectedElementIndex(null);
  };

  const handlePreviewSelect = (bandIndex: number, elementIndex: number) => {
    setSelectedBandIndex(bandIndex);
    setSelectedElementIndex(elementIndex >= 0 ? elementIndex : null);
    if (!isDesktop && activeTab === 'preview') {
      setActiveTab('visual');
    }
  };

  const handleRequestClose = async () => {
    if (saving) return;
    if (isDirty) {
      const ok = await confirm({
        title: 'Buang Perubahan?',
        message: 'Ada perubahan template struk yang belum disimpan. Yakin ingin menutup editor?',
        confirmLabel: 'Buang',
        cancelLabel: 'Lanjut Edit',
        danger: true,
      });
      if (!ok) return;
    }
    onClose();
  };

  const handleSave = async () => {
    setFormError(null);
    if (!name.trim()) {
      setFormError('Nama template wajib diisi.');
      return;
    }
    if (jsonError) {
      setFormError(`Perbaiki error JSON terlebih dahulu: ${jsonError}`);
      setActiveTab('json');
      return;
    }
    if (byteSize > MAX_TEMPLATE_JSON_BYTES) {
      setFormError('Ukuran template JSON melebihi batas 64 KB.');
      return;
    }

    if (wasOriginallyActive && !isActive) {
      const ok = await confirm({
        title: 'Nonaktifkan Template Aktif?',
        message:
          'Jika tidak ada template aktif lain pada cakupan ini, POS akan otomatis fallback ke layout bawaan aplikasi.',
        confirmLabel: 'Ya, Nonaktifkan',
        cancelLabel: 'Batal',
      });
      if (!ok) return;
    }

    await runWithLock(async () => {
      try {
        const url = editingId ? `/api/receipt-templates/${editingId}` : '/api/receipt-templates';
        const method = editingId ? 'PUT' : 'POST';
        const res = await fetchApi(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            type: receiptType,
            gudang_id: gudangId || null,
            is_active: isActive,
            template: doc,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setFormError(data.error || 'Gagal menyimpan template struk.');
          return;
        }
        toast.success(editingId ? 'Template struk diperbarui.' : 'Template struk dibuat.');
        onSaved();
        onClose();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal menghubungi server.');
      }
    });
  };

  const tabItems = isDesktop
    ? [
        { id: 'visual', label: 'Visual DnD', icon: <IconAdjustments size={14} /> },
        { id: 'json', label: 'JSON', icon: <IconCode size={14} /> },
        { id: 'guide', label: 'Panduan', icon: <IconBook size={14} /> },
      ]
    : [
        { id: 'visual', label: 'Visual', icon: <IconAdjustments size={14} /> },
        { id: 'preview', label: 'Preview', icon: <IconEye size={14} /> },
        { id: 'json', label: 'JSON', icon: <IconCode size={14} /> },
        { id: 'guide', label: 'Panduan', icon: <IconBook size={14} /> },
      ];

  return (
    <Modal isOpen={isOpen} onClose={handleRequestClose} size="full" isFullScreenOnMobile showCloseButton={false}>
      <div className="flex h-[100dvh] max-h-[100dvh] flex-col overflow-hidden bg-neutral-50 sm:h-[92dvh] sm:max-h-[92dvh] dark:bg-neutral-950">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-2.5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex min-w-0 items-center gap-2.5">
            <h2 className="truncate text-base font-bold text-neutral-900 dark:text-white">
              {editingId ? 'Edit Template Struk' : 'Template Struk Baru'}
            </h2>
            <Badge variant={isActive ? 'success' : 'default'}>
              {isActive ? 'Aktif' : 'Draft'}
            </Badge>
            <Badge variant="info">{RECEIPT_TYPE_LABELS[receiptType]}</Badge>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="rounded-lg border border-neutral-200 bg-white p-1.5 text-neutral-600 hover:bg-neutral-100 disabled:opacity-35 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
            >
              <IconArrowBackUp size={15} />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
              className="rounded-lg border border-neutral-200 bg-white p-1.5 text-neutral-600 hover:bg-neutral-100 disabled:opacity-35 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
            >
              <IconArrowForwardUp size={15} />
            </button>
            <button
              type="button"
              onClick={handleResetStarter}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <IconRotate2 size={14} />
              <span className="hidden sm:inline">Reset Default</span>
            </button>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Tutup editor"
              className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
            >
              <IconX size={18} />
            </button>
          </div>
        </div>

        {/* Metadata bar */}
        <div className="grid gap-2.5 border-b border-neutral-200 bg-white px-4 py-2 sm:grid-cols-12 sm:items-end dark:border-neutral-800 dark:bg-neutral-900/80">
          <div className="sm:col-span-4">
            <label
              htmlFor={nameInputId}
              className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase dark:text-neutral-400"
            >
              Nama Template
            </label>
            <input
              id={nameInputId}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mis. Struk Penjualan Utama"
              className="w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor={typeSelectId}
              className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase dark:text-neutral-400"
            >
              Tipe Struk
            </label>
            <select
              id={typeSelectId}
              value={receiptType}
              disabled={Boolean(editingId)}
              onChange={(e) => handleTypeChange(e.target.value as ReceiptType)}
              className="w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-900 disabled:opacity-60 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
            >
              {RECEIPT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {RECEIPT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label
              htmlFor={scopeSelectId}
              className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase dark:text-neutral-400"
            >
              Cakupan Cabang
            </label>
            <select
              id={scopeSelectId}
              value={gudangId}
              onChange={(e) => setGudangId(e.target.value)}
              className="w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
            >
              <option value="">Global (Semua Cabang)</option>
              {gudangList.map((g) => (
                <option key={g.id} value={g.id}>
                  Override: {g.nama} ({g.kode_gudang})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-4 pb-1 sm:col-span-3">
            <CheckboxInput
              label="Aktifkan"
              checked={isActive}
              onChange={(checked) => setIsActive(checked)}
            />
            <CheckboxInput
              label="Auto Cut"
              checked={doc.auto_cut}
              onChange={(checked) => commitDoc({ ...doc, auto_cut: checked })}
            />
          </div>
        </div>

        {formError && (
          <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
            <IconAlertTriangle size={14} className="shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Main body: 3 independent-scroll columns on desktop (Band | Inspector | Preview) */}
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(600px,1.4fr)_minmax(350px,1fr)] xl:grid-cols-[minmax(720px,1.45fr)_minmax(420px,1fr)]">
          {/* Left editor pane (contains Tabs + Band/Inspector or JSON/Guide) */}
          <div className="flex min-h-0 flex-col border-neutral-200 lg:border-r dark:border-neutral-800">
            <div className="shrink-0 border-b border-neutral-200 bg-white px-3 dark:border-neutral-800 dark:bg-neutral-900">
              <Tabs
                items={tabItems}
                activeId={activeTab}
                onChange={(id) => setActiveTab(id as EditorTab)}
              />
            </div>

            {activeTab === 'visual' ? (
              <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[290px_minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[330px_minmax(0,1fr)]">
                <div className="p-3 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-neutral-200 dark:lg:border-neutral-800">
                  <ReceiptDnDDesigner
                    doc={doc}
                    selectedBandIndex={selectedBandIndex}
                    selectedElementIndex={selectedElementIndex}
                    onChange={commitDoc}
                    onSelect={(bIdx, eIdx) => {
                      setSelectedBandIndex(bIdx);
                      setSelectedElementIndex(eIdx);
                    }}
                    onHover={setHoveredTarget}
                    onDeleteElement={handleDeleteElement}
                    onDuplicateElement={handleDuplicateElement}
                  />
                </div>
                <div className="border-t border-neutral-200 p-3 lg:min-h-0 lg:overflow-y-auto lg:border-t-0 dark:border-neutral-800">
                  <ReceiptElementInspector
                    doc={doc}
                    selectedBandIndex={selectedBandIndex}
                    selectedElementIndex={selectedElementIndex}
                    sampleContext={activePreset.context}
                    storedLogos={storedLogos}
                    allLogoReferences={allLogoReferences}
                    onUpdateBand={handleUpdateBand}
                    onUpdateElement={handleUpdateElement}
                    onDuplicateElement={handleDuplicateElement}
                    onMoveElementToBand={handleMoveElementToBand}
                    onDeleteElement={handleDeleteElement}
                    onDeleteBand={handleDeleteBand}
                    onDuplicateBand={handleDuplicateBand}
                    onLogosChanged={onLogosChanged}
                  />
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {activeTab === 'json' && (
                  <div className="flex h-full flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-neutral-500">
                        Editor JSON FRX-style v2 (validasi Zod real-time)
                      </span>
                      <button
                        type="button"
                        onClick={handleFormatJson}
                        className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                      >
                        <IconSparkles size={12} /> Rapikan JSON
                      </button>
                    </div>
                    {jsonError && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                        {jsonError}
                      </div>
                    )}
                    <textarea
                      value={jsonText}
                      onChange={(e) => handleJsonChange(e.target.value)}
                      spellCheck={false}
                      className="min-h-[420px] flex-1 rounded-xl border border-neutral-200 bg-white p-3 font-mono text-[11px] leading-relaxed text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                      aria-label="JSON Template Struk"
                    />
                  </div>
                )}

                {activeTab === 'guide' && <ReceiptGuidePanel receiptType={receiptType} />}

                {activeTab === 'preview' && !isDesktop && (
                  <ReceiptPreview
                    doc={doc}
                    paperWidthMm={paperWidthMm}
                    onPaperWidthChange={setPaperWidthMm}
                    presetId={presetId}
                    onPresetChange={setPresetId}
                    selectedBandIndex={selectedBandIndex}
                    selectedElementIndex={selectedElementIndex}
                    hoveredTarget={hoveredTarget}
                    storedLogos={storedLogos}
                    onSelectTarget={handlePreviewSelect}
                  />
                )}
              </div>
            )}
          </div>

          {/* Right sticky preview pane (desktop) */}
          {isDesktop && (
            <div className="flex min-h-0 flex-col overflow-hidden p-3">
              <ReceiptPreview
                doc={doc}
                paperWidthMm={paperWidthMm}
                onPaperWidthChange={setPaperWidthMm}
                presetId={presetId}
                onPresetChange={setPresetId}
                selectedBandIndex={selectedBandIndex}
                selectedElementIndex={selectedElementIndex}
                hoveredTarget={hoveredTarget}
                storedLogos={storedLogos}
                onSelectTarget={handlePreviewSelect}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 bg-white px-4 py-2.5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
            <span className="font-mono font-semibold">{(byteSize / 1024).toFixed(1)} KB</span> / 64 KB
            {' · '}
            {doc.bands.length} band
            {isDirty ? ' · Belum disimpan' : ''}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleRequestClose} disabled={saving}>
              Batal
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSave}
              disabled={saving || Boolean(jsonError)}
            >
              {saving ? 'Menyimpan…' : editingId ? 'Simpan Perubahan' : 'Simpan Template'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
