'use client';

import { useState, useMemo } from 'react';
import { toast } from 'sonner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  IconTruck,
  IconSearch,
  IconPlus,
  IconTrash,
  IconInbox,
  IconX,
  IconDeviceFloppy,
  IconPhone,
  IconLock,
  IconCircleCheck,
  IconEyeOff,
  IconRefresh,
  IconChevronRight,
  IconInfoCircle,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  PageLoadingSpinner,
  Pagination,
  TextInput,
  TextareaInput,
} from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { useAuthStore } from '@/lib/auth';
import { supplierApi, Supplier, SupplierMutationInput } from '@/lib/api/supplier';
import { useSuppliers } from '@/lib/hooks/useSuppliers';
import { queryKeys } from '@/lib/queryKeys';
import { formatDateWIB, parseUTCDate } from '@/lib/utils';

type StatusFilter = 'all' | 'active' | 'inactive';
type SortField = 'nama' | 'kontak' | 'alamat' | 'is_active' | 'created_at';

const LIMIT = 50;

function SupplierAccessDenied() {
  return (
    <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-12 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">
        <IconLock className="h-8 w-8" />
      </div>
      <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">Akses Ditolak</h2>
      <p className="max-w-md text-neutral-500 dark:text-neutral-400">
        Halaman manajemen Data Supplier hanya dapat diakses oleh Administrator, Kepala Cabang, atau
        Kepala Gudang.
      </p>
    </div>
  );
}

export default function SupplierPage() {
  const initialized = useAuthStore((state) => state.initialized);

  if (!initialized) {
    return (
      <AmbientLayout>
        <PageLoadingSpinner message="Memeriksa hak akses..." />
      </AmbientLayout>
    );
  }

  return (
    <AmbientLayout>
      <RoleGuard
        roles={['admin', 'kepala_cabang', 'kepala_gudang']}
        loadingFallback={<PageLoadingSpinner message="Memeriksa hak akses..." />}
        fallback={<SupplierAccessDenied />}
      >
        <SupplierContent />
      </RoleGuard>
    </AmbientLayout>
  );
}

