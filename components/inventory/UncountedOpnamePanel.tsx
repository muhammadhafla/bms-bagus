'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { format, subDays, addDays, startOfMonth } from 'date-fns';
import {
  IconAlertTriangle,
  IconBuildingWarehouse,
  IconCheck,
  IconClipboardPlus,
  IconDownload,
  IconFilter,
  IconLoader2,
  IconPackageOff,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import {
  stockOpnameApi,
  BulkAddOpnameMode,
  UncountedOpnameItem,
  UncountedOpnameSummary,
} from '@/lib/api/stockOpname';
import { kategoriApi, Kategori } from '@/lib/api/kategori';
import { gudangApi } from '@/lib/api/warehouse';
import { Gudang } from '@/types/warehouse';
import { useAuthStore, useIsAdmin } from '@/lib/auth';
import { exportToCSV, formatCurrency, formatDateWIB } from '@/lib/utils';
import {
  Badge,
  Button,
  Modal,
  ModernPagination,
  SelectInput,
  TextareaInput,
  TextInput,
} from '@/components/ui';

const ITEMS_PER_PAGE = 50;
const MAX_BULK_ADD = 500;

const REASON_OPTIONS = [
  { value: 'hilang', label: 'Barang Hilang' },
  { value: 'salah_hitung', label: 'Kesalahan Hitung' },
  { value: 'salah_input', label: 'Kesalahan Input' },
  { value: 'rusak', label: 'Barang Rusak' },
  { value: 'kadaluarsa', label: 'Kadaluarsa' },
  { value: 'lainnya', label: 'Lainnya' },
];

export interface UncountedOpnamePanelProps {
  mode: 'audit' | 'session';
  gudangId?: string;
  gudangList?: Gudang[];
  opnameId?: string;
  opnameDate?: string;
  isDraft?: boolean;
  onItemsAdded?: () => void | Promise<void>;
  onSummaryChange?: (summary: UncountedOpnameSummary) => void;
}

function parseIsoDateSafe(dateStr?: string | null): Date {
  if (!dateStr) return new Date();
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function UncountedOpnamePanel({
  mode,
  gudangId: propGudangId,
  gudangList: propGudangList,
  opnameId,
  opnameDate,
  isDraft = false,
  onItemsAdded,
  onSummaryChange,
}: UncountedOpnamePanelProps) {
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const profile = useAuthStore((s) => s.profile);

  const [internalGudangs, setInternalGudangs] = useState<Gudang[]>([]);
  const gudangs = propGudangList && propGudangList.length > 0 ? propGudangList : internalGudangs;

  const [userSelectedGudangId, setUserSelectedGudangId] = useState<string>(propGudangId || '');
  const profileDefaultGudangId = profile?.default_gudang_id;
  const selectedGudangId = useMemo(() => {
    if (mode === 'session') return propGudangId || '';
    if (!isAdmin && profileDefaultGudangId) return profileDefaultGudangId;
    if (userSelectedGudangId) return userSelectedGudangId;
    if (propGudangId) return propGudangId;
    const def =
      (profileDefaultGudangId
        ? gudangs.find((g) => g.id === profileDefaultGudangId)
        : undefined) ||
      gudangs.find((g) => g.is_default) ||
      gudangs[0];
    return def?.id || '';
  }, [mode, propGudangId, isAdmin, profileDefaultGudangId, userSelectedGudangId, gudangs]);
  const [kategoriList, setKategoriList] = useState<Kategori[]>([]);
  const [selectedKategoriId, setSelectedKategoriId] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Date filters
  const baseDate = useMemo(() => parseIsoDateSafe(opnameDate), [opnameDate]);
  const [dateFrom, setDateFrom] = useState<string>(() =>
    mode === 'audit'
      ? format(subDays(new Date(), 30), 'yyyy-MM-dd')
      : format(subDays(baseDate, 7), 'yyyy-MM-dd'),
  );
  const [dateTo, setDateTo] = useState<string>(() =>
    mode === 'audit'
      ? format(new Date(), 'yyyy-MM-dd')
      : format(addDays(baseDate, 7), 'yyyy-MM-dd'),
  );

  // Checkboxes / Toggles
  const [excludeOtherSessions, setExcludeOtherSessions] = useState<boolean>(false);
  const [includeNegative, setIncludeNegative] = useState<boolean>(false);
  const [includeDiscontinued, setIncludeDiscontinued] = useState<boolean>(false);
  const [excludeCreatedAfterDateTo, setExcludeCreatedAfterDateTo] = useState<boolean>(false);

  // Data & Pagination
  const [items, setItems] = useState<UncountedOpnameItem[]>([]);
  const [summary, setSummary] = useState<UncountedOpnameSummary | null>(null);
  const [filteredTotal, setFilteredTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [resolvedKey, setResolvedKey] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);

  // Multi-select (persists across pages by inventory_id)
  const [selectedItemsMap, setSelectedItemsMap] = useState<Map<string, UncountedOpnameItem>>(
    () => new Map(),
  );
  const [selectingAllFiltered, setSelectingAllFiltered] = useState<boolean>(false);

  // Action Modal State
  const [showActionModal, setShowActionModal] = useState<boolean>(false);
  const [bulkMode, setBulkMode] = useState<BulkAddOpnameMode>('zero_physical');
  const [bulkReason, setBulkReason] = useState<string>('hilang');
  const [sessionNote, setSessionNote] = useState<string>('');
  const [itemNote, setItemNote] = useState<string>('');
  const [submittingBulk, setSubmittingBulk] = useState<boolean>(false);

  const onSummaryChangeRef = useRef(onSummaryChange);
  useEffect(() => {
    onSummaryChangeRef.current = onSummaryChange;
  }, [onSummaryChange]);

  // Load gudangs (if not passed) & categories
  useEffect(() => {
    let active = true;
    kategoriApi.getAll().then((res) => {
      if (active && res.data) {
        setKategoriList(res.data);
      }
    });

    if (!propGudangList || propGudangList.length === 0) {
      gudangApi.getAll({ activeOnly: true }).then((res) => {
        if (active && res.data) {
          setInternalGudangs(res.data);
        }
      });
    }

    return () => {
      active = false;
    };
  }, [propGudangList]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const effectiveUseDateRange = mode === 'audit' || excludeOtherSessions;

  const buildQueryParams = useCallback(
    (overrideLimit?: number, overrideOffset?: number) => ({
      gudangId: selectedGudangId,
      opnameId: mode === 'session' ? opnameId || null : null,
      dateFrom: effectiveUseDateRange ? dateFrom || null : null,
      dateTo: effectiveUseDateRange ? dateTo || null : null,
      excludeOtherSessions: mode === 'session' ? excludeOtherSessions : false,
      includeNegative,
      includeDiscontinued,
      excludeCreatedAfterDateTo: mode === 'audit' ? excludeCreatedAfterDateTo : false,
      kategoriId: selectedKategoriId || null,
      search: debouncedSearch || null,
      limit: overrideLimit ?? ITEMS_PER_PAGE,
      offset: overrideOffset ?? (page - 1) * ITEMS_PER_PAGE,
    }),
    [
      selectedGudangId,
      mode,
      opnameId,
      effectiveUseDateRange,
      dateFrom,
      dateTo,
      excludeOtherSessions,
      includeNegative,
      includeDiscontinued,
      excludeCreatedAfterDateTo,
      selectedKategoriId,
      debouncedSearch,
      page,
    ],
  );

  const queryParams = useMemo(() => buildQueryParams(), [buildQueryParams]);
  const queryKey = useMemo(() => JSON.stringify(queryParams), [queryParams]);
  const currentRequestKey = `${queryKey}#${reloadNonce}`;
  const loading = Boolean(selectedGudangId) && resolvedKey !== currentRequestKey;

  useEffect(() => {
    if (!selectedGudangId) return;
    let active = true;
    const requestKey = `${queryKey}#${reloadNonce}`;

    stockOpnameApi.getUncountedItems(queryParams).then((res) => {
      if (!active) return;
      if (res.error) {
        setError(res.error.message || 'Gagal memuat daftar barang belum diopname');
        setItems([]);
        setFilteredTotal(0);
      } else if (res.data) {
        setError(null);
        setItems(res.data.items || []);
        setFilteredTotal(res.data.filtered_total || 0);
        if (res.data.summary) {
          setSummary(res.data.summary);
          onSummaryChangeRef.current?.(res.data.summary);
        }
      }
      setResolvedKey(requestKey);
    });

    return () => {
      active = false;
    };
  }, [selectedGudangId, queryParams, queryKey, reloadNonce]);

  const reloadUncounted = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  // Clear selection when core scope changes
  const resetScopeAndPage = useCallback(() => {
    setPage(1);
    setSelectedItemsMap(new Map());
  }, []);

  const selectedCount = selectedItemsMap.size;
  const pageAllSelected =
    items.length > 0 && items.every((item) => selectedItemsMap.has(item.inventory_id));

  const toggleSelectItem = (item: UncountedOpnameItem) => {
    setSelectedItemsMap((prev) => {
      const next = new Map(prev);
      if (next.has(item.inventory_id)) {
        next.delete(item.inventory_id);
      } else {
        if (next.size >= MAX_BULK_ADD) {
          toast.warning(`Maksimal ${MAX_BULK_ADD} barang dapat dipilih sekaligus`);
          return prev;
        }
        next.set(item.inventory_id, item);
      }
      return next;
    });
  };

  const toggleSelectCurrentPage = () => {
    setSelectedItemsMap((prev) => {
      const next = new Map(prev);
      if (pageAllSelected) {
        items.forEach((item) => next.delete(item.inventory_id));
        return next;
      }
      for (const item of items) {
        if (!next.has(item.inventory_id)) {
          if (next.size >= MAX_BULK_ADD) {
            toast.warning(`Maksimal ${MAX_BULK_ADD} barang dapat dipilih sekaligus`);
            break;
          }
          next.set(item.inventory_id, item);
        }
      }
      return next;
    });
  };

  const handleSelectAllFiltered = async () => {
    if (!selectedGudangId) return;
    setSelectingAllFiltered(true);
    const res = await stockOpnameApi.getUncountedItems(buildQueryParams(MAX_BULK_ADD, 0));
    setSelectingAllFiltered(false);

    if (res.error || !res.data) {
      toast.error(res.error?.message || 'Gagal memilih seluruh barang sesuai filter');
      return;
    }

    const next = new Map<string, UncountedOpnameItem>();
    for (const item of res.data.items.slice(0, MAX_BULK_ADD)) {
      next.set(item.inventory_id, item);
    }
    setSelectedItemsMap(next);
    if (filteredTotal > MAX_BULK_ADD) {
      toast.info(`Dipilih ${next.size} barang teratas (batas maksimal ${MAX_BULK_ADD} per proses)`);
    } else {
      toast.success(`${next.size} barang dipilih`);
    }
  };

  const handleExportCsv = async () => {
    if (!selectedGudangId) return;
    setExportingCsv(true);
    const res = await stockOpnameApi.getUncountedItems(buildQueryParams(5000, 0));
    setExportingCsv(false);

    if (res.error || !res.data) {
      toast.error(res.error?.message || 'Gagal mengekspor CSV');
      return;
    }

    const rowsData = res.data.items || [];
    if (rowsData.length === 0) {
      toast.info('Tidak ada barang untuk diekspor');
      return;
    }

    const headers = [
      'Barcode',
      'Nama Barang',
      'Kategori',
      'Rak Lokasi',
      'Stok Sistem',
      'Satuan',
      'Harga Beli Terakhir',
      'Estimasi Nilai',
      'Status Discontinued',
      'Update Stok Terakhir',
    ];

    const csvRows = rowsData.map((row) => [
      row.kode_barcode || '-',
      row.nama_barang,
      row.kategori_nama || '-',
      row.rak_lokasi || '-',
      row.stok_sistem,
      row.unit || 'pcs',
      row.harga_beli_terakhir || 0,
      row.estimasi_nilai || 0,
      row.is_discontinued ? 'Discontinued' : 'Aktif',
      row.stock_updated_at ? formatDateWIB(row.stock_updated_at) : '-',
    ]);

    const gudangSlug =
      gudangs.find((g) => g.id === selectedGudangId)?.kode_gudang || 'gudang';
    const filename = `belum-diopname-${gudangSlug}-${format(new Date(), 'yyyyMMdd-HHmm')}.csv`;
    exportToCSV(csvRows, headers, filename);
    toast.success(`${rowsData.length} barang berhasil diekspor ke CSV`);
  };

  const openActionModal = () => {
    if (selectedCount === 0) {
      toast.info('Pilih minimal 1 barang terlebih dahulu');
      return;
    }
    setBulkMode('zero_physical');
    const hasNeg = Array.from(selectedItemsMap.values()).some((i) => i.stok_sistem < 0);
    setBulkReason(hasNeg ? 'salah_hitung' : 'hilang');
    if (mode === 'audit') {
      setSessionNote(
        `Audit susulan barang belum diopname (${dateFrom || '-'} s/d ${dateTo || '-'})`,
      );
    }
    setItemNote('');
    setShowActionModal(true);
  };

  const selectedHasNegativeStock = useMemo(
    () => Array.from(selectedItemsMap.values()).some((i) => i.stok_sistem < 0),
    [selectedItemsMap],
  );

  const handleConfirmBulkAction = async () => {
    const inventoryIds = Array.from(selectedItemsMap.keys());
    if (inventoryIds.length === 0) return;

    setSubmittingBulk(true);

    if (mode === 'session') {
      if (!opnameId) {
        setSubmittingBulk(false);
        return;
      }
      const res = await stockOpnameApi.bulkAddItems({
        opnameId,
        inventoryIds,
        mode: bulkMode,
        reason: bulkMode === 'zero_physical' ? bulkReason : 'salah_hitung',
        note: itemNote || null,
      });

      setSubmittingBulk(false);
      if (res.error || !res.data) {
        toast.error(res.error?.message || 'Gagal menambahkan barang ke opname');
        return;
      }

      toast.success(
        `${res.data.inserted_count} barang ditambahkan${res.data.skipped_count > 0 ? ` (${res.data.skipped_count} sudah ada)` : ''}`,
      );
      setShowActionModal(false);
      setSelectedItemsMap(new Map());
      await onItemsAdded?.();
      reloadUncounted();
      return;
    }

    // mode === 'audit': create follow-up draft opname and navigate
    const res = await stockOpnameApi.createFollowUpOpname({
      gudangId: selectedGudangId,
      opnameDate: format(new Date(), 'yyyy-MM-dd'),
      note: sessionNote || 'Audit susulan barang belum diopname',
      inventoryIds,
      mode: bulkMode,
      reason: bulkMode === 'zero_physical' ? bulkReason : 'salah_hitung',
      itemNote: itemNote || null,
    });

    setSubmittingBulk(false);
    if (res.error || !res.data) {
      toast.error(res.error?.message || 'Gagal membuat draft opname susulan');
      return;
    }

    toast.success(
      `Draft opname susulan dibuat dengan ${res.data.inserted_count} barang`,
    );
    setShowActionModal(false);
    setSelectedItemsMap(new Map());
    router.push(`/inventory/stock-opname/${res.data.opname.id}`);
  };

  const applyDatePreset = (preset: '7d' | '30d' | 'month') => {
    const today = new Date();
    const toStr = format(today, 'yyyy-MM-dd');
    let fromStr = toStr;
    if (preset === '7d') {
      fromStr = format(subDays(today, 7), 'yyyy-MM-dd');
    } else if (preset === '30d') {
      fromStr = format(subDays(today, 30), 'yyyy-MM-dd');
    } else {
      fromStr = format(startOfMonth(today), 'yyyy-MM-dd');
    }
    setDateFrom(fromStr);
    setDateTo(toStr);
    resetScopeAndPage();
  };

  const gudangOptions = useMemo(
    () =>
      gudangs.map((g) => ({
        value: g.id,
        label: `${g.nama} (${g.kode_gudang})${g.is_default ? ' ★' : ''}`,
      })),
    [gudangs],
  );

  const kategoriOptions = useMemo(
    () => [
      { value: '', label: 'Semua Kategori' },
      ...kategoriList.map((k) => ({ value: k.id, label: k.nama })),
    ],
    [kategoriList],
  );

  const coveragePct = useMemo(() => {
    if (!summary || summary.total_eligible === 0) return 100;
    return Math.round((summary.counted_count / summary.total_eligible) * 100);
  }, [summary]);

  const totalPages = Math.max(1, Math.ceil(filteredTotal / ITEMS_PER_PAGE));
  const canMutate = mode === 'audit' || isDraft;

  const isUpdatedAfterPeriod = (stockUpdatedAt: string | null) => {
    if (!effectiveUseDateRange || !dateTo || !stockUpdatedAt) return false;
    return stockUpdatedAt.slice(0, 10) > dateTo;
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Coverage Summary Banner */}
      <div className="rounded-2xl border border-neutral-200/70 bg-white/80 p-4 shadow-sm backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/70">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex-1">
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-neutral-600 dark:text-neutral-300">
              <span>
                Cakupan Opname:{' '}
                <span className="text-neutral-900 dark:text-white">
                  {summary ? `${summary.counted_count} / ${summary.total_eligible}` : '-'}
                </span>{' '}
                SKU eligible ({summary ? `${coveragePct}%` : '-'})
              </span>
              {summary && summary.uncounted_count > 0 && (
                <span className="text-warning-600 dark:text-warning-400">
                  {summary.uncounted_count} belum diopname
                </span>
              )}
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
              <div
                className="bg-brand-500 h-full rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, coveragePct))}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-neutral-100 pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6 dark:border-neutral-800">
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Belum Diopname
              </div>
              <div className="text-sm font-bold text-neutral-900 lg:text-base dark:text-white">
                {summary ? summary.uncounted_count.toLocaleString('id-ID') : '-'} SKU
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Total Qty Sistem
              </div>
              <div className="text-sm font-bold text-neutral-900 lg:text-base dark:text-white">
                {summary ? summary.total_uncounted_qty.toLocaleString('id-ID') : '-'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Estimasi Nilai
              </div>
              <div className="text-sm font-bold text-danger-600 lg:text-base dark:text-danger-400">
                {summary ? formatCurrency(summary.total_estimated_value) : '-'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-neutral-200/70 bg-white/80 p-4 shadow-sm backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/70">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-800 dark:text-neutral-200">
            <IconFilter className="text-brand-500 h-4 w-4" />
            <span>Filter Audit</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleExportCsv}
              disabled={exportingCsv || loading || filteredTotal === 0}
              leftIcon={
                exportingCsv ? (
                  <IconLoader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <IconDownload className="h-4 w-4" />
                )
              }
            >
              Export CSV
            </Button>

            {canMutate && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={openActionModal}
                disabled={selectedCount === 0}
                leftIcon={<IconClipboardPlus className="h-4 w-4" />}
              >
                {mode === 'audit'
                  ? `Buat Draft Opname Susulan (${selectedCount})`
                  : `Masukkan ke Opname Ini (${selectedCount})`}
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {mode === 'audit' && (
            <div>
              <SelectInput
                label="Lokasi Gudang"
                value={selectedGudangId}
                onChange={(val) => {
                  setUserSelectedGudangId(val);
                  resetScopeAndPage();
                }}
                options={gudangOptions}
                disabled={!isAdmin && Boolean(profile?.default_gudang_id)}
                helperText={
                  !isAdmin && profile?.default_gudang_id
                    ? 'Terkunci ke cabang tugas Anda'
                    : undefined
                }
              />
            </div>
          )}

          <div>
            <TextInput
              label="Cari Barang / Barcode"
              placeholder="Nama barang atau barcode..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              icon={<IconSearch className="h-4 w-4" />}
            />
          </div>

          <div>
            <SelectInput
              label="Kategori"
              value={selectedKategoriId}
              onChange={(val) => {
                setSelectedKategoriId(val);
                resetScopeAndPage();
              }}
              options={kategoriOptions}
            />
          </div>

          {mode === 'audit' && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Periode Opname
              </span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  aria-label="Tanggal mulai opname"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    resetScopeAndPage();
                  }}
                  className="rounded-xl border border-neutral-200 bg-white px-2.5 py-2 text-xs text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                />
                <input
                  type="date"
                  aria-label="Tanggal akhir opname"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    resetScopeAndPage();
                  }}
                  className="rounded-xl border border-neutral-200 bg-white px-2.5 py-2 text-xs text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                />
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => applyDatePreset('7d')}
                  className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                >
                  7 Hari
                </button>
                <button
                  type="button"
                  onClick={() => applyDatePreset('30d')}
                  className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                >
                  30 Hari
                </button>
                <button
                  type="button"
                  onClick={() => applyDatePreset('month')}
                  className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                >
                  Bulan Ini
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Optional Toggles */}
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-neutral-100 pt-3 text-xs dark:border-neutral-800">
          {mode === 'session' && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={excludeOtherSessions}
                onChange={(e) => {
                  setExcludeOtherSessions(e.target.checked);
                  resetScopeAndPage();
                }}
                className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
              />
              <span>Kecualikan yang sudah diopname di sesi lain pada periode sama</span>
            </label>
          )}

          {mode === 'session' && excludeOtherSessions && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Dari tanggal sesi lain"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  resetScopeAndPage();
                }}
                className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-900"
              />
              <span className="text-neutral-400">s/d</span>
              <input
                type="date"
                aria-label="Sampai tanggal sesi lain"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  resetScopeAndPage();
                }}
                className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-900"
              />
            </div>
          )}

          {mode === 'audit' && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={excludeCreatedAfterDateTo}
                onChange={(e) => {
                  setExcludeCreatedAfterDateTo(e.target.checked);
                  resetScopeAndPage();
                }}
                className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
              />
              <span>Sembunyikan barang baru (dibuat setelah tanggal akhir periode)</span>
            </label>
          )}

          <label className="inline-flex cursor-pointer items-center gap-2 text-neutral-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={includeNegative}
              onChange={(e) => {
                setIncludeNegative(e.target.checked);
                resetScopeAndPage();
              }}
              className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
            />
            <span>Sertakan stok negatif (&lt; 0)</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-neutral-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={includeDiscontinued}
              onChange={(e) => {
                setIncludeDiscontinued(e.target.checked);
                resetScopeAndPage();
              }}
              className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
            />
            <span>Sertakan barang discontinued</span>
          </label>
        </div>
      </div>

      {/* Multi-page Select All Banner */}
      {canMutate &&
        pageAllSelected &&
        filteredTotal > items.length &&
        selectedCount < Math.min(filteredTotal, MAX_BULK_ADD) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/80 px-4 py-2.5 text-xs text-brand-800 dark:border-brand-800/60 dark:bg-brand-950/40 dark:text-brand-200">
            <span>
              Semua <strong>{items.length}</strong> barang di halaman ini dipilih.
            </span>
            <button
              type="button"
              onClick={handleSelectAllFiltered}
              disabled={selectingAllFiltered}
              className="font-semibold underline hover:no-underline disabled:opacity-50"
            >
              {selectingAllFiltered
                ? 'Memilih...'
                : `Pilih semua ${Math.min(filteredTotal, MAX_BULK_ADD)} barang sesuai filter${
                    filteredTotal > MAX_BULK_ADD ? ` (maks ${MAX_BULK_ADD})` : ''
                  }`}
            </button>
          </div>
        )}

      {/* Selected Counter Strip */}
      {canMutate && selectedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900/80">
          <span className="font-medium text-neutral-700 dark:text-neutral-200">
            <strong>{selectedCount}</strong> barang dipilih
          </span>
          <button
            type="button"
            onClick={() => setSelectedItemsMap(new Map())}
            className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
          >
            <IconX className="h-3.5 w-3.5" />
            <span>Kosongkan Pilihan</span>
          </button>
        </div>
      )}

      {/* Content Table / Cards */}
      <div className="overflow-hidden rounded-2xl border border-neutral-200/70 bg-white/80 shadow-sm backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/70">
        {!selectedGudangId ? (
          <div className="p-8 text-center text-sm text-neutral-500">
            <IconBuildingWarehouse className="mx-auto mb-2 h-8 w-8 text-neutral-400" />
            Pilih lokasi gudang untuk menampilkan daftar barang yang belum diopname.
          </div>
        ) : loading ? (
          <div className="flex h-48 items-center justify-center">
            <IconLoader2 className="text-brand-500 h-7 w-7 animate-spin" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-danger-600 dark:text-danger-400">
            <p>{error}</p>
            <button
              type="button"
              onClick={reloadUncounted}
              className="mt-2 font-medium underline"
            >
              Coba Lagi
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center p-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
              <IconCheck className="h-6 w-6" />
            </div>
            <p className="text-base font-semibold text-neutral-800 dark:text-neutral-100">
              Semua barang eligible sudah diopname
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Tidak ditemukan barang yang belum tercatat pada filter dan periode ini.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200/80 bg-neutral-50/80 text-xs font-semibold text-neutral-500 uppercase dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
                  <tr>
                    {canMutate && (
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua di halaman ini"
                          checked={pageAllSelected}
                          onChange={toggleSelectCurrentPage}
                          className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3">Barang</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3">Rak</th>
                    <th className="px-4 py-3 text-right">Stok Sistem</th>
                    <th className="px-4 py-3 text-right">Estimasi Nilai</th>
                    <th className="px-4 py-3">Update Stok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {items.map((item) => {
                    const isChecked = selectedItemsMap.has(item.inventory_id);
                    const updatedAfter = isUpdatedAfterPeriod(item.stock_updated_at);
                    return (
                      <tr
                        key={item.inventory_id}
                        className={`transition-colors hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40 ${
                          isChecked ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''
                        }`}
                      >
                        {canMutate && (
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${item.nama_barang}`}
                              checked={isChecked}
                              onChange={() => toggleSelectItem(item)}
                              className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-neutral-900 dark:text-white">
                              {item.nama_barang}
                            </span>
                            {item.is_discontinued && (
                              <Badge variant="default" size="sm">
                                Discontinued
                              </Badge>
                            )}
                            {updatedAfter && (
                              <Badge variant="warning" size="sm">
                                Aktivitas setelah periode
                              </Badge>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                            {item.kode_barcode}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">
                          {item.kategori_nama || '-'}
                        </td>
                        <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">
                          {item.rak_lokasi || '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold">
                          <span
                            className={
                              item.stok_sistem < 0
                                ? 'text-danger-600 dark:text-danger-400'
                                : 'text-neutral-900 dark:text-white'
                            }
                          >
                            {item.stok_sistem.toLocaleString('id-ID')} {item.unit || 'pcs'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-neutral-800 dark:text-neutral-200">
                          {formatCurrency(item.estimasi_nilai)}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                          {item.stock_updated_at ? formatDateWIB(item.stock_updated_at) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
              {canMutate && (
                <div className="flex items-center justify-between bg-neutral-50/70 px-4 py-2.5 text-xs dark:bg-neutral-950/40">
                  <label className="inline-flex items-center gap-2 font-medium text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={pageAllSelected}
                      onChange={toggleSelectCurrentPage}
                      className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
                    />
                    <span>Pilih semua di halaman ini</span>
                  </label>
                  <span className="text-neutral-500">{filteredTotal} item</span>
                </div>
              )}

              {items.map((item) => {
                const isChecked = selectedItemsMap.has(item.inventory_id);
                const updatedAfter = isUpdatedAfterPeriod(item.stock_updated_at);
                return (
                  <div
                    key={item.inventory_id}
                    className={`flex items-start gap-3 p-3.5 ${
                      isChecked ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''
                    }`}
                  >
                    {canMutate && (
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${item.nama_barang}`}
                        checked={isChecked}
                        onChange={() => toggleSelectItem(item)}
                        className="text-brand-600 focus:ring-brand-500 mt-1 h-4 w-4 shrink-0 rounded border-neutral-300"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-neutral-900 dark:text-white">
                          {item.nama_barang}
                        </span>
                        {item.is_discontinued && (
                          <Badge variant="default" size="sm">
                            Discontinued
                          </Badge>
                        )}
                        {updatedAfter && (
                          <Badge variant="warning" size="sm">
                            Aktivitas setelah periode
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-neutral-500">
                        {item.kode_barcode} • {item.kategori_nama || 'Tanpa Kategori'}
                        {item.rak_lokasi ? ` • Rak ${item.rak_lokasi}` : ''}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                          Stok:{' '}
                          <span
                            className={item.stok_sistem < 0 ? 'text-danger-600' : ''}
                          >
                            {item.stok_sistem} {item.unit || 'pcs'}
                          </span>
                        </span>
                        <span className="font-semibold text-danger-600 dark:text-danger-400">
                          {formatCurrency(item.estimasi_nilai)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="border-t border-neutral-100 p-3 dark:border-neutral-800">
                <ModernPagination
                  page={page}
                  totalPages={totalPages}
                  total={filteredTotal}
                  limit={ITEMS_PER_PAGE}
                  onPageChange={setPage}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* Bulk Action Confirmation Modal */}
      <Modal
        isOpen={showActionModal}
        onClose={() => !submittingBulk && setShowActionModal(false)}
        title={
          mode === 'audit'
            ? `Buat Draft Opname Susulan (${selectedCount} Barang)`
            : `Masukkan ke Opname Ini (${selectedCount} Barang)`
        }
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowActionModal(false)}
              disabled={submittingBulk}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handleConfirmBulkAction}
              loading={submittingBulk}
            >
              {mode === 'audit' ? 'Buat Draft Susulan' : 'Masukkan Barang'}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Mode Pengisian Stok Fisik
            </span>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-3 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800/50">
              <input
                type="radio"
                name="bulkMode"
                value="zero_physical"
                checked={bulkMode === 'zero_physical'}
                onChange={() => setBulkMode('zero_physical')}
                className="mt-0.5"
              />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900 dark:text-white">
                  <IconPackageOff className="text-danger-500 h-4 w-4" />
                  <span>Set Fisik = 0 (Barang Tidak Ditemukan)</span>
                </div>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  Selisih dihitung otomatis menjadi minus sebesar stok sistem.
                </p>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 p-3 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800/50">
              <input
                type="radio"
                name="bulkMode"
                value="match_system"
                checked={bulkMode === 'match_system'}
                onChange={() => setBulkMode('match_system')}
                className="mt-0.5"
              />
              <div>
                <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Set Fisik = Stok Sistem (Untuk Cek Fisik Manual)
                </div>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  Barang masuk dengan jumlah fisik sementara sama dengan stok sistem agar dicek
                  ulang di rak sebelum submit.
                </p>
              </div>
            </label>
          </div>

          {bulkMode === 'zero_physical' && (
            <SelectInput
              label="Alasan Selisih"
              value={bulkReason}
              onChange={setBulkReason}
              options={REASON_OPTIONS}
            />
          )}

          {bulkMode === 'zero_physical' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Saat disetujui, stok gudang akan ditimpa menjadi <strong>0</strong>. Pastikan fisik
                barang benar-benar tidak ada dan segera selesaikan approval sebelum ada transaksi
                pembelian/penjualan baru.
              </span>
            </div>
          )}

          {bulkMode === 'zero_physical' &&
            selectedHasNegativeStock &&
            bulkReason === 'hilang' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-danger-200 bg-danger-50 p-3 text-xs text-danger-800 dark:border-danger-900/60 dark:bg-danger-950/40 dark:text-danger-200">
                <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Pilihan Anda memuat barang berstok negatif (&lt; 0). Men-set fisik = 0 akan
                  menambah stok, sehingga alasan{' '}
                  <strong>Kesalahan Hitung / Kesalahan Input</strong> lebih tepat daripada Barang
                  Hilang.
                </span>
              </div>
            )}

          {mode === 'audit' && (
            <TextInput
              label="Catatan Sesi Opname Susulan"
              value={sessionNote}
              onChange={(e) => setSessionNote(e.target.value)}
              placeholder="Contoh: Audit susulan barang belum diopname"
            />
          )}

          <TextareaInput
            label="Catatan Item (Opsional)"
            value={itemNote}
            onChange={(e) => setItemNote(e.target.value)}
            rows={2}
            placeholder="Catatan tambahan untuk item yang dimasukkan..."
          />
        </div>
      </Modal>
    </div>
  );
}
