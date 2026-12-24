'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { StockOpnameWithProfile, stockOpnameApi } from '@/lib/api';
import { UncountedOpnamePanel } from '@/components/inventory/UncountedOpnamePanel';
import { gudangApi } from '@/lib/api/warehouse';
import { Gudang } from '@/types/warehouse';
import {
  IconPlus,
  IconTrash,
  IconClipboardCheck,
  IconSearch,
  IconArrowDown,
  IconBuildingWarehouse,
  IconCalendar,
  IconNote,
  IconFilter,
} from '@tabler/icons-react';
import dynamic from 'next/dynamic';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });
import {
  Breadcrumb,
  Button,
  Badge,
  AmbientLayout,
  ModernPagination,
  Modal,
  SelectInput,
  TextInput,
  Tabs,
  ConfirmDialog,
  RowChevronHint,
  INTERACTIVE_LINK_ROW_CLASSES,
  INTERACTIVE_CARD_CLASSES,
  INTERACTIVE_TITLE_CLASSES,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { toast } from 'sonner';
import { API_ERROR_MESSAGES, UI_MESSAGES, STOCK_OPNAME_MESSAGES } from '@/lib/constants';
import { formatDateWIB } from '@/lib/utils';
import { useAuthStore } from '@/lib/auth';
import { format } from 'date-fns';

const statusBadgeVariant: Record<string, 'warning' | 'info' | 'success' | 'danger' | 'default'> = {
  draft: 'warning',
  pending: 'info',
  approved: 'success',
  rejected: 'danger',
  completed: 'success',
};

const statusLabels: Record<string, string> = {
  draft: 'Draft',
  pending: 'Menunggu Approval',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  completed: 'Selesai',
};

export default function StockOpnameListPage() {
  const router = useRouter();
  const profile = useAuthStore((state) => state.profile);
  const [opnames, setOpnames] = useState<StockOpnameWithProfile[]>([]);
  const [gudangList, setGudangList] = useState<Gudang[]>([]);
  const [selectedGudangFilter, setSelectedGudangFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [activeTab, setActiveTab] = useState<'list' | 'audit'>('list');
  const ITEMS_PER_PAGE = 20;

  // Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formGudangId, setFormGudangId] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [formNote, setFormNote] = useState<string>('');

  // Fetch Gudang List
  useEffect(() => {
    async function loadGudang() {
      const res = await gudangApi.getAll({ activeOnly: true });
      if (res.data) {
        setGudangList(res.data);
      }
    }
    loadGudang();
  }, []);

  const fetchOpnames = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await stockOpnameApi.getPaginated({
      page,
      limit: ITEMS_PER_PAGE,
      gudangId: selectedGudangFilter || undefined,
    });
    if (!result.error && result.data) {
      setOpnames(result.data);
      setTotal(result.total);
      setTotalPages(Math.ceil(result.total / ITEMS_PER_PAGE) || 1);
    } else if (result.error) {
      setError(result.error.message || API_ERROR_MESSAGES.FETCH_FAILED);
    }
    setLoading(false);
  }, [page, selectedGudangFilter]);

  useEffect(() => {
    let active = true;
    stockOpnameApi
      .getPaginated({
        page,
        limit: ITEMS_PER_PAGE,
        gudangId: selectedGudangFilter || undefined,
      })
      .then((result) => {
        if (!active) return;
        if (!result.error && result.data) {
          setOpnames(result.data);
          setTotal(result.total);
          setTotalPages(Math.ceil(result.total / ITEMS_PER_PAGE) || 1);
          setError(null);
        } else if (result.error) {
          setError(result.error.message || API_ERROR_MESSAGES.FETCH_FAILED);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, selectedGudangFilter]);

  const handleOpenCreateModal = () => {
    const userDef = profile?.default_gudang_id
      ? gudangList.find((g) => g.id === profile.default_gudang_id)
      : null;
    const defaultG = userDef || gudangList.find((g) => g.is_default) || gudangList[0];
    setFormGudangId(defaultG?.id || '');
    setFormDate(format(new Date(), 'yyyy-MM-dd'));
    setFormNote('');
    setShowCreateModal(true);
  };

  const handleCreate = async () => {
    if (!formGudangId) {
      toast.error('Silakan pilih lokasi gudang / toko');
      return;
    }

    setCreating(true);
    const result = await stockOpnameApi.create({
      gudang_id: formGudangId,
      opname_date: formDate,
      note: formNote || undefined,
    });

    if (!result.error && result.data && 'id' in result.data) {
      setShowCreateModal(false);
      router.push(`/inventory/stock-opname/${result.data.id}`);
    } else if (result.error) {
      toast.error(result.error.message || API_ERROR_MESSAGES.SAVE_FAILED);
    }
    setCreating(false);
  };

  const handleDelete = async (id: string) => {
    setDeleteId(id);
  };

  const confirmDelete = async () => {
    if (deleteId) {
      const result = await stockOpnameApi.delete(deleteId);
      if (result.error) {
        toast.error(result.error.message || 'Gagal menghapus stock opname');
      } else {
        toast.success('Stock opname berhasil dihapus');
        fetchOpnames();
      }
      setDeleteId(null);
    }
  };

  const handleRefresh = async () => {
    setPage(1);
    const result = await stockOpnameApi.getPaginated({
      page: 1,
      limit: ITEMS_PER_PAGE,
      gudangId: selectedGudangFilter || undefined,
    });
    if (!result.error && result.data) {
      setOpnames(result.data);
      setTotal(result.total);
      setTotalPages(Math.ceil(result.total / ITEMS_PER_PAGE) || 1);
    }
  };

  const gudangFilterOptions = useMemo(() => {
    return [
      { value: '', label: 'Semua Lokasi Gudang' },
      ...gudangList.map((g) => ({
        value: g.id,
        label: `${g.nama} (${g.kode_gudang})${g.is_default ? ' ★' : ''}`,
      })),
    ];
  }, [gudangList]);

  const modalGudangOptions = useMemo(() => {
    return gudangList.map((g) => ({
      value: g.id,
      label: `${g.nama} (${g.kode_gudang}) - ${g.tipe}${g.is_default ? ' [Default]' : ''}`,
    }));
  }, [gudangList]);

  const defaultAuditGudangId = useMemo(() => {
    return (
      selectedGudangFilter ||
      profile?.default_gudang_id ||
      gudangList.find((g) => g.is_default)?.id ||
      gudangList[0]?.id ||
      ''
    );
  }, [selectedGudangFilter, profile?.default_gudang_id, gudangList]);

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
            <div className="border-brand-500 h-5 w-5 animate-spin rounded-full border-2 border-t-transparent" />
          </div>
        }
      >
        <div className="flex min-h-[calc(100vh-2rem)] flex-col lg:h-[calc(100vh-5.5rem)] lg:min-h-0">
          {/* Header Area */}
          <div className="animate-fade-in-up mb-2 flex-shrink-0 lg:mb-4">
            <div
              className={`mb-2 flex gap-3 lg:flex-row lg:items-center lg:justify-between ${
                activeTab === 'list'
                  ? 'flex-col lg:gap-4'
                  : 'flex-row items-center justify-between'
              }`}
            >
              <div className="flex items-center gap-3 sm:gap-4">
                <IconClipboardCheck
                  className="text-brand-500 h-6 w-6 shrink-0 lg:h-8 lg:w-8"
                  stroke={1.5}
                />
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                    Stock Opname
                  </h1>
                  <p className="mt-0.5 hidden md:block text-xs font-medium text-neutral-500 lg:mt-2 lg:text-base dark:text-neutral-400">
                    Rekonsiliasi stok fisik per gudang dan saldo sistem
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                {/* Gudang Filter */}
                {activeTab === 'list' && (
                  <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">
                    <SelectInput
                      value={selectedGudangFilter}
                      onChange={(val) => {
                        setSelectedGudangFilter(val);
                        setPage(1);
                      }}
                      options={gudangFilterOptions}
                      placeholder="Semua Lokasi Gudang"
                      className="w-full"
                    />
                  </div>
                )}

                <Button
                  onClick={handleOpenCreateModal}
                  variant="primary"
                  aria-label="Buat Opname Baru"
                  title="Buat Opname Baru"
                  className="shadow-brand h-[46px] w-[46px] shrink-0 rounded-xl !p-0 whitespace-nowrap sm:h-auto sm:w-auto sm:!px-4 sm:!py-2"
                >
                  <IconPlus className="h-5 w-5" />
                  <span className="hidden sm:inline">Buat Opname Baru</span>
                </Button>
              </div>
            </div>

            <div className="mt-3">
              <Tabs
                activeId={activeTab}
                onChange={(id) => setActiveTab(id as 'list' | 'audit')}
                items={[
                  { id: 'list', label: 'Riwayat Opname' },
                  { id: 'audit', label: 'Audit Belum Diopname' },
                ]}
              />
            </div>
          </div>

          {/* Content Area */}
          {activeTab === 'audit' ? (
            <div className="animate-fade-in-up mb-6 flex-1 overflow-y-auto pr-0.5">
              <UncountedOpnamePanel
                mode="audit"
                gudangId={defaultAuditGudangId}
                gudangList={gudangList}
              />
            </div>
          ) : (
          <div
            className="shadow-elevated animate-fade-in-up mb-6 flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60"
            style={{ animationDelay: '100ms' }}
          >
            {loading ? (
              <div className="m-auto flex h-32 items-center justify-center">
                <div className="border-brand-500 h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"></div>
              </div>
            ) : error ? (
              <div className="text-danger-600 bg-danger-50/50 dark:bg-danger-900/20 border-danger-200/50 dark:border-danger-800/50 m-auto max-w-md rounded-3xl border p-8 text-center shadow-sm backdrop-blur-md">
                <p>{error}</p>
                <button onClick={fetchOpnames} className="mt-2 text-sm font-medium underline">
                  {UI_MESSAGES.TRY_AGAIN}
                </button>
              </div>
            ) : opnames.length === 0 ? (
              <div className="m-auto flex flex-col items-center p-8 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/50 dark:bg-neutral-950/50">
                  <IconSearch className="h-8 w-8 text-neutral-400" />
                </div>
                <p className="text-lg font-medium text-neutral-600 dark:text-neutral-300">
                  {STOCK_OPNAME_MESSAGES.NO_OPNAME}
                </p>
                <p className="mt-1 text-sm text-neutral-500">{STOCK_OPNAME_MESSAGES.CREATE_HINT}</p>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="custom-scrollbar block h-full space-y-3 overflow-y-auto p-3 lg:hidden">
                  {opnames.map((opname) => (
                    <Link
                      key={opname.id}
                      href={`/inventory/stock-opname/${opname.id}`}
                      className={`block rounded-2xl border border-neutral-200/50 bg-white/50 p-3 shadow-sm dark:border-neutral-800/50 dark:bg-neutral-950/50 dark:hover:bg-neutral-900 ${INTERACTIVE_CARD_CLASSES}`}
                    >
                      <div className="mb-2 flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`text-base font-bold text-neutral-900 dark:text-white ${INTERACTIVE_TITLE_CLASSES}`}>
                              {formatDateWIB(opname.opname_date)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-brand-600 dark:text-brand-400 font-medium mb-1">
                            <IconBuildingWarehouse className="h-3.5 w-3.5" />
                            <span>{opname.gudang?.nama || 'Gudang Pusat'}</span>
                          </div>
                          <p className="text-xs text-neutral-500">
                            Oleh: {opname.profiles?.nama || opname.created_by || '-'}
                          </p>
                        </div>
                        <Badge
                          variant={statusBadgeVariant[opname.status]}
                          size="sm"
                          className="ml-2 shrink-0"
                        >
                          {statusLabels[opname.status]}
                        </Badge>
                      </div>

                      <div className="mt-1 flex items-center justify-between border-t border-neutral-100 pt-3 dark:border-neutral-800/50">
                        <div className="flex gap-4">
                          <div className="flex flex-col">
                            <span className="text-xs text-neutral-400">Total Item</span>
                            <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                              {opname.total_items ?? 0}
                            </span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs text-neutral-400">Selisih</span>
                            <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                              {opname.total_selisih
                                ? opname.total_selisih > 0
                                  ? `+${opname.total_selisih}`
                                  : opname.total_selisih
                                : 0}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {opname.status === 'draft' && (
                            <button
                              type="button"
                              aria-label="Hapus draft opname"
                              title="Hapus Draft"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleDelete(opname.id);
                              }}
                              className="btn-press mr-1 rounded-xl p-2 text-red-500 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-500 dark:text-red-400 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                            >
                              <IconTrash className="h-5 w-5" />
                            </button>
                          )}
                          <RowChevronHint showLabel={false} size={20} />
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>

                {/* Desktop Table List */}
                <div className="custom-scrollbar hidden h-full overflow-x-auto lg:block">
                  <table className="w-full min-w-[800px]">
                    <thead className="sticky top-0 z-10 border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                      <tr>
                        <th className="w-16 px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                          #
                        </th>
                        <th className="px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                          Tanggal
                        </th>
                        <th className="px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                          Lokasi Gudang / Outlet
                        </th>
                        <th className="px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                          Status
                        </th>
                        <th className="px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                          Dibuat Oleh
                        </th>
                        <th className="w-36 min-w-[140px] px-5 py-4 text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                      {opnames.map((opname, index) => (
                        <tr
                          key={opname.id}
                          onClick={(e) => {
                            if (shouldIgnoreRowActivation(e)) return;
                            router.push(`/inventory/stock-opname/${opname.id}`);
                          }}
                          className={INTERACTIVE_LINK_ROW_CLASSES}
                        >
                          <td className="px-5 py-4 text-sm text-neutral-600 dark:text-neutral-400">
                            {index + 1}
                          </td>
                          <td className="px-5 py-4 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                            <Link
                              href={`/inventory/stock-opname/${opname.id}`}
                              className={`rounded focus-visible:outline-none ${INTERACTIVE_TITLE_CLASSES}`}
                            >
                              {formatDateWIB(opname.opname_date)}
                            </Link>
                          </td>
                          <td className="px-5 py-4 text-sm">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200">
                                <IconBuildingWarehouse className="h-3.5 w-3.5 text-brand-500" />
                                {opname.gudang?.nama || 'Gudang Pusat'}
                              </span>
                              {opname.note && (
                                <span className="text-xs text-neutral-400 truncate max-w-[150px]" title={opname.note}>
                                  ({opname.note})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <Badge variant={statusBadgeVariant[opname.status]} size="sm">
                              {statusLabels[opname.status]}
                            </Badge>
                          </td>
                          <td className="px-5 py-4 text-sm text-neutral-600 dark:text-neutral-400">
                            {opname.profiles?.nama || opname.created_by || '-'}
                          </td>
                          <td className="px-5 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {opname.status === 'draft' ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDelete(opname.id);
                                  }}
                                  className="btn-press rounded-xl p-2 text-red-500 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-500 dark:text-red-400 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                                  title="Hapus Draft"
                                  aria-label="Hapus draft opname"
                                >
                                  <IconTrash className="h-5 w-5" />
                                </button>
                              ) : (
                                <div className="w-9 shrink-0" aria-hidden="true" />
                              )}
                              <RowChevronHint label="Detail" />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div className="mt-auto">
                    <ModernPagination
                      page={page}
                      totalPages={totalPages}
                      total={total}
                      limit={ITEMS_PER_PAGE}
                      onPageChange={setPage}
                    />
                  </div>
                )}
              </>
            )}
          </div>
          )}
        </div>

        {/* Modal Buat Opname Baru */}
        <Modal
          isOpen={showCreateModal}
          onClose={() => !creating && setShowCreateModal(false)}
          title="Buat Sesi Stok Opname Baru"
        >
          <div className="space-y-4">
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Pilih lokasi gudang / toko fisik yang akan dilakukan penghitungan stok.
            </p>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                Lokasi Gudang / Outlet <span className="text-danger-500">*</span>
              </label>
              <SelectInput
                value={formGudangId}
                onChange={(val) => setFormGudangId(val)}
                options={modalGudangOptions}
                className="w-full"
                disabled={creating}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                Tanggal Opname
              </label>
              <TextInput
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full"
                disabled={creating}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                Catatan / Keterangan (Opsional)
              </label>
              <TextInput
                placeholder="Contoh: Opname Akhir Bulan, Pengecekan Rak Makanan..."
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                className="w-full"
                disabled={creating}
              />
            </div>

            <div className="mt-6 flex justify-end gap-2.5 border-t border-neutral-100 pt-4 dark:border-neutral-800">
              <Button
                variant="subtle"
                size="sm"
                onClick={() => setShowCreateModal(false)}
                disabled={creating}
                className="whitespace-nowrap"
              >
                Batal
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleCreate}
                disabled={creating || !formGudangId}
                className="shadow-brand whitespace-nowrap"
              >
                {creating ? 'Membuat Sesi...' : 'Mulai Hitung Stok'}
              </Button>
            </div>
          </div>
        </Modal>

        <ConfirmDialog
          isOpen={!!deleteId}
          title="Hapus Stock Opname"
          message={STOCK_OPNAME_MESSAGES.DELETE_CONFIRM}
          confirmLabel="Hapus"
          cancelLabel="Batal"
          danger
          onConfirm={confirmDelete}
          onCancel={() => setDeleteId(null)}
        />
      </PullToRefresh>
    </AmbientLayout>
  );
}
