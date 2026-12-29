'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Fuse from 'fuse.js';
import {
  IconTags,
  IconEdit,
  IconTrash,
  IconSearch,
  IconPlus,
  IconDeviceFloppy,
  IconDotsVertical,
  IconArrowDown,
  IconStar,
  IconStarFilled,
  IconAlertTriangle,
} from '@tabler/icons-react';
import { AdminOnly } from '@/components/role';
import { useIsAdmin } from '@/lib/auth';
import dynamic from 'next/dynamic';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });
import { toast } from 'sonner';
import {
  AmbientLayout,
  Badge,
  CheckboxInput,
  ConfirmDialog,
  Spinner,
  RowChevronHint,
  INTERACTIVE_LIST_ITEM_CLASSES,
  STATIC_ROW_HOVER_CLASSES,
  INTERACTIVE_TITLE_CLASSES,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { kategoriApi, Kategori } from '@/lib/api';
import TextInput from '@/components/ui/TextInput';
import Button from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateOnboardingStatus, queryKeys } from '@/lib/queryKeys';
import { formatDateWIB } from '@/lib/utils';

function sortKategoris(list: Kategori[]): Kategori[] {
  return [...list].sort((a, b) => {
    if (a.is_default !== b.is_default) {
      return a.is_default ? -1 : 1;
    }
    return a.nama.localeCompare(b.nama, 'id');
  });
}

function isForeignKeyDeleteError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '23503' ||
    Boolean(err.message && /foreign key|violates.*constraint|referenced/i.test(err.message))
  );
}

