'use client';

import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  IconAlertTriangle,
  IconCheck,
  IconCopy,
  IconEdit,
  IconPlus,
  IconReceipt,
  IconRefresh,
  IconSearch,
  IconShieldLock,
  IconTrash,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import {
  AmbientLayout,
  Badge,
  Button,
  EmptyState,
  Modal,
  PageLoadingSpinner,
  useConfirm,
} from '@/components/ui';
import { AdminOnly } from '@/components/role';
import { useAuthStore } from '@/lib/auth';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { fetchApi } from '@/lib/fetchApi';
import { formatDateWIB } from '@/lib/utils';
import { listReceiptLogos, type StoredReceiptLogo } from '@/lib/receipt-template/logos';
import {
  RECEIPT_TYPES,
  RECEIPT_TYPE_LABELS,
  createStarterTemplate,
  parseReceiptTemplateDoc,
  type ReceiptType,
} from '@/lib/receipt-template/schema';
import { ReceiptPreview } from '@/components/receipt-templates/ReceiptPreview';
import {
  ReceiptTemplateModal,
  type EditableReceiptTemplate,
  type GudangOption,
} from '@/components/receipt-templates/ReceiptTemplateModal';

interface ReceiptTemplateRow {
  id: string;
  name: string;
  type: ReceiptType;
  gudang_id: string | null;
  schema_version: number;
  is_active: boolean;
  template: unknown;
  created_at: string | null;
  updated_at: string;
}

function AdminFallback() {
  const initialized = useAuthStore((s) => s.initialized);
  if (!initialized) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <PageLoadingSpinner message="Memeriksa hak akses…" />
      </div>
    );
  }
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
          <IconShieldLock size={24} stroke={1.5} />
        </div>
        <h2 className="text-base font-bold text-neutral-900 dark:text-white">
          Akses Khusus Admin
        </h2>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Halaman pengelolaan Template Struk hanya dapat diakses oleh akun Admin.
        </p>
      </div>
    </div>
  );
}