function SupplierContent() {
  const queryClient = useQueryClient();
  const {
    data: suppliers = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useSuppliers();

  // Search, Filter, Sorting, and Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortKey, setSortKey] = useState<SortField>('nama');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  // Form Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formKontak, setFormKontak] = useState('');
  const [formAlamat, setFormAlamat] = useState('');
  const [formError, setFormError] = useState<{ nama?: string }>({});

  // Delete & Deactivate Confirm State
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null);
  const [supplierToDeactivate, setSupplierToDeactivate] = useState<Supplier | null>(null);
  const [deactivateReason, setDeactivateReason] = useState<'manual' | 'fk_fallback'>('manual');
  const [reopenEditOnCancel, setReopenEditOnCancel] = useState(false);

  const { data: canDeleteInfo, isLoading: isCheckingCanDelete } = useQuery({
    queryKey: ['supplier', 'can-delete', selectedSupplier?.id],
    queryFn: async () => {
      const result = await supplierApi.checkCanDelete(selectedSupplier!.id);
      if (result.error) {
        throw new Error(result.error.message || 'Gagal memeriksa riwayat transaksi supplier');
      }
      return result.data;
    },
    enabled: modalOpen && !!selectedSupplier,
    staleTime: 0,
  });

  const counts = useMemo(() => {
    const total = suppliers.length;
    const active = suppliers.filter((s) => s.is_active !== false).length;
    return {
      all: total,
      active,
      inactive: total - active,
    };
  }, [suppliers]);

  const saveMutation = useMutation({
    mutationFn: async (params: { id?: string; payload: SupplierMutationInput }) => {
      const result = params.id
        ? await supplierApi.update(params.id, params.payload)
        : await supplierApi.create(params.payload);

      if (result.error || !result.data) {
        throw new Error(
          result.error?.message ||
            (params.id ? 'Gagal mengubah data supplier' : 'Gagal menambahkan supplier'),
        );
      }
      return result.data;
    },
    onSuccess: (_data, variables) => {
      toast.success(
        variables.id ? 'Supplier berhasil diperbarui' : 'Supplier berhasil ditambahkan',
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.suppliers.all });
      setModalOpen(false);
    },
    onError: (err: Error, variables) => {
      const isDuplicate = err.message.toLowerCase().includes('duplicate');
      const msg = isDuplicate
        ? 'Nama supplier sudah terdaftar'
        : err.message ||
          (variables.id ? 'Gagal mengubah data supplier' : 'Gagal menambahkan supplier');
      if (isDuplicate) {
        setFormError({ nama: 'Nama supplier sudah terdaftar' });
      }
      toast.error(msg);
    },
  });

  const statusMutation = useMutation({
    mutationFn: async (params: { id: string; isActive: boolean }) => {
      const result = await supplierApi.setActive(params.id, params.isActive);
      if (result.error || !result.data) {
        throw new Error(result.error?.message || 'Gagal memperbarui status supplier');
      }
      return result.data;
    },
    onSuccess: (updated) => {
      toast.success(
        updated.is_active ? 'Supplier berhasil diaktifkan kembali' : 'Supplier berhasil dinonaktifkan',
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.suppliers.all });
      setSupplierToDeactivate(null);
      setReopenEditOnCancel(false);
      setModalOpen(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal memperbarui status supplier');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (supplier: Supplier) => {
      const result = await supplierApi.delete(supplier.id);
      if (result.error) {
        throw new Error(result.error.message || 'Gagal menghapus supplier');
      }
      return { supplier, outcome: result.data };
    },
    onSuccess: ({ supplier, outcome }) => {
      if (outcome && !outcome.deleted && outcome.reason === 'foreign_key') {
        setSupplierToDelete(null);
        setDeactivateReason('fk_fallback');
        setSupplierToDeactivate(supplier);
        return;
      }
      toast.success('Supplier berhasil dihapus');
      queryClient.invalidateQueries({ queryKey: queryKeys.suppliers.all });
      setSupplierToDelete(null);
      setReopenEditOnCancel(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menghapus supplier');
      setSupplierToDelete(null);
      setReopenEditOnCancel(false);
    },
  });

  const handleSort = (key: string) => {
    const field = key as SortField;
    if (sortKey === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(field);
      setSortDirection('asc');
    }
    setPage(1);
  };

  const filteredAndSorted = useMemo(() => {
    let result = [...suppliers];

    if (statusFilter === 'active') {
      result = result.filter((s) => s.is_active !== false);
    } else if (statusFilter === 'inactive') {
      result = result.filter((s) => s.is_active === false);
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (s) =>
          s.nama.toLowerCase().includes(q) ||
          (s.kontak && s.kontak.toLowerCase().includes(q)) ||
          (s.alamat && s.alamat.toLowerCase().includes(q)),
      );
    }

    result.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'is_active') {
        cmp = Number(a.is_active !== false) - Number(b.is_active !== false);
      } else if (sortKey === 'created_at') {
        const timeA = a.created_at ? parseUTCDate(a.created_at).getTime() : 0;
        const timeB = b.created_at ? parseUTCDate(b.created_at).getTime() : 0;
        cmp = timeA - timeB;
      } else {
        const valA = (a[sortKey] ?? '').toString().toLowerCase();
        const valB = (b[sortKey] ?? '').toString().toLowerCase();
        cmp = valA.localeCompare(valB, 'id');
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return result;
  }, [suppliers, statusFilter, search, sortKey, sortDirection]);

  const totalPages = Math.ceil(filteredAndSorted.length / LIMIT) || 1;
  const effectivePage = Math.min(page, totalPages);

  const paginatedSuppliers = useMemo(() => {
    const start = (effectivePage - 1) * LIMIT;
    return filteredAndSorted.slice(start, start + LIMIT);
  }, [filteredAndSorted, effectivePage]);

  const handleAddClick = () => {
    setSelectedSupplier(null);
    setFormNama('');
    setFormKontak('');
    setFormAlamat('');
    setFormError({});
    setModalOpen(true);
  };

  const handleEditClick = (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    setFormNama(supplier.nama);
    setFormKontak(supplier.kontak || '');
    setFormAlamat(supplier.alamat || '');
    setFormError({});
    setModalOpen(true);
  };

  const handleModalDeactivateClick = () => {
    if (!selectedSupplier) return;
    if (selectedSupplier.is_active === false) {
      statusMutation.mutate({ id: selectedSupplier.id, isActive: true });
      return;
    }
    setModalOpen(false);
    setReopenEditOnCancel(true);
    setDeactivateReason('manual');
    setSupplierToDeactivate(selectedSupplier);
  };

  const handleModalDeleteClick = () => {
    if (!selectedSupplier) return;
    setModalOpen(false);
    setReopenEditOnCancel(true);
    setSupplierToDelete(selectedSupplier);
  };

  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError({});

    const namaTrimmed = formNama.trim();
    if (!namaTrimmed) {
      setFormError({ nama: 'Nama supplier harus diisi' });
      return;
    }

    const isDuplicateLocal = suppliers.some(
      (s) =>
        s.id !== selectedSupplier?.id &&
        s.nama.trim().toLowerCase() === namaTrimmed.toLowerCase(),
    );
    if (isDuplicateLocal) {
      setFormError({ nama: 'Nama supplier sudah terdaftar' });
      return;
    }

    const payload: SupplierMutationInput = {
      nama: namaTrimmed,
      kontak: formKontak.trim() || null,
      alamat: formAlamat.trim() || null,
      is_active: selectedSupplier ? selectedSupplier.is_active !== false : true,
    };

    saveMutation.mutate({ id: selectedSupplier?.id, payload });
  };

  const columns = [
    {
      key: 'nama',
      header: 'Nama Supplier',
      sortable: true,
      render: (item: Supplier) => (
        <span
          className={`font-semibold transition-colors duration-150 ${
            item.is_active === false
              ? 'text-neutral-500 line-through dark:text-neutral-400'
              : 'text-neutral-900 group-hover:text-brand-600 group-focus-visible:text-brand-600 dark:text-neutral-100 dark:group-hover:text-brand-400 dark:group-focus-visible:text-brand-400'
          }`}
        >
          {item.nama}
        </span>
      ),
    },
    {
      key: 'kontak',
      header: 'Kontak',
      sortable: true,
      render: (item: Supplier) =>
        item.kontak ? (
          <span className="font-mono text-neutral-700 dark:text-neutral-300">{item.kontak}</span>
        ) : (
          <span className="text-neutral-400 dark:text-neutral-600">-</span>
        ),
    },
    {
      key: 'alamat',
      header: 'Alamat',
      sortable: true,
      render: (item: Supplier) =>
        item.alamat ? (
          <span className="block max-w-xs truncate text-neutral-700 dark:text-neutral-300">
            {item.alamat}
          </span>
        ) : (
          <span className="text-neutral-400 dark:text-neutral-600">-</span>
        ),
    },
    {
      key: 'is_active',
      header: 'Status',
      sortable: true,
      render: (item: Supplier) => {
        const active = item.is_active !== false;
        return (
          <Badge variant={active ? 'success' : 'default'} size="sm" dot>
            {active ? 'Aktif' : 'Non-aktif'}
          </Badge>
        );
      },
    },
    {
      key: 'created_at',
      header: 'Tanggal Terdaftar',
      sortable: true,
      render: (item: Supplier) => (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-neutral-500 dark:text-neutral-400">
            {formatDateWIB(item.created_at, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </span>
          <span className="inline-flex items-center gap-1 text-neutral-300 transition-colors duration-200 group-hover:text-brand-600 group-focus-visible:text-brand-600 dark:text-neutral-600 dark:group-hover:text-brand-400 dark:group-focus-visible:text-brand-400">
            <span className="text-xs font-semibold opacity-0 transition-opacity duration-200 select-none group-hover:opacity-100 group-focus-visible:opacity-100">
              Ubah
            </span>
            <IconChevronRight
              size={16}
              className="transition-transform duration-200 group-hover:translate-x-1 group-focus-visible:translate-x-1"
              aria-hidden="true"
            />
          </span>
        </div>
      ),
    },
  ];

  const filterTabs: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: 'all', label: 'Semua', count: counts.all },
    { key: 'active', label: 'Aktif', count: counts.active },
    { key: 'inactive', label: 'Non-aktif', count: counts.inactive },
  ];

  const isModalBusy = saveMutation.isPending || statusMutation.isPending;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Header Section */}
      <div className="animate-fade-in-up flex-shrink-0">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <IconTruck className="text-brand-500 h-6 w-6 shrink-0 lg:h-8 lg:w-8" stroke={1.5} />
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                Supplier
              </h1>
              <p className="mt-0.5 hidden text-xs font-medium text-neutral-500 md:block lg:mt-1 lg:text-base dark:text-neutral-400">
                Klik baris atau kartu supplier untuk mengubah, menonaktifkan, atau menghapus data.
              </p>
            </div>
          </div>

          {/* Search and Action Container */}
          <div className="flex w-full items-center gap-3 lg:w-auto">
            <div className="relative max-w-md flex-1 lg:w-72 lg:max-w-none">
              <div className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-neutral-400">
                <IconSearch size={20} />
              </div>
              <input
                type="text"
                aria-label="Cari supplier"
                placeholder="Cari nama, kontak, alamat..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="focus:border-brand-500 focus:shadow-brand w-full rounded-xl border border-neutral-200/60 bg-white py-3 pr-10 pl-11 text-neutral-900 shadow-sm transition-all focus:outline-none dark:border-neutral-800/60 dark:bg-neutral-900 dark:text-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  <IconX size={16} />
                </button>
              )}
            </div>

            <Button
              onClick={handleAddClick}
              leftIcon={<IconPlus className="h-5 w-5" />}
              variant="primary"
              className="shadow-brand shrink-0 rounded-xl"
            >
              <span className="hidden sm:inline">Tambah Supplier</span>
              <span className="sm:hidden">Tambah</span>
            </Button>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div
          className="mt-4 flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Filter status supplier"
        >
          {filterTabs.map((tab) => {
            const isSelected = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                  isSelected
                    ? 'bg-brand-500 text-white shadow-sm'
                    : 'border border-neutral-200/70 bg-white text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                    isSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Data Table / States */}
      <div className="animate-fade-in-up flex min-h-0 flex-1 flex-col" style={{ animationDelay: '100ms' }}>
        {isLoading ? (
          <div className="shadow-elevated overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
            <div className="animate-pulse">
              <div className="h-12 border-b border-neutral-200/50 bg-neutral-100/50 dark:border-neutral-800/50 dark:bg-neutral-950/50" />
              {[...Array(5)].map((_, i) => (
                <div
                  key={i}
                  className="h-16 border-b border-neutral-100 px-4 dark:border-neutral-800/50"
                >
                  <div className="mt-6 h-4 w-full rounded bg-neutral-200/60 dark:bg-neutral-800/60" />
                </div>
              ))}
            </div>
          </div>
        ) : isError ? (
          <div className="shadow-elevated rounded-3xl border border-red-200/50 bg-red-50/30 py-12 text-center backdrop-blur-md dark:border-red-800/50 dark:bg-red-900/20">
            <p className="font-medium text-red-600 dark:text-red-400">
              {error instanceof Error ? error.message : 'Gagal memuat data supplier'}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => refetch()}
              leftIcon={<IconRefresh className="h-4 w-4" />}
              className="mt-4"
            >
              Coba Lagi
            </Button>
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="shadow-elevated flex flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/40 bg-white/70 py-16 text-neutral-400 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60 dark:text-neutral-500">
            <IconInbox
              size={64}
              className="mb-4 text-neutral-300 opacity-50 dark:text-neutral-700"
            />
            <p className="text-lg font-medium">Tidak ada data supplier</p>
            {(search || statusFilter !== 'all') && (
              <p className="mt-1 text-sm">Coba ubah filter status atau kata kunci pencarian</p>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col justify-between gap-4 pb-4">
            <DataTable
              columns={columns}
              data={paginatedSuppliers}
              keyField="id"
              sortKey={sortKey}
              sortDirection={sortDirection}
              onSort={handleSort}
              onRowClick={handleEditClick}
              className="shadow-elevated rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60"
              mobileRender={(item: Supplier) => {
                const active = item.is_active !== false;
                return (
                  <div className="flex flex-col gap-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div
                          className={`truncate font-semibold transition-colors duration-150 ${
                            active
                              ? 'text-neutral-900 group-hover:text-brand-600 dark:text-neutral-100 dark:group-hover:text-brand-400'
                              : 'text-neutral-500 line-through dark:text-neutral-400'
                          }`}
                        >
                          {item.nama}
                        </div>
                        <div className="mt-0.5 truncate text-sm text-neutral-500">
                          {item.kontak || '-'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge variant={active ? 'success' : 'default'} size="sm" dot>
                          {active ? 'Aktif' : 'Non-aktif'}
                        </Badge>
                        <IconChevronRight
                          size={16}
                          className="text-neutral-400 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-brand-500"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="text-sm text-neutral-700 dark:text-neutral-300">
                      {item.alamat || <span className="text-neutral-400 dark:text-neutral-600">-</span>}
                    </div>

                    <div className="text-xs text-neutral-500">
                      Terdaftar:{' '}
                      {formatDateWIB(item.created_at, {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </div>
                );
              }}
            />

            <Pagination
              currentPage={effectivePage}
              totalPages={totalPages}
              onPageChange={setPage}
              className="py-2"
            />
          </div>
        )}
      </div>

      {/* Form Modal (Create/Edit) */}
      <Modal
        isOpen={modalOpen}
        onClose={() => {
          if (!isModalBusy) setModalOpen(false);
        }}
        title={selectedSupplier ? 'Detail & Ubah Supplier' : 'Tambah Supplier Baru'}
        size="md"
        isBottomSheetOnMobile
      >
        <form onSubmit={handleSaveSupplier} className="space-y-5">
          <TextInput
            label="Nama Supplier"
            value={formNama}
            onChange={(e) => {
              setFormNama(e.target.value);
              if (formError.nama) setFormError({});
            }}
            error={formError.nama}
            maxLength={255}
            required
            disabled={isModalBusy}
            autoFocus
          />
          <TextInput
            label="Kontak (Telepon / Email)"
            value={formKontak}
            onChange={(e) => setFormKontak(e.target.value)}
            maxLength={100}
            disabled={isModalBusy}
            icon={<IconPhone size={18} />}
          />
          <TextareaInput
            label="Alamat"
            value={formAlamat}
            onChange={(e) => setFormAlamat(e.target.value)}
            maxLength={500}
            rows={3}
            disabled={isModalBusy}
          />

          <div className="border-t border-neutral-100 pt-3 dark:border-neutral-800">
            <Button
              type="submit"
              variant="primary"
              loading={saveMutation.isPending}
              disabled={isModalBusy}
              className="w-full rounded-xl"
              leftIcon={<IconDeviceFloppy size={18} />}
            >
              Simpan Supplier
            </Button>
          </div>
        </form>

        {selectedSupplier && (
          <div className="mt-4 space-y-3 border-t border-neutral-200/80 pt-4 dark:border-neutral-800">
            {isCheckingCanDelete ? (
              <div
                className="flex min-h-[60px] items-center gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900/60"
                aria-busy="true"
                aria-label="Memeriksa riwayat transaksi supplier"
              >
                <div className="skeleton-shimmer h-4 w-4 shrink-0 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <div className="skeleton-shimmer h-3 w-3/4 rounded" />
                  <div className="skeleton-shimmer h-3 w-1/2 rounded" />
                </div>
              </div>
            ) : canDeleteInfo && !canDeleteInfo.can_delete ? (
              <div className="flex min-h-[60px] items-start gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50 p-3 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400">
                <IconInfoCircle size={16} className="mt-0.5 shrink-0 text-neutral-400" />
                <span>
                  Supplier ini sudah memiliki riwayat transaksi ({canDeleteInfo.pembelian_count}{' '}
                  pembelian, {canDeleteInfo.return_count} retur), sehingga tidak dapat dihapus
                  permanen. Gunakan <strong>Nonaktifkan</strong> bila tidak lagi dipakai.
                </span>
              </div>
            ) : (
              <div className="flex min-h-[60px] items-start gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50 p-3 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400">
                <IconInfoCircle size={16} className="mt-0.5 shrink-0 text-neutral-400" />
                <span>
                  Supplier ini belum memiliki riwayat transaksi sehingga dapat dihapus permanen
                  bila sudah tidak digunakan.
                </span>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleModalDeactivateClick}
                loading={statusMutation.isPending}
                disabled={isModalBusy}
                className={`flex-1 rounded-xl whitespace-nowrap ${
                  selectedSupplier.is_active !== false
                    ? 'text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30'
                    : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30'
                }`}
                leftIcon={
                  selectedSupplier.is_active !== false ? (
                    <IconEyeOff size={16} />
                  ) : (
                    <IconCircleCheck size={16} />
                  )
                }
              >
                {selectedSupplier.is_active !== false ? 'Nonaktifkan' : 'Aktifkan Kembali'}
              </Button>

              {!isCheckingCanDelete && canDeleteInfo?.can_delete === true && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={handleModalDeleteClick}
                  disabled={isModalBusy}
                  className="flex-1 rounded-xl whitespace-nowrap"
                  leftIcon={<IconTrash size={16} />}
                >
                  Hapus Supplier
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!supplierToDelete}
        title="Hapus Supplier"
        message={`Apakah Anda yakin ingin menghapus supplier "${supplierToDelete?.nama}"? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (supplierToDelete) {
            deleteMutation.mutate(supplierToDelete);
          }
        }}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setSupplierToDelete(null);
            if (reopenEditOnCancel) {
              setReopenEditOnCancel(false);
              setModalOpen(true);
            }
          }
        }}
        danger
      />

      {/* Deactivate Confirmation (Manual or Foreign Key Fallback) */}
      <ConfirmDialog
        isOpen={!!supplierToDeactivate}
        title="Nonaktifkan Supplier"
        message={
          deactivateReason === 'fk_fallback'
            ? `Supplier "${supplierToDeactivate?.nama}" tidak dapat dihapus permanen karena sudah memiliki riwayat transaksi pembelian atau retur. Nonaktifkan supplier ini agar tidak muncul pada transaksi baru?`
            : `Nonaktifkan supplier "${supplierToDeactivate?.nama}"? Supplier non-aktif tidak akan muncul di pilihan transaksi pembelian baru.`
        }
        confirmLabel="Ya, Nonaktifkan"
        cancelLabel="Batal"
        isLoading={statusMutation.isPending}
        onConfirm={() => {
          if (supplierToDeactivate) {
            statusMutation.mutate({ id: supplierToDeactivate.id, isActive: false });
          }
        }}
        onCancel={() => {
          if (!statusMutation.isPending) {
            setSupplierToDeactivate(null);
            if (reopenEditOnCancel) {
              setReopenEditOnCancel(false);
              setModalOpen(true);
            }
          }
        }}
      />
    </div>
  );
}
