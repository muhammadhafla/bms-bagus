'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  IconPlus,
  IconTrash,
  IconCopy,
  IconTags,
  IconArrowDown,
  IconAlertTriangle,
  IconShieldLock,
  IconRefresh,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import {
  AmbientLayout,
  Badge,
  Button,
  EmptyState,
  PageLoadingSpinner,
  useConfirm,
  RowChevronHint,
  INTERACTIVE_ROW_CLASSES,
  INTERACTIVE_TITLE_CLASSES,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { AdminOnly } from '@/components/role';
import { useAuthStore } from '@/lib/auth';
import { fetchApi } from '@/lib/fetchApi';
import { formatDateWIB } from '@/lib/utils';
import {
  DEFAULT_TEMPLATE_CONTENT,
  SAMPLE_DATA_PRESETS,
  parseTemplateContent,
  type LabelTemplateContent,
} from '@/lib/label-template/schema';
import { simulateLabelLayout } from '@/lib/label-template/tspl-sim';
import { listLabelLogos } from '@/lib/label-template/logos';
import { LabelLayoutPreview } from '@/components/label-templates/LabelLayoutPreview';
import {
  LabelTemplateModal,
  type EditableLabelTemplate,
} from '@/components/label-templates/LabelTemplateModal';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });

interface LabelTemplateRow {
  id: string;
  name: string;
  language: string;
  content_json: unknown;
  active: boolean;
  created_at: string;
}

const THUMB_SAMPLES = [SAMPLE_DATA_PRESETS[0].item];

interface TemplateMeta {
  parsed: LabelTemplateContent | null;
  parseError: string | null;
  dimensionLabel: string;
  warningCount: number;
}

function computeTemplateMeta(raw: unknown): TemplateMeta {
  const { data, error } = parseTemplateContent(raw);
  if (!data) {
    return {
      parsed: null,
      parseError: error,
      dimensionLabel: 'JSON tidak valid',
      warningCount: 1,
    };
  }
  const sim = simulateLabelLayout(data, THUMB_SAMPLES, { simulateColumns: 1 });
  const blockingCount = sim.warnings.filter(
    (w) => w.kind === 'out_of_bounds' || w.kind === 'overlap' || w.kind === 'cut_line_cross',
  ).length;
  const cols = data.columns ?? 1;
  return {
    parsed: data,
    parseError: null,
    dimensionLabel: `${data.width_mm} × ${data.height_mm} mm · ${cols} kol · ${data.items.length} item`,
    warningCount: blockingCount,
  };
}

function AdminFallback() {
  const initialized = useAuthStore((s) => s.initialized);
  if (!initialized) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <PageLoadingSpinner message="Memeriksa hak akses..." />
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
          Halaman pengelolaan Template Label hanya dapat diakses oleh akun Admin.
        </p>
      </div>
    </div>
  );
}