export default function ReceiptTemplatesPage() {
  const confirm = useConfirm();
  const [templates, setTemplates] = useState<ReceiptTemplateRow[]>([]);
  const [gudangList, setGudangList] = useState<GudangOption[]>([]);
  const [allLogoReferences, setAllLogoReferences] = useState<string[]>([]);
  const [storedLogos, setStoredLogos] = useState<StoredReceiptLogo[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 200);
  const dupSelectId = useId();
  const searchInputId = useId();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EditableReceiptTemplate | null>(null);

  const [dupTarget, setDupTarget] = useState<ReceiptTemplateRow | null>(null);
  const [dupGudangId, setDupGudangId] = useState<string>('');

  const loadLogos = useCallback(async () => {
    try {
      const logos = await listReceiptLogos();
      setStoredLogos(logos);
    } catch {
      // Non-fatal
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      if (scopeFilter !== 'all') params.set('gudang_id', scopeFilter);
      if (includeArchived) params.set('include_archived', 'true');

      const res = await fetchApi(`/api/receipt-templates?${params.toString()}`);
      const data = (await res.json().catch(() => ({}))) as {
        templates?: ReceiptTemplateRow[];
        gudangList?: GudangOption[];
        allLogoReferences?: string[];
        error?: string;
      };
      if (!res.ok) {
        setFetchError(data.error || 'Gagal memuat daftar template struk.');
        return;
      }
      setTemplates(data.templates ?? []);
      setGudangList(data.gudangList ?? []);
      setAllLogoReferences(data.allLogoReferences ?? []);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Gagal menghubungi server.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, scopeFilter, includeArchived]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    loadLogos();
  }, [loadLogos]);

  const gudangNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of gudangList) {
      map.set(g.id, `${g.nama} (${g.kode_gudang})`);
    }
    return map;
  }, [gudangList]);

  const filteredTemplates = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter((row) => {
      const scopeLabel = row.gudang_id
        ? (gudangNameMap.get(row.gudang_id) ?? '').toLowerCase()
        : 'global';
      return (
        row.name.toLowerCase().includes(q) ||
        RECEIPT_TYPE_LABELS[row.type].toLowerCase().includes(q) ||
        scopeLabel.includes(q)
      );
    });
  }, [templates, debouncedSearch, gudangNameMap]);

  const { globalTemplates, branchTemplates, showGroupedSections } = useMemo(() => {
    const globals = filteredTemplates.filter((t) => !t.gudang_id);
    const branches = filteredTemplates.filter((t) => Boolean(t.gudang_id));
    return {
      globalTemplates: globals,
      branchTemplates: branches,
      showGroupedSections:
        scopeFilter === 'all' && globals.length > 0 && branches.length > 0,
    };
  }, [filteredTemplates, scopeFilter]);

  const handleOpenCreate = () => {
    const defaultType: ReceiptType =
      typeFilter === 'SALE' || typeFilter === 'RETURN' || typeFilter === 'SHIFT_REPORT'
        ? typeFilter
        : 'SALE';
    setEditingTemplate({
      name: '',
      type: defaultType,
      gudang_id: scopeFilter !== 'all' && scopeFilter !== 'global' ? scopeFilter : null,
      schema_version: 2,
      is_active: false,
      template: createStarterTemplate(defaultType),
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (row: ReceiptTemplateRow) => {
    if (row.schema_version !== 2) {
      toast.info('Arsip legacy v1 bersifat read-only.');
      return;
    }
    setEditingTemplate({
      id: row.id,
      name: row.name,
      type: row.type,
      gudang_id: row.gudang_id,
      schema_version: row.schema_version,
      is_active: row.is_active,
      template: row.template,
    });
    setModalOpen(true);
  };

  const handleActivate = async (row: ReceiptTemplateRow) => {
    const scopeText = row.gudang_id
      ? gudangNameMap.get(row.gudang_id) ?? 'cabang terkait'
      : 'Global (semua cabang tanpa override)';
    const ok = await confirm({
      title: `Aktifkan "${row.name}"?`,
      message: `Template aktif lama untuk tipe ${RECEIPT_TYPE_LABELS[row.type]} pada cakupan ${scopeText} akan otomatis dinonaktifkan secara atomik.`,
      confirmLabel: 'Aktifkan',
      cancelLabel: 'Batal',
    });
    if (!ok) return;

    try {
      const res = await fetchApi(`/api/receipt-templates/${row.id}/activate`, {
        method: 'POST',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || 'Gagal mengaktifkan template struk.');
        return;
      }
      toast.success(`"${row.name}" kini aktif.`);
      loadTemplates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghubungi server.');
    }
  };

  const handleDelete = async (row: ReceiptTemplateRow) => {
    const ok = await confirm({
      title: `Hapus "${row.name}"?`,
      message: 'Template yang dihapus tidak dapat dipulihkan.',
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      danger: true,
    });
    if (!ok) return;

    try {
      const res = await fetchApi(`/api/receipt-templates/${row.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || 'Gagal menghapus template struk.');
        return;
      }
      toast.success('Template struk dihapus.');
      loadTemplates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghubungi server.');
    }
  };

  const handleConfirmDuplicate = () => {
    if (!dupTarget) return;
    const parsed = parseReceiptTemplateDoc(dupTarget.template);
    const branchLabel = dupGudangId
      ? gudangNameMap.get(dupGudangId) ?? 'Cabang'
      : 'Global';
    setEditingTemplate({
      name: `${dupTarget.name} - ${branchLabel}`,
      type: dupTarget.type,
      gudang_id: dupGudangId || null,
      schema_version: 2,
      is_active: false,
      template: parsed.data ?? createStarterTemplate(dupTarget.type),
    });
    setDupTarget(null);
    setDupGudangId('');
    setModalOpen(true);
  };

  const renderTemplateCard = (row: ReceiptTemplateRow) => {
    const isLegacy = row.schema_version !== 2;
    const parsed = isLegacy ? { data: null, error: null } : parseReceiptTemplateDoc(row.template);
    const elCount = parsed.data
      ? parsed.data.bands.reduce((acc, b) => acc + b.elements.length, 0)
      : 0;
    const scopeLabel = row.gudang_id
      ? gudangNameMap.get(row.gudang_id) ?? 'Override Cabang'
      : 'Global';

    return (
      <div
        key={row.id}
        className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xs transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900"
      >
        {/* Preview thumbnail with fixed height & soft bottom fade */}
        <div className="relative h-52 overflow-hidden border-b border-neutral-100 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-950">
          {parsed.data ? (
            <ReceiptPreview
              doc={parsed.data}
              paperWidthMm={58}
              storedLogos={storedLogos}
              compactThumbnail
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-4 text-center text-xs text-neutral-500">
              <IconReceipt size={24} className="mb-1 opacity-50" />
              <span>
                {isLegacy
                  ? 'Arsip Template Legacy v1 (Read-Only)'
                  : parsed.error || 'Format JSON tidak valid'}
              </span>
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-neutral-100 via-neutral-100/80 to-transparent dark:from-neutral-950 dark:via-neutral-950/80"
          />
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
            {isLegacy && <Badge variant="default">Legacy v1</Badge>}
            <Badge variant={row.is_active ? 'success' : 'default'}>
              {row.is_active ? 'Aktif' : 'Nonaktif'}
            </Badge>
          </div>
        </div>

        {/* Details */}
        <div className="flex flex-1 flex-col gap-2.5 p-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="default">{RECEIPT_TYPE_LABELS[row.type]}</Badge>
              <Badge variant={row.gudang_id ? 'warning' : 'info'}>{scopeLabel}</Badge>
            </div>
            <h3 className="mt-2 truncate text-sm font-bold text-neutral-900 dark:text-white">
              {row.name}
            </h3>
            <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
              {isLegacy
                ? 'Diarsipkan'
                : parsed.data
                  ? `${parsed.data.bands.length} band · ${elCount} elemen`
                  : 'JSON perlu diperbaiki'}
              {' · '}
              Diperbarui {formatDateWIB(row.updated_at)}
            </p>
          </div>

          {/* Actions */}
          <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
            {!isLegacy && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleOpenEdit(row)}
                >
                  <IconEdit size={13} /> Edit
                </Button>
                {!row.is_active && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleActivate(row)}
                  >
                    <IconCheck size={13} /> Aktifkan
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDupTarget(row);
                    setDupGudangId(gudangList[0]?.id ?? '');
                  }}
                  title="Salin atau buat override cabang"
                  aria-label={`Salin ${row.name}`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <IconCopy size={13} />
                  <span>Salin</span>
                </button>
                {!row.is_active && (
                  <button
                    type="button"
                    onClick={() => handleDelete(row)}
                    title="Hapus template"
                    aria-label={`Hapus ${row.name}`}
                    className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-neutral-700 dark:hover:bg-rose-950/40"
                  >
                    <IconTrash size={14} />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <AdminOnly fallback={<AdminFallback />}>
      <AmbientLayout>
        <div className="mx-auto w-full max-w-[1600px] space-y-5 px-4 py-6 sm:px-6">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
                Template Struk ESC/POS
              </h1>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Desain tata letak struk thermal (58mm &amp; 80mm) FRX-style v2 untuk Windows, Linux, dan Android POS.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  loadTemplates();
                  loadLogos();
                }}
                disabled={loading}
              >
                <IconRefresh size={15} className={loading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </Button>
              <Button variant="primary" size="sm" onClick={handleOpenCreate}>
                <IconPlus size={15} />
                <span>Tambah Template</span>
              </Button>
            </div>
          </div>

          {/* Filter bar */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <label htmlFor={searchInputId} className="sr-only">
                Cari nama template
              </label>
              <IconSearch
                size={14}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-neutral-400"
              />
              <input
                id={searchInputId}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari template atau cabang…"
                className="h-8 w-full rounded-lg border border-neutral-200 bg-white pr-3 pl-8 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {[
                { id: 'ALL', label: 'Semua Tipe' },
                ...RECEIPT_TYPES.map((t) => ({ id: t, label: RECEIPT_TYPE_LABELS[t] })),
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTypeFilter(opt.id)}
                  className={`h-8 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    typeFilter === opt.id
                      ? 'bg-brand-600 text-white'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="h-8 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-800 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              aria-label="Filter cakupan cabang"
            >
              <option value="all">Semua Cakupan</option>
              <option value="global">Global (Semua Cabang)</option>
              {gudangList.map((g) => (
                <option key={g.id} value={g.id}>
                  Override: {g.nama} ({g.kode_gudang})
                </option>
              ))}
            </select>

            <label className="ml-auto inline-flex h-8 items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="rounded border-neutral-300 text-brand-600 focus:ring-brand-500"
              />
              <span>Tampilkan Arsip Legacy</span>
            </label>
          </div>

          {fetchError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <IconAlertTriangle size={15} />
              <span>{fetchError}</span>
            </div>
          )}

          {loading ? (
            <div
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              aria-busy="true"
              aria-label="Memuat template struk"
            >
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <div className="h-52 animate-pulse bg-neutral-200/70 dark:bg-neutral-800" />
                  <div className="space-y-2.5 p-3.5">
                    <div className="flex gap-1.5">
                      <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-200/80 dark:bg-neutral-800" />
                      <div className="h-5 w-14 animate-pulse rounded-full bg-neutral-200/80 dark:bg-neutral-800" />
                    </div>
                    <div className="h-4 w-3/4 animate-pulse rounded bg-neutral-200/80 dark:bg-neutral-800" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-neutral-200/70 dark:bg-neutral-800" />
                    <div className="flex gap-1.5 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                      <div className="h-8 w-16 animate-pulse rounded-lg bg-neutral-200/80 dark:bg-neutral-800" />
                      <div className="h-8 w-16 animate-pulse rounded-lg bg-neutral-200/80 dark:bg-neutral-800" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filteredTemplates.length === 0 ? (
            <EmptyState
              illustration={<IconReceipt size={40} stroke={1.4} className="text-neutral-400" />}
              title={templates.length === 0 ? 'Belum ada template struk' : 'Template tidak ditemukan'}
              description={
                templates.length === 0
                  ? 'Buat template v2 baru atau ubah filter pencarian untuk melihat template yang tersedia.'
                  : `Tidak ada template yang cocok dengan kata kunci "${debouncedSearch}".`
              }
              action={
                templates.length === 0
                  ? {
                      label: 'Tambah Template',
                      onClick: handleOpenCreate,
                      variant: 'primary',
                    }
                  : {
                      label: 'Reset Pencarian',
                      onClick: () => setSearchQuery(''),
                      variant: 'secondary',
                    }
              }
            />
          ) : showGroupedSections ? (
            <div className="space-y-6">
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-neutral-800 dark:text-neutral-100">
                    Template Global{' '}
                    <span className="font-normal text-neutral-500">({globalTemplates.length})</span>
                  </h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {globalTemplates.map(renderTemplateCard)}
                </div>
              </section>
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-neutral-800 dark:text-neutral-100">
                    Override per Cabang{' '}
                    <span className="font-normal text-neutral-500">({branchTemplates.length})</span>
                  </h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {branchTemplates.map(renderTemplateCard)}
                </div>
              </section>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredTemplates.map(renderTemplateCard)}
            </div>
          )}
        </div>

        {/* Editor Modal */}
        <ReceiptTemplateModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          template={editingTemplate}
          gudangList={gudangList}
          storedLogos={storedLogos}
          allLogoReferences={allLogoReferences}
          onLogosChanged={() => {
            loadLogos();
            loadTemplates();
          }}
          onSaved={loadTemplates}
        />

        {/* Duplicate to Branch Modal */}
        <Modal
          isOpen={Boolean(dupTarget)}
          onClose={() => setDupTarget(null)}
          size="sm"
          title="Duplikasi Template"
        >
          <div className="space-y-4 p-4">
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              Salin <strong>{dupTarget?.name}</strong> sebagai draft baru untuk cakupan Global
              atau override cabang tertentu.
            </p>
            <div>
              <label
                htmlFor={dupSelectId}
                className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Cakupan Tujuan
              </label>
              <select
                id={dupSelectId}
                value={dupGudangId}
                onChange={(e) => setDupGudangId(e.target.value)}
                className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
              >
                <option value="">Global (Semua Cabang)</option>
                {gudangList.map((g) => (
                  <option key={g.id} value={g.id}>
                    Override: {g.nama} ({g.kode_gudang})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDupTarget(null)}>
                Batal
              </Button>
              <Button variant="primary" size="sm" onClick={handleConfirmDuplicate}>
                Buat Salinan &amp; Edit
              </Button>
            </div>
          </div>
        </Modal>
      </AmbientLayout>
    </AdminOnly>
  );
}
