'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  IconX,
  IconAlertTriangle,
  IconAdjustments,
  IconCode,
  IconTerminal2,
  IconBook,
  IconEye,
  IconChevronDown,
  IconCopy,
  IconCheck,
  IconSparkles,
  IconRotate2,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import {
  Modal,
  Button,
  Badge,
  CheckboxInput,
  Tabs,
  useConfirm,
} from '@/components/ui';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { fetchApi } from '@/lib/fetchApi';
import {
  DEFAULT_TEMPLATE_CONTENT,
  LABEL_LANGUAGES,
  SAMPLE_DATA_PRESETS,
  parseTemplateContent,
  type LabelSampleItem,
  type LabelTemplateContent,
} from '@/lib/label-template/schema';
import { simulateLabelLayout } from '@/lib/label-template/tspl-sim';
import { listLabelLogos, type StoredLabelLogo } from '@/lib/label-template/logos';
import { LabelLayoutPreview } from './LabelLayoutPreview';
import { ElementInspector } from './ElementInspector';
import { PreviewDataPicker } from './PreviewDataPicker';
import { FormatGuidePanel } from './FormatGuidePanel';

export interface EditableLabelTemplate {
  id?: string;
  name: string;
  language: string;
  content_json: unknown;
  active: boolean;
}

export interface LabelTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  template: EditableLabelTemplate | null;
  onSaved: () => void;
}

type DesktopTab = 'visual' | 'json' | 'tspl' | 'guide';
type MobileTab = 'preview' | DesktopTab;

function stringifyContent(raw: unknown): string {
  if (typeof raw === 'string') {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }
  return JSON.stringify(raw ?? DEFAULT_TEMPLATE_CONTENT, null, 2);
}