export default function LabelTemplatesPage() {
  const confirm = useConfirm();
  const [templates, setTemplates] = useState<LabelTemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [logoUrls, setLogoUrls] = useState<Record<string, string>>({});

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EditableLabelTemplate | null>(null);

  const loadTemplates = useCallback(async (showErrorToast = true) => {
    setFetchError(null);
    try {
      const res = await fetchApi('/api/templates');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat daftar template');
      }
      setTemplates(Array.isArray(data.templates) ? data.templates : []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat daftar template';
      setFetchError(msg);
      if (showErrorToast) toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLogos = useCallback(async () => {
    const list = await listLabelLogos();
    const map: Record<string, string> = {};
    for (const item of list) map[item.name] = item.publicUrl;
    setLogoUrls(map);
  }, []);

  useEffect(() => {
    void loadTemplates(true);
    void loadLogos();
  }, [loadTemplates, loadLogos]);

  const templateMetas = useMemo(() => {
    const map = new Map<string, TemplateMeta>();
    for (const t of templates) {
      map.set(t.id, computeTemplateMeta(t.content_json));
    }
    return map;
  }, [templates]);

  const openCreateModal = () => {
    setEditingTemplate({
      name: '',
      language: 'TSPL',
      content_json: DEFAULT_TEMPLATE_CONTENT,
      active: true,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (template: LabelTemplateRow) => {
    setEditingTemplate({
      id: template.id,
      name: template.name,
      language: template.language,
      content_json: template.content_json,
      active: template.active,
    });
    setIsModalOpen(true);
  };

  const handleDuplicate = async (template: LabelTemplateRow) => {
    const meta = templateMetas.get(template.id);
    if (!meta?.parsed) {
      toast.error('Template tidak bisa diduplikat karena JSON tidak valid.');
      return;
    }

    setDuplicatingId(template.id);
    try {
      const res = await fetchApi('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${template.name} (Salinan)`.slice(0, 150),
          language: template.language,
          content_json: meta.parsed,
          active: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menduplikat template');
      }
      toast.success('Salinan template dibuat (status Nonaktif).');
      await loadTemplates(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menduplikat template');
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleDelete = (id: string, name?: string) => {
    void confirm({
      title: 'Hapus Template Label?',
      message: name ? (
        <>
          Template <strong>{name}</strong> akan dihapus permanen jika belum dipakai riwayat cetak.
        </>
      ) : (
        'Template label ini akan dihapus permanen jika belum dipakai riwayat cetak.'
      ),
      confirmLabel: 'Ya, Hapus',
      danger: true,
      onConfirm: async () => {
        setDeletingId(id);
        try {
          const res = await fetchApi(`/api/templates/${id}`, { method: 'DELETE' });
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            toast.success('Template berhasil dihapus');
            await loadTemplates(false);
          } else {
            toast.error(data.error || 'Gagal menghapus template');
          }
        } catch {
          toast.error('Terjadi kesalahan sistem');
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const handleRefresh = async () => {
    await Promise.all([loadTemplates(true), loadLogos()]);
  };

  return (
    <AmbientLayout>
      <AdminOnly fallback={<AdminFallback />}>
        <PullToRefresh
          onRefresh={handleRefresh}
          pullingContent={
            <div className="flex items-center justify-center py-4 text-neutral-400">
              <IconArrowDown className="h-5 w-5 animate-bounce" />
            </div>
          }
          refreshingContent={
            <div className="flex items-center justify-center py-4">
              <div className="border-brand-500 h-5 w-5 animate-spin rounded-full border-2 border-t-transparent" />
            </div>
          }
        >
          <div className="mb-4 lg:mb-6">
            <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="animate-fade-in-up flex items-center gap-4">
                <IconTags
                  className="text-brand-500 h-6 w-6 shrink-0 lg:h-8 lg:w-8"
                  stroke={1.5}
                />
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                    Template Label
                  </h1>
                  <p className="mt-0.5 hidden text-xs font-medium text-neutral-500 md:block lg:mt-2 lg:text-base dark:text-neutral-400">
                    Desain visual ukuran &amp; tata letak stiker harga dengan simulator TSPL 203 DPI.
                  </p>
                </div>
              </div>

              <div className="animate-fade-in-up flex w-full items-center gap-3 lg:w-auto">
                <Button
                  variant="primary"
                  onClick={openCreateModal}
                  className="flex w-full items-center justify-center gap-2 rounded-xl py-2.5 shadow-sm transition-shadow hover:shadow-md lg:w-auto lg:py-2"
                >
                  <IconPlus size={20} stroke={2} />
                  <span className="font-medium">Tambah Template</span>
                </Button>
              </div>
            </div>
          </div>

          <div className="animate-fade-in-up flex-1" style={{ animationDelay: '100ms' }}>
            <div className="shadow-elevated flex min-h-[380px] flex-col overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-neutral-800/60 dark:bg-neutral-900/60">
              {fetchError && !loading && (
                <div
                  role="alert"
                  className="border-accent-rose-200 bg-accent-rose-50/90 text-accent-rose-800 dark:border-accent-rose-800/60 dark:bg-accent-rose-950/40 dark:text-accent-rose-200 m-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm"
                >
                  <span>{fetchError}</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setLoading(true);
                      void loadTemplates(true);
                    }}
                  >
                    <IconRefresh size={15} />
                    Coba Lagi
                  </Button>
                </div>
              )}

              <div className="flex-1 overflow-x-auto">
                {/* Desktop Table */}
                <table className="hidden w-full min-w-[780px] border-separate border-spacing-0 text-left md:table">
                  <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                    <tr className="text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      <th className="w-[140px] border-b border-neutral-200/60 px-4 py-3 dark:border-neutral-800">
                        Preview
                      </th>
                      <th className="border-b border-neutral-200/60 px-4 py-3 dark:border-neutral-800">
                        Nama Template
                      </th>
                      <th className="border-b border-neutral-200/60 px-4 py-3 dark:border-neutral-800">
                        Dimensi
                      </th>
                      <th className="border-b border-neutral-200/60 px-4 py-3 dark:border-neutral-800">
                        Bahasa
                      </th>
                      <th className="border-b border-neutral-200/60 px-4 py-3 dark:border-neutral-800">
                        Status
                      </th>
                      <th className="border-b border-neutral-200/60 px-4 py-3 dark:border-neutral-800">
                        Dibuat
                      </th>
                      <th className="w-40 border-b border-neutral-200/60 px-4 py-3 text-right dark:border-neutral-800">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      [...Array(3)].map((_, i) => (
                        <tr key={i}>
                          <td className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800/50">
                            <div className="h-12 w-28 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
                          </td>
                          <td className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800/50">
                            <div className="h-4 w-40 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                          </td>
                          <td className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800/50">
                            <div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                          </td>
                          <td className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800/50">
                            <div className="h-4 w-16 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                          </td>
                          <td className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800/50">
                            <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-800" />
                          </td>
                          <td className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800/50">
                            <div className="h-4 w-24 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                          </td>
                          <td className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800/50">
                            <div className="ml-auto h-8 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                          </td>
                        </tr>
                      ))
                    ) : templates.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-4">
                          <EmptyState
                            title="Belum ada template label"
                            description="Tambahkan template pertama Anda untuk mulai mencetak label harga & QR."
                            action={{
                              label: 'Tambah Template',
                              onClick: openCreateModal,
                            }}
                            size="centered"
                          />
                        </td>
                      </tr>
                    ) : (
                      templates.map((t) => {
                        const meta = templateMetas.get(t.id);
                        return (
                          <tr
                            key={t.id}
                            tabIndex={0}
                            onClick={(e) => {
                              if (shouldIgnoreRowActivation(e)) return;
                              openEditModal(t);
                            }}
                            onKeyDown={getInteractiveRowKeyDown(() => openEditModal(t))}
                            className={`text-sm ${INTERACTIVE_ROW_CLASSES}`}
                          >
                            <td className="border-b border-neutral-100 px-4 py-2.5 dark:border-neutral-800/50">
                              <LabelLayoutPreview
                                content={meta?.parsed ?? null}
                                samples={THUMB_SAMPLES}
                                mode="thumbnail"
                                logoUrls={logoUrls}
                              />
                            </td>
                            <td
                              className={`border-b border-neutral-100 px-4 py-2.5 font-semibold text-neutral-900 dark:border-neutral-800/50 dark:text-neutral-100 ${INTERACTIVE_TITLE_CLASSES}`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span>{t.name}</span>
                                {meta && meta.warningCount > 0 && (
                                  <Badge
                                    variant={meta.parseError ? 'danger' : 'warning'}
                                    size="sm"
                                    icon={<IconAlertTriangle size={12} />}
                                  >
                                    {meta.parseError ? 'JSON rusak' : `${meta.warningCount} warn`}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="border-b border-neutral-100 px-4 py-2.5 font-mono text-xs text-neutral-600 tabular-nums dark:border-neutral-800/50 dark:text-neutral-400">
                              {meta?.dimensionLabel}
                            </td>
                            <td className="border-b border-neutral-100 px-4 py-2.5 font-medium text-neutral-600 dark:border-neutral-800/50 dark:text-neutral-400">
                              {t.language}
                            </td>
                            <td className="border-b border-neutral-100 px-4 py-2.5 dark:border-neutral-800/50">
                              <Badge variant={t.active ? 'success' : 'default'} size="sm">
                                {t.active ? 'Aktif' : 'Nonaktif'}
                              </Badge>
                            </td>
                            <td className="border-b border-neutral-100 px-4 py-2.5 text-xs text-neutral-600 tabular-nums dark:border-neutral-800/50 dark:text-neutral-400">
                              {formatDateWIB(t.created_at)}
                            </td>
                            <td className="border-b border-neutral-100 px-4 py-2.5 text-right dark:border-neutral-800/50">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDuplicate(t);
                                  }}
                                  disabled={duplicatingId === t.id}
                                  className="rounded-lg p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                                  title="Duplikat"
                                  aria-label={`Duplikat template ${t.name}`}
                                >
                                  <IconCopy size={17} stroke={1.75} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDelete(t.id, t.name);
                                  }}
                                  disabled={deletingId === t.id}
                                  className="text-accent-rose-600 hover:bg-accent-rose-50 dark:text-accent-rose-400 dark:hover:bg-accent-rose-900/30 rounded-lg p-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
                                  title="Hapus"
                                  aria-label={`Hapus template ${t.name}`}
                                >
                                  <IconTrash size={17} stroke={1.75} />
                                </button>
                                <RowChevronHint label="Ubah" />
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>

                {/* Mobile Cards (semantic, zero nested interactive buttons) */}
                <div className="flex flex-col gap-3 p-4 md:hidden">
                  {loading ? (
                    [...Array(3)].map((_, i) => (
                      <div
                        key={i}
                        className="space-y-3 rounded-2xl border border-neutral-100 p-3 dark:border-neutral-800/50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="h-12 w-28 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
                          <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-800" />
                        </div>
                        <div className="h-4 w-40 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                      </div>
                    ))
                  ) : templates.length === 0 ? (
                    <EmptyState
                      title="Belum ada template label"
                      description="Tambahkan template pertama Anda untuk mulai mencetak label."
                      action={{ label: 'Tambah Template', onClick: openCreateModal }}
                      size="compact"
                    />
                  ) : (
                    templates.map((t) => {
                      const meta = templateMetas.get(t.id);
                      return (
                        <article
                          key={t.id}
                          className="overflow-hidden rounded-2xl border border-neutral-200/70 bg-white/70 dark:border-neutral-800/60 dark:bg-neutral-900/40"
                        >
                          <button
                            type="button"
                            onClick={() => openEditModal(t)}
                            className="group flex w-full flex-col gap-2.5 p-3.5 text-left transition-colors hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 dark:hover:bg-neutral-800/60"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <LabelLayoutPreview
                                content={meta?.parsed ?? null}
                                samples={THUMB_SAMPLES}
                                mode="thumbnail"
                                logoUrls={logoUrls}
                              />
                              <div className="flex flex-col items-end gap-1">
                                <Badge variant={t.active ? 'success' : 'default'} size="sm">
                                  {t.active ? 'Aktif' : 'Nonaktif'}
                                </Badge>
                                {meta && meta.warningCount > 0 && (
                                  <Badge
                                    variant={meta.parseError ? 'danger' : 'warning'}
                                    size="sm"
                                    icon={<IconAlertTriangle size={11} />}
                                  >
                                    {meta.parseError ? 'JSON rusak' : `${meta.warningCount} warn`}
                                  </Badge>
                                )}
                              </div>
                            </div>

                            <div>
                              <h3
                                className={`text-sm font-bold text-neutral-900 dark:text-neutral-100 ${INTERACTIVE_TITLE_CLASSES}`}
                              >
                                {t.name}
                              </h3>
                              <p className="mt-0.5 font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                {meta?.dimensionLabel} · {t.language}
                              </p>
                              <p className="mt-0.5 text-[11px] text-neutral-400 tabular-nums">
                                {formatDateWIB(t.created_at)}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center justify-between gap-2 border-t border-neutral-100 px-3.5 py-2.5 dark:border-neutral-800/60">
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={duplicatingId === t.id}
                                disabled={duplicatingId === t.id}
                                onClick={() => void handleDuplicate(t)}
                              >
                                <IconCopy size={15} />
                                Duplikat
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={deletingId === t.id}
                                disabled={deletingId === t.id}
                                onClick={() => handleDelete(t.id, t.name)}
                                className="text-accent-rose-600 bg-accent-rose-50 hover:bg-accent-rose-100 dark:bg-accent-rose-900/20 dark:text-accent-rose-400 border-transparent"
                              >
                                <IconTrash size={15} />
                                Hapus
                              </Button>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditModal(t)}
                              aria-label={`Ubah template ${t.name}`}
                              className="rounded-lg p-1 text-neutral-400 hover:text-brand-600"
                            >
                              <RowChevronHint showLabel={false} size={20} />
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>

          <LabelTemplateModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            template={editingTemplate}
            onSaved={() => {
              void loadTemplates(false);
              void loadLogos();
            }}
          />
        </PullToRefresh>
      </AdminOnly>
    </AmbientLayout>
  );
}