export default function KategoriPage() {
  const queryClient = useQueryClient();
  const isAdmin = useIsAdmin();
  const [kategoris, setKategoris] = useState<Kategori[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingIsDefault, setEditingIsDefault] = useState(false);
  const [formNama, setFormNama] = useState('');
  const [formIsDefault, setFormIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [openActionId, setOpenActionId] = useState<string | null>(null);

  useEffect(() => {
    const closeMenu = () => setOpenActionId(null);
    document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, []);

  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    id: string | null;
    nama: string | null;
    isDefault: boolean;
  }>({
    isOpen: false,
    id: null,
    nama: null,
    isDefault: false,
  });

  const invalidateKategoriCaches = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.kategori.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
    void invalidateOnboardingStatus(queryClient);
  }, [queryClient]);

  useEffect(() => {
    let active = true;
    kategoriApi.getAll().then((result) => {
      if (!active) return;
      if (result.error) {
        toast.error('Gagal memuat data kategori');
      } else {
        setKategoris(sortKategoris(result.data || []));
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const hasDefaultKategori = useMemo(
    () => kategoris.some((k) => k.is_default === true),
    [kategoris],
  );

  const handleOpenModal = (kategori?: Kategori) => {
    if (kategori) {
      setEditingId(kategori.id);
      setEditingIsDefault(Boolean(kategori.is_default));
      setFormNama(kategori.nama);
      setFormIsDefault(Boolean(kategori.is_default));
    } else {
      setEditingId(null);
      setEditingIsDefault(false);
      setFormNama('');
      setFormIsDefault(false);
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setEditingIsDefault(false);
    setFormNama('');
    setFormIsDefault(false);
  };

  const handleSetDefault = async (kategori: Kategori) => {
    if (kategori.is_default || settingDefaultId) return;
    setSettingDefaultId(kategori.id);
    const result = await kategoriApi.setDefault(kategori.id);
    setSettingDefaultId(null);

    if (result.error || !result.data) {
      toast.error(result.error?.message || 'Gagal mengatur kategori default');
      return;
    }

    setKategoris((prev) =>
      sortKategoris(
        prev.map((k) => ({
          ...k,
          is_default: k.id === result.data!.id,
        })),
      ),
    );
    invalidateKategoriCaches();
    toast.success(`"${result.data.nama}" ditetapkan sebagai kategori default`);
  };

  const handleSave = async () => {
    const trimmed = formNama.trim();
    if (!trimmed) {
      toast.error('Nama kategori tidak boleh kosong');
      return;
    }

    const duplicate = kategoris.find(
      (k) => k.id !== editingId && k.nama.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      toast.error(`Kategori "${duplicate.nama}" sudah ada (nama tidak membedakan huruf besar/kecil).`);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const current = kategoris.find((k) => k.id === editingId);
        let updatedRow = current;

        if (!current || current.nama !== trimmed) {
          const result = await kategoriApi.update(editingId, trimmed);
          if (result.error || !result.data) {
            toast.error('Gagal memperbarui kategori');
            return;
          }
          updatedRow = result.data;
        }

        const shouldPromoteDefault = formIsDefault && !editingIsDefault;
        if (shouldPromoteDefault) {
          const defaultRes = await kategoriApi.setDefault(editingId);
          if (defaultRes.error || !defaultRes.data) {
            if (updatedRow) {
              setKategoris((prev) =>
                sortKategoris(prev.map((k) => (k.id === editingId ? updatedRow! : k))),
              );
            }
            invalidateKategoriCaches();
            toast.warning(
              'Nama kategori diperbarui, tetapi gagal dijadikan default. Silakan klik "Jadikan Default".',
            );
            handleCloseModal();
            return;
          }
          setKategoris((prev) =>
            sortKategoris(
              prev.map((k) =>
                k.id === editingId
                  ? { ...defaultRes.data!, is_default: true }
                  : { ...k, is_default: false },
              ),
            ),
          );
          toast.success(`Kategori "${defaultRes.data.nama}" diperbarui & dijadikan default`);
        } else if (updatedRow) {
          setKategoris((prev) =>
            sortKategoris(prev.map((k) => (k.id === editingId ? updatedRow! : k))),
          );
          toast.success('Kategori berhasil diperbarui');
        }

        invalidateKategoriCaches();
        handleCloseModal();
      } else {
        const result = await kategoriApi.create(trimmed);
        if (result.error || !result.data) {
          toast.error('Gagal menambahkan kategori');
          return;
        }

        const created = result.data as Kategori;
        if (formIsDefault) {
          const defaultRes = await kategoriApi.setDefault(created.id);
          if (defaultRes.error || !defaultRes.data) {
            setKategoris((prev) => sortKategoris([...prev, created]));
            invalidateKategoriCaches();
            toast.warning(
              'Kategori dibuat, tetapi gagal dijadikan default. Silakan klik "Jadikan Default".',
            );
            handleCloseModal();
            return;
          }
          setKategoris((prev) =>
            sortKategoris([
              ...prev.map((k) => ({ ...k, is_default: false })),
              { ...defaultRes.data!, is_default: true },
            ]),
          );
          toast.success(`Kategori "${defaultRes.data.nama}" ditambahkan & dijadikan default`);
        } else {
          setKategoris((prev) => sortKategoris([...prev, created]));
          toast.success('Kategori berhasil ditambahkan');
        }

        invalidateKategoriCaches();
        handleCloseModal();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRequestDelete = (kategori: Kategori) => {
    if (kategori.is_default && kategoris.length > 1) {
      toast.error(
        'Pindahkan status default ke kategori lain terlebih dahulu sebelum menghapus kategori ini.',
      );
      return;
    }
    setDeleteConfirm({
      isOpen: true,
      id: kategori.id,
      nama: kategori.nama,
      isDefault: Boolean(kategori.is_default),
    });
  };

  const handleDelete = async () => {
    if (!deleteConfirm.id) return;

    const result = await kategoriApi.delete(deleteConfirm.id);
    if (result.error) {
      if (isForeignKeyDeleteError(result.error)) {
        toast.error('Kategori tidak dapat dihapus karena masih digunakan oleh barang.');
      } else {
        toast.error('Gagal menghapus kategori');
      }
    } else {
      toast.success('Kategori berhasil dihapus');
      setKategoris((prev) => sortKategoris(prev.filter((k) => k.id !== deleteConfirm.id)));
      invalidateKategoriCaches();
    }
    setDeleteConfirm({ isOpen: false, id: null, nama: null, isDefault: false });
  };

  const filteredKategoris = useMemo(() => {
    if (!searchQuery) return kategoris;
    const fuse = new Fuse(kategoris, { keys: ['nama'], threshold: 0.4 });
    return sortKategoris(fuse.search(searchQuery).map((result) => result.item));
  }, [kategoris, searchQuery]);

  const handleRefresh = async () => {
    const result = await kategoriApi.getAll();
    if (!result.error) {
      setKategoris(sortKategoris(result.data || []));
    }
  };

  return (
    <AmbientLayout>
      <PullToRefresh
        onRefresh={handleRefresh}
        pullingContent={
          <div className="flex items-center justify-center py-4 text-neutral-400">
            <IconArrowDown className="h-5 w-5 animate-bounce" />
          </div>
        }
        refreshingContent={
          <div className="flex items-center justify-center py-4">
            <Spinner size="sm" />
          </div>
        }
      >
        <div className="flex min-h-[calc(100vh-2rem)] flex-col lg:h-[calc(100vh-5.5rem)] lg:min-h-0">
          <div className="animate-fade-in-up mb-4 flex-shrink-0 lg:mb-6">
            <div className="mb-4 flex flex-col gap-4 lg:mb-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <IconTags className="text-brand-500 h-6 w-6 shrink-0 lg:h-8 lg:w-8" stroke={1.5} />
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                    Manajemen Kategori
                  </h1>
                  <p className="mt-0.5 hidden md:block text-xs font-medium text-neutral-500 lg:mt-2 lg:text-base dark:text-neutral-400">
                    Kelola kategori barang dan tetapkan kategori default
                  </p>
                </div>
              </div>

              {/* Search and Action Container */}
              <div className="flex w-full items-center gap-3 lg:w-auto">
                <div className="relative flex-1 lg:w-64">
                  <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3 text-neutral-500">
                    <IconSearch size={18} />
                  </div>
                  <TextInput
                    placeholder="Cari kategori..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10"
                  />
                </div>

                <AdminOnly>
                  <Button
                    variant="primary"
                    onClick={() => handleOpenModal()}
                    leftIcon={<IconPlus size={18} />}
                    className="shrink-0"
                  >
                    <span className="hidden sm:inline">Tambah Kategori</span>
                    <span className="sm:hidden">Tambah</span>
                  </Button>
                </AdminOnly>
              </div>
            </div>

            {!loading && kategoris.length > 0 && !hasDefaultKategori && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <IconAlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">Belum ada kategori default</p>
                  <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-300">
                    Pilih salah satu kategori melalui menu aksi → <strong>Jadikan Default</strong>{' '}
                    (atau edit kategori) agar modal barang baru dan import otomatis mengenali
                    kategori utama.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div
            className="shadow-elevated animate-fade-in-up mb-6 flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60"
            style={{ animationDelay: '100ms' }}
          >
            <div className="custom-scrollbar h-full overflow-y-auto">
              {/* Desktop Header */}
              <div className="sticky top-0 z-10 hidden grid-cols-[1fr_200px_130px] gap-4 border-b border-neutral-200/50 bg-white/50 p-4 backdrop-blur-md md:grid dark:border-neutral-800/50 dark:bg-neutral-950/50">
                <div className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                  Nama Kategori
                </div>
                <div className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                  Dibuat Pada
                </div>
                <div className="text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                  Aksi
                </div>
              </div>

              {/* List */}
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                {loading ? (
                  [...Array(3)].map((_, i) => (
                    <div
                      key={i}
                      className="grid items-center gap-4 p-4 md:grid-cols-[1fr_200px_130px]"
                    >
                      <div className="h-5 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                      <div className="hidden h-5 w-24 animate-pulse rounded bg-neutral-200 md:block dark:bg-neutral-700" />
                      <div className="ml-auto hidden h-8 w-20 animate-pulse rounded bg-neutral-200 md:block dark:bg-neutral-700" />
                    </div>
                  ))
                ) : filteredKategoris.length === 0 ? (
                  <div className="p-12 text-center text-neutral-500">
                    {searchQuery ? 'Kategori tidak ditemukan' : 'Tidak ada kategori'}
                  </div>
                ) : (
                  filteredKategoris.map((kategori) => (
                    <div
                      key={kategori.id}
                      role={isAdmin ? 'button' : undefined}
                      tabIndex={isAdmin ? 0 : undefined}
                      onClick={
                        isAdmin
                          ? (e) => {
                              if (shouldIgnoreRowActivation(e)) return;
                              handleOpenModal(kategori);
                            }
                          : undefined
                      }
                      onKeyDown={isAdmin ? getInteractiveRowKeyDown(() => handleOpenModal(kategori)) : undefined}
                      className={`flex items-start gap-3 p-4 md:grid md:grid-cols-[1fr_200px_130px] md:items-center md:gap-4 ${
                        isAdmin ? INTERACTIVE_LIST_ITEM_CLASSES : STATIC_ROW_HOVER_CLASSES
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`truncate font-medium text-neutral-900 dark:text-neutral-100 ${isAdmin ? INTERACTIVE_TITLE_CLASSES : ''}`}
                          >
                            {kategori.nama}
                          </span>
                          {kategori.is_default && (
                            <Badge variant="info" size="sm">
                              <IconStarFilled size={11} className="mr-1" />
                              Default
                            </Badge>
                          )}
                        </div>
                        {/* Mobile Date */}
                        <div className="mt-1 text-xs text-neutral-500 md:hidden">
                          Dibuat pada: {formatDateWIB(kategori.created_at)}
                        </div>
                      </div>

                      {/* Desktop Date */}
                      <div className="hidden text-sm whitespace-nowrap text-neutral-500 md:block">
                        {formatDateWIB(kategori.created_at)}
                      </div>

                      {/* Actions */}
                      <div className="flex shrink-0 items-center gap-1.5 md:justify-end">
                        <AdminOnly>
                          <div className="relative">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (e.nativeEvent) {
                                  e.nativeEvent.stopImmediatePropagation();
                                }
                                setOpenActionId(openActionId === kategori.id ? null : kategori.id);
                              }}
                              className="btn-press -m-1 rounded-xl p-2 text-neutral-600 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-neutral-400 dark:hover:bg-neutral-800/50"
                              title="Opsi"
                              aria-label={`Opsi untuk ${kategori.nama}`}
                            >
                              <IconDotsVertical className="h-5 w-5" />
                            </button>

                            {openActionId === kategori.id && (
                              <div className="animate-fade-in-up absolute top-full right-0 z-50 mt-2 min-w-[175px] rounded-xl border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
                                {!kategori.is_default && (
                                  <button
                                    type="button"
                                    disabled={settingDefaultId !== null}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenActionId(null);
                                      void handleSetDefault(kategori);
                                    }}
                                    className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-brand-700 transition-colors hover:bg-brand-50 disabled:opacity-50 dark:text-brand-300 dark:hover:bg-brand-950/40"
                                  >
                                    <IconStar className="h-4 w-4" /> Jadikan Default
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenModal(kategori);
                                    setOpenActionId(null);
                                  }}
                                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                                >
                                  <IconEdit className="h-4 w-4" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenActionId(null);
                                    handleRequestDelete(kategori);
                                  }}
                                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30"
                                >
                                  <IconTrash className="h-4 w-4" /> Hapus
                                </button>
                              </div>
                            )}
                          </div>
                          <RowChevronHint label="Ubah" />
                        </AdminOnly>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        <Modal
          isOpen={isModalOpen}
          onClose={handleCloseModal}
          title={editingId ? 'Edit Kategori' : 'Tambah Kategori'}
          size="sm"
          isBottomSheetOnMobile
        >
          <div className="space-y-4">
            <TextInput
              label="Nama Kategori"
              value={formNama}
              onChange={(e) => setFormNama(e.target.value)}
              placeholder="Masukkan nama kategori"
              required
              autoFocus
            />

            {editingIsDefault ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
                <p className="flex items-center gap-1.5 font-semibold">
                  <IconStarFilled size={13} /> Kategori Default Aktif
                </p>
                <p className="mt-1 text-sky-700 dark:text-sky-300">
                  Untuk memindahkan status default, pilih menu <strong>Jadikan Default</strong>{' '}
                  pada kategori lain.
                </p>
              </div>
            ) : (
              <CheckboxInput
                id="kategori-is-default"
                label="Jadikan Kategori Default (dipakai otomatis di Barang Baru & Import)"
                checked={formIsDefault}
                onChange={setFormIsDefault}
              />
            )}

            <div className="border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <Button
                variant="primary"
                onClick={() => void handleSave()}
                className="w-full"
                loading={saving}
                disabled={saving}
                leftIcon={<IconDeviceFloppy size={18} />}
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </div>
          </div>
        </Modal>

        <ConfirmDialog
          isOpen={deleteConfirm.isOpen}
          title="Hapus Kategori"
          message={
            deleteConfirm.isDefault
              ? `Kategori "${deleteConfirm.nama}" sedang berstatus Default. Menghapusnya akan membuat sistem tidak memiliki kategori default hingga Anda menetapkannya kembali. Lanjutkan?`
              : `Apakah Anda yakin ingin menghapus kategori "${deleteConfirm.nama}"? Tindakan ini tidak dapat dibatalkan.`
          }
          confirmLabel="Hapus"
          cancelLabel="Batal"
          onConfirm={handleDelete}
          onCancel={() =>
            setDeleteConfirm({ isOpen: false, id: null, nama: null, isDefault: false })
          }
          danger
        />
      </PullToRefresh>
    </AmbientLayout>
  );
}