export function LabelTemplateModal({
  isOpen,
  onClose,
  template,
  onSaved,
}: LabelTemplateModalProps) {
  const confirm = useConfirm();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { submitting: saving, runWithLock } = useSubmitLock();

  const editingId = template?.id ?? null;
  const initialName = template?.name ?? '';
  const initialLanguage = template?.language ?? 'TSPL';
  const initialActive = template?.active ?? true;
  const initialJson = useMemo(
    () => stringifyContent(template?.content_json ?? DEFAULT_TEMPLATE_CONTENT),
    [template],
  );

  const [name, setName] = useState(initialName);
  const [language, setLanguage] = useState(initialLanguage);
  const [active, setActive] = useState(initialActive);
  const [jsonText, setJsonText] = useState(initialJson);
  const [formError, setFormError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MobileTab>('visual');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(0);
  const [sample, setSample] = useState<LabelSampleItem>(SAMPLE_DATA_PRESETS[0].item);
  const [forceQrByteMode, setForceQrByteMode] = useState(false);
  const [showRollStrip, setShowRollStrip] = useState(false);
  const [copiedTspl, setCopiedTspl] = useState(false);

  const [storedLogos, setStoredLogos] = useState<StoredLabelLogo[]>([]);
  const [logoUrls, setLogoUrls] = useState<Record<string, string>>({});

  // Sync form state whenever modal opens for a different template
  const openKey = isOpen ? `${editingId ?? 'new'}|${initialName}|${initialJson}` : null;
  const [prevOpenKey, setPrevOpenKey] = useState<string | null>(null);
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (isOpen) {
      setName(initialName);
      setLanguage(initialLanguage);
      setActive(initialActive);
      setJsonText(initialJson);
      setFormError(null);
      setSelectedIndex(0);
      setActiveTab('visual');
      setCopiedTspl(false);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const loadLogos = async () => {
      const list = await listLabelLogos();
      if (!alive) return;
      setStoredLogos(list);
      const map: Record<string, string> = {};
      for (const item of list) {
        map[item.name] = item.publicUrl;
      }
      setLogoUrls(map);
    };
    void loadLogos();
    return () => {
      alive = false;
    };
  }, [isOpen]);

  const parsed = useMemo(() => parseTemplateContent(jsonText), [jsonText]);

  // Build 3-column samples so Roll Strip mirrors real multi-item variation
  const rollSamples = useMemo<LabelSampleItem[]>(
    () => [
      sample,
      SAMPLE_DATA_PRESETS[1].item,
      SAMPLE_DATA_PRESETS[2].item,
    ],
    [sample],
  );

  const simulation = useMemo(() => {
    if (!parsed.data) return null;
    return simulateLabelLayout(parsed.data, rollSamples, {
      forceQrByteMode,
      simulateColumns: showRollStrip ? undefined : 1,
    });
  }, [parsed.data, rollSamples, forceQrByteMode, showRollStrip]);

  const blockingWarnings = useMemo(
    () =>
      (simulation?.warnings ?? []).filter(
        (w) => w.kind === 'out_of_bounds' || w.kind === 'overlap' || w.kind === 'cut_line_cross',
      ),
    [simulation],
  );

  const advisoryWarnings = useMemo(
    () =>
      (simulation?.warnings ?? []).filter(
        (w) => w.kind === 'qr_byte_mode_risk' || w.kind === 'sanitized_chars',
      ),
    [simulation],
  );

  const isDirty =
    name !== initialName ||
    language !== initialLanguage ||
    active !== initialActive ||
    jsonText !== initialJson;

  const currentTab: MobileTab = isDesktop && activeTab === 'preview' ? 'visual' : activeTab;

  const handleVisualChange = (next: LabelTemplateContent) => {
    setJsonText(JSON.stringify(next, null, 2));
    setFormError(null);
  };

  const handleNudgeItem = (index: number, dxMm: number, dyMm: number) => {
    if (!parsed.data) return;
    const item = parsed.data.items[index];
    if (!item) return;
    const nextX = Number((item.x + dxMm).toFixed(2));
    const nextY = Number((item.y + dyMm).toFixed(2));
    const items = parsed.data.items.map((it, i) =>
      i === index ? { ...it, x: nextX, y: nextY } : it,
    );
    handleVisualChange({ ...parsed.data, items });
  };

  const handleFormatJson = () => {
    if (parsed.data) {
      setJsonText(JSON.stringify(parsed.data, null, 2));
      toast.success('JSON dirapikan');
    } else {
      try {
        setJsonText(JSON.stringify(JSON.parse(jsonText), null, 2));
        toast.success('JSON dirapikan');
      } catch {
        toast.error('Tidak bisa merapikan: sintaks JSON tidak valid.');
      }
    }
  };

  const handleResetDefault = () => {
    setJsonText(JSON.stringify(DEFAULT_TEMPLATE_CONTENT, null, 2));
    setSelectedIndex(0);
    setFormError(null);
    toast.success('Direset ke preset Label Harga 33.7×15');
  };

  const handleCopyTspl = async () => {
    if (!simulation?.tsplCommands) return;
    try {
      await navigator.clipboard.writeText(simulation.tsplCommands);
      setCopiedTspl(true);
      toast.success('Perintah TSPL disalin');
      setTimeout(() => setCopiedTspl(false), 1800);
    } catch {
      toast.error('Gagal menyalin perintah TSPL');
    }
  };

  const handleLogoUploaded = (logo: StoredLabelLogo) => {
    setStoredLogos((prev) => {
      const exists = prev.some((l) => l.name === logo.name);
      if (exists) return prev.map((l) => (l.name === logo.name ? logo : l));
      return [...prev, logo].sort((a, b) => a.name.localeCompare(b.name));
    });
    setLogoUrls((prev) => ({ ...prev, [logo.name]: logo.publicUrl }));
  };

  const handleRequestClose = () => {
    if (saving) return;
    if (!isDirty) {
      onClose();
      return;
    }
    void confirm({
      title: 'Tutup tanpa menyimpan?',
      message: 'Ada perubahan layout yang belum disimpan. Yakin ingin keluar?',
      confirmLabel: 'Ya, Tutup',
      danger: true,
      onConfirm: () => {
        onClose();
      },
    });
  };

  const executeSave = async () => {
    await runWithLock(async () => {
      setFormError(null);
      const trimmedName = name.trim();
      if (!trimmedName) {
        setFormError('Nama template wajib diisi.');
        return;
      }
      if (!parsed.data) {
        setFormError(parsed.error || 'Format JSON template tidak valid.');
        return;
      }

      try {
        const url = editingId ? `/api/templates/${editingId}` : '/api/templates';
        const method = editingId ? 'PUT' : 'POST';

        const res = await fetchApi(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: trimmedName,
            language,
            content_json: parsed.data,
            active,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Gagal menyimpan template');
        }

        toast.success(
          editingId
            ? 'Template diperbarui. Muat ulang/restart terminal POS agar cache template ikut segar.'
            : 'Template baru berhasil ditambahkan.',
        );
        onSaved();
        onClose();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan template';
        setFormError(msg);
      }
    });
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!name.trim()) {
      setFormError('Nama template wajib diisi.');
      return;
    }
    if (!parsed.data) {
      setFormError(parsed.error || 'Format JSON template tidak valid.');
      return;
    }

    if (blockingWarnings.length > 0) {
      void confirm({
        title: `Simpan dengan ${blockingWarnings.length} peringatan layout?`,
        message: (
          <div className="space-y-1.5 text-left text-xs">
            <p>Ditemukan potensi overflow/tabrakan pada simulasi 203 DPI:</p>
            <ul className="list-inside list-disc space-y-0.5 text-neutral-600 dark:text-neutral-300">
              {blockingWarnings.slice(0, 4).map((w, i) => (
                <li key={i}>{w.message}</li>
              ))}
              {blockingWarnings.length > 4 && (
                <li>...dan {blockingWarnings.length - 4} peringatan lainnya.</li>
              )}
            </ul>
          </div>
        ),
        confirmLabel: 'Tetap Simpan',
        danger: true,
        onConfirm: () => {
          void executeSave();
        },
      });
      return;
    }

    void executeSave();
  };

  const tabItems = [
    ...(!isDesktop
      ? [{ id: 'preview', label: 'Preview', icon: <IconEye size={15} /> }]
      : []),
    { id: 'visual', label: 'Visual', icon: <IconAdjustments size={15} /> },
    { id: 'json', label: 'JSON', icon: <IconCode size={15} /> },
    { id: 'tspl', label: 'TSPL', icon: <IconTerminal2 size={15} /> },
    { id: 'guide', label: 'Panduan', icon: <IconBook size={15} /> },
  ];

  const previewSection = (
    <div className="flex flex-col gap-3">
      <LabelLayoutPreview
        content={parsed.data}
        samples={rollSamples}
        mode="editor"
        selectedIndex={selectedIndex}
        onSelectIndex={setSelectedIndex}
        onNudgeItem={handleNudgeItem}
        logoUrls={logoUrls}
        simulation={simulation ?? undefined}
        forceQrByteMode={forceQrByteMode}
        onToggleQrByteMode={setForceQrByteMode}
        showRollStrip={showRollStrip}
        onToggleRollStrip={setShowRollStrip}
      />

      <PreviewDataPicker sample={sample} onChange={setSample} />

      {blockingWarnings.length > 0 && (
        <div
          role="alert"
          className="border-accent-rose-200 bg-accent-rose-50/90 text-accent-rose-800 dark:border-accent-rose-800/60 dark:bg-accent-rose-950/40 dark:text-accent-rose-200 rounded-xl border p-2.5 text-xs"
        >
          <p className="mb-1 flex items-center gap-1.5 font-bold">
            <IconAlertTriangle size={14} />
            {blockingWarnings.length} Peringatan Overflow / Tabrakan
          </p>
          <ul className="list-inside list-disc space-y-0.5 text-[11px]">
            {blockingWarnings.slice(0, 6).map((w, i) => (
              <li key={i}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}

      {advisoryWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="mb-1 font-bold">Catatan Simulasi</p>
          <ul className="list-inside list-disc space-y-0.5 text-[11px]">
            {advisoryWarnings.slice(0, 4).map((w, i) => (
              <li key={i}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  const rightTabContent = (
    <div className="flex flex-1 flex-col gap-3">
      {currentTab === 'visual' && (
        parsed.data ? (
          <ElementInspector
            content={parsed.data}
            onChange={handleVisualChange}
            selectedIndex={selectedIndex}
            onSelectIndex={setSelectedIndex}
            storedLogos={storedLogos}
            onLogoUploaded={handleLogoUploaded}
          />
        ) : (
          <div
            role="alert"
            className="border-accent-rose-200 bg-accent-rose-50 text-accent-rose-800 dark:border-accent-rose-800/60 dark:bg-accent-rose-950/40 dark:text-accent-rose-200 rounded-xl border p-4 text-xs"
          >
            <p className="font-bold">JSON belum valid untuk mode Visual</p>
            <p className="mt-1">{parsed.error}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => setActiveTab('json')}
            >
              Buka Tab JSON
            </Button>
          </div>
        )
      )}

      {currentTab === 'json' && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="lt-json-editor"
              className="text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Desain JSON (`content_json`)
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFormatJson}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                <IconSparkles size={13} />
                Format
              </button>
              <button
                type="button"
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                <IconRotate2 size={13} />
                Reset Default
              </button>
            </div>
          </div>

          <textarea
            id="lt-json-editor"
            spellCheck={false}
            value={jsonText}
            onChange={(e) => {
              setJsonText(e.target.value);
              setFormError(null);
            }}
            className={`min-h-[360px] w-full resize-y rounded-xl border bg-neutral-50 p-3 font-mono text-xs leading-relaxed text-neutral-900 shadow-inner focus:ring-1 focus:outline-none dark:bg-neutral-950 dark:text-neutral-100 ${
              parsed.error
                ? 'border-accent-rose-400 focus:border-accent-rose-500 focus:ring-accent-rose-500'
                : 'border-neutral-200 focus:border-brand-500 focus:ring-brand-500 dark:border-neutral-800'
            }`}
          />

          {parsed.error && (
            <p
              role="alert"
              className="text-accent-rose-600 dark:text-accent-rose-400 text-xs font-medium"
            >
              {parsed.error}
            </p>
          )}
        </div>
      )}

      {currentTab === 'tspl' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Pratinjau Perintah TSPL (Simulasi 203 DPI)
            </p>
            <button
              type="button"
              onClick={() => void handleCopyTspl()}
              disabled={!simulation}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
            >
              {copiedTspl ? <IconCheck size={13} /> : <IconCopy size={13} />}
              {copiedTspl ? 'Tersalin' : 'Salin TSPL'}
            </button>
          </div>
          <pre className="max-h-[420px] overflow-auto rounded-xl border border-neutral-800 bg-neutral-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
            {simulation?.tsplCommands || '// Perbaiki JSON untuk melihat output TSPL'}
          </pre>
        </div>
      )}

      {currentTab === 'guide' && <FormatGuidePanel />}
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleRequestClose}
      title={editingId ? 'Edit Template Label' : 'Tambah Template Label Baru'}
      size="4xl"
      isFullScreenOnMobile
      headerExtra={
        <div className="flex items-center gap-2">
          {isDirty && (
            <Badge variant="warning" size="sm">
              Belum disimpan
            </Badge>
          )}
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Tutup modal template label"
            className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            <IconX size={18} />
          </button>
        </div>
      }
      footer={
        <div className="flex flex-col-reverse items-stretch justify-between gap-2 sm:flex-row sm:items-center">
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {blockingWarnings.length > 0
              ? `${blockingWarnings.length} peringatan aktif (akan diminta konfirmasi saat simpan).`
              : parsed.data
                ? 'Layout valid dan siap disimpan.'
                : 'Perbaiki struktur JSON sebelum menyimpan.'}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="subtle"
              size="sm"
              disabled={saving}
              onClick={handleRequestClose}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={saving}
              disabled={saving || !parsed.data}
              onClick={() => handleSubmit()}
            >
              Simpan Template
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="border-accent-rose-200 bg-accent-rose-50 text-accent-rose-700 dark:border-accent-rose-800/50 dark:bg-accent-rose-950/40 dark:text-accent-rose-300 rounded-xl border p-3 text-sm"
          >
            {formError}
          </div>
        )}

        {/* Template metadata row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end">
          <div>
            <label
              htmlFor="lt-name"
              className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Nama Template
            </label>
            <input
              id="lt-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFormError(null);
              }}
              placeholder="Contoh: Label Harga 33.7×15"
              className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 shadow-xs focus:border-brand-500 focus:ring-1 focus:ring-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="lt-language"
              className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Bahasa Printer
            </label>
            <div className="relative">
              <select
                id="lt-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full appearance-none rounded-xl border border-neutral-200 bg-white py-2 pr-9 pl-3 text-sm text-neutral-900 shadow-xs focus:border-brand-500 focus:ring-1 focus:ring-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              >
                {LABEL_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang === 'TSPL'
                      ? 'TSPL (TSC / Xprinter)'
                      : lang === 'ZPL'
                        ? 'ZPL (Zebra)'
                        : 'ESC-POS (Epson)'}
                  </option>
                ))}
              </select>
              <IconChevronDown
                size={16}
                className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-neutral-400"
              />
            </div>
          </div>

          <div className="pb-1">
            <CheckboxInput
              id="lt-active"
              label="Template Aktif"
              checked={active}
              onChange={(checked) => setActive(checked)}
            />
          </div>
        </div>

        {/* Desktop Split-Pane / Mobile Tabbed */}
        {isDesktop ? (
          <div className="grid grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] items-start gap-4">
            <div className="sticky top-0">{previewSection}</div>
            <div className="flex min-w-0 flex-col gap-3">
              <Tabs
                items={tabItems}
                activeId={currentTab}
                onChange={(id) => setActiveTab(id as MobileTab)}
              />
              {rightTabContent}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Tabs
              items={tabItems}
              activeId={currentTab}
              onChange={(id) => setActiveTab(id as MobileTab)}
            />
            {currentTab === 'preview' ? previewSection : rightTabContent}
          </div>
        )}
      </form>
    </Modal>
  );
}
