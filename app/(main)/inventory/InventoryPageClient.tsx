'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { InventoryItem } from '@/types/inventory';
import { inventoryApi } from '@/lib/api';
import { normalizeBarcode } from '@/lib/utils';
import {
  parseSearchTokens,
  removeExcludeTermFromSearch,
  parseCategorySearchParams,
  normalizeCategoryKeyNames,
  type FilterMode,
} from '@/lib/utils/inventoryFilter';
import {
  Button,
  SelectInput,
  MultiSelectInput,
  FilterModeToggle,
  AmbientLayout,
  FilterButton,
  Spinner,
} from '@/components/ui';
import { Portal } from '@/components/ui/Portal';
import {
  IconPackage,
  IconSearch,
  IconUpload,
  IconX,
  IconArrowDown,
  IconCamera,
  IconBan,
  IconFilter,
} from '@tabler/icons-react';
import { ResponsivePanel } from '@/components/ui/ResponsivePanel';
const InventoryTable = dynamic(
  () => import('@/components/inventory/InventoryTable').then((mod) => mod.InventoryTable),
  { ssr: false },
);

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });

const ImportInventoryCSVWizard = dynamic(
  () => import('@/components/inventory/ImportInventoryCSVWizard'),
  {
    loading: () => <div className="skeleton-shimmer h-64 rounded-2xl" />,
    ssr: false,
  },
);
import { useHotkeys } from 'react-hotkeys-hook';
import { toast } from 'sonner';
import CheckboxInput from '@/components/ui/CheckboxInput';
import { API_ERROR_MESSAGES, UI_MESSAGES, INVENTORY_MESSAGES } from '@/lib/constants';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useKategoris } from '@/lib/hooks/useKategoris';
import { queryKeys } from '@/lib/queryKeys';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useIsMobileScannerDevice } from '@/hooks/useIsMobileScannerDevice';
import { unlockScannerAudio } from '@/lib/utils/scannerBeep';

const MobileQrScannerModal = dynamic(
  () => import('@/components/ui/MobileQrScannerModal'),
  { ssr: false },
);


export default function InventoryPageClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialCategoryParams = parseCategorySearchParams(
    searchParams.getAll('kategori'),
    searchParams.get('kategoriMode') || undefined,
  );

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get('search') || '');
  const [selectedKategoris, setSelectedKategoris] = useState<string[]>(
    initialCategoryParams.categoryNames,
  );
  const [kategoriMode, setKategoriMode] = useState<FilterMode>(
    initialCategoryParams.categoryMode,
  );
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get('lowStockOnly') === 'true');
  const [activeStatus, setActiveStatus] = useState<'all' | 'active' | 'discontinued'>(
    (searchParams.get('activeStatus') as 'all' | 'active' | 'discontinued') || 'all',
  );
  const [complimentaryFilter, setComplimentaryFilter] = useState<'all' | 'with' | 'without'>(
    (searchParams.get('complimentary') as 'all' | 'with' | 'without') || 'all',
  );
  const [sortBy, setSortBy] = useState(searchParams.get('sortBy') || 'nama_barang');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(
    (searchParams.get('sortDir') as 'asc' | 'desc') || 'asc',
  );
  const [page, setPage] = useState(Number(searchParams.get('page')) || 1);
  const urlLimitParam = Number(searchParams.get('limit'));
  const [limit, setLimit] = useState(urlLimitParam > 0 ? Math.min(100, urlLimitParam) : 25);
  const isMobile = useMediaQuery('(max-width: 768px)');
  const isMobileScanner = useIsMobileScannerDevice();
  const ITEMS_PER_PAGE = limit;
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Draft state inside ResponsivePanel so multi-select changes apply on "Terapkan"
  const [tempSelectedKategoris, setTempSelectedKategoris] = useState<string[]>(
    initialCategoryParams.categoryNames,
  );
  const [tempKategoriMode, setTempKategoriMode] = useState<FilterMode>(
    initialCategoryParams.categoryMode,
  );
  const [tempLowStockOnly, setTempLowStockOnly] = useState(lowStockOnly);
  const [tempActiveStatus, setTempActiveStatus] = useState<'all' | 'active' | 'discontinued'>(
    activeStatus,
  );
  const [tempComplimentaryFilter, setTempComplimentaryFilter] = useState<
    'all' | 'with' | 'without'
  >(complimentaryFilter);
  const [tempSortBy, setTempSortBy] = useState(sortBy);
  const [tempSortDir, setTempSortDir] = useState<'asc' | 'desc'>(sortDir);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  // Sync state from URL when external navigation occurs (e.g. sidebar click or back/forward)
  const searchParamsString = searchParams.toString();
  const [prevSearchParamsString, setPrevSearchParamsString] = useState(searchParamsString);
  const [prevUrlSearch, setPrevUrlSearch] = useState(searchParams.get('search') || '');
  if (searchParamsString !== prevSearchParamsString) {
    setPrevSearchParamsString(searchParamsString);
    const urlSearch = searchParams.get('search') || '';
    const urlCatParams = parseCategorySearchParams(
      searchParams.getAll('kategori'),
      searchParams.get('kategoriMode') || undefined,
    );
    const urlLowStock = searchParams.get('lowStockOnly') === 'true';
    const urlStatus =
      (searchParams.get('activeStatus') as 'all' | 'active' | 'discontinued') || 'all';
    const urlComp =
      (searchParams.get('complimentary') as 'all' | 'with' | 'without') || 'all';
    const urlSortBy = searchParams.get('sortBy') || 'nama_barang';
    const urlSortDir = (searchParams.get('sortDir') as 'asc' | 'desc') || 'asc';
    const urlPage = Number(searchParams.get('page')) || 1;
    const urlLimitRaw = Number(searchParams.get('limit'));
    const urlLimit = urlLimitRaw > 0 ? Math.min(100, urlLimitRaw) : 25;

    if (urlSearch !== prevUrlSearch) {
      setPrevUrlSearch(urlSearch);
      if (urlSearch !== debouncedSearch) {
        setSearch(urlSearch);
        setDebouncedSearch(urlSearch);
      }
    }

    if (selectedKategoris.join('\0') !== urlCatParams.categoryNames.join('\0')) {
      setSelectedKategoris(urlCatParams.categoryNames);
    }
    if (kategoriMode !== urlCatParams.categoryMode) {
      setKategoriMode(urlCatParams.categoryMode);
    }
    if (lowStockOnly !== urlLowStock) setLowStockOnly(urlLowStock);
    if (activeStatus !== urlStatus) setActiveStatus(urlStatus);
    if (complimentaryFilter !== urlComp) setComplimentaryFilter(urlComp);
    if (sortBy !== urlSortBy) setSortBy(urlSortBy);
    if (sortDir !== urlSortDir) setSortDir(urlSortDir);
    if (page !== urlPage) setPage(urlPage);
    if (limit !== urlLimit) setLimit(urlLimit);
  }

  // Sync state to URL
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('search', debouncedSearch);
    selectedKategoris.forEach((k) => params.append('kategori', k));
    if (selectedKategoris.length > 0 && kategoriMode === 'exclude') {
      params.set('kategoriMode', 'exclude');
    }
    if (lowStockOnly) params.set('lowStockOnly', 'true');
    if (activeStatus !== 'all') params.set('activeStatus', activeStatus);
    if (complimentaryFilter !== 'all') params.set('complimentary', complimentaryFilter);
    if (sortBy !== 'nama_barang') params.set('sortBy', sortBy);
    if (sortDir !== 'asc') params.set('sortDir', sortDir);
    if (page > 1) params.set('page', page.toString());
    if (limit !== 25) params.set('limit', limit.toString());

    const queryString = params.toString();
    const newUrl = `${pathname}${queryString ? '?' + queryString : ''}`;

    const currentQueryString = searchParams.toString();
    if (queryString !== currentQueryString) {
      router.replace(newUrl, { scroll: false });
    }
  }, [
    debouncedSearch,
    selectedKategoris,
    kategoriMode,
    lowStockOnly,
    activeStatus,
    complimentaryFilter,
    sortBy,
    sortDir,
    page,
    limit,
    pathname,
    router,
    searchParams,
  ]);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const normalizedCategoryNames = useMemo(
    () => normalizeCategoryKeyNames(selectedKategoris),
    [selectedKategoris],
  );
  const effectiveCategoryMode: FilterMode =
    normalizedCategoryNames.length > 0 ? kategoriMode : 'include';

  // Reset page when filters change
  const filterKey = `${debouncedSearch}|${normalizedCategoryNames.join('\0')}|${effectiveCategoryMode}|${lowStockOnly}|${activeStatus}|${complimentaryFilter}|${sortBy}|${sortDir}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setPage(1);
  }

  const { data: kategoriResponse } = useKategoris();

  const categoryIds = useMemo(() => {
    if (normalizedCategoryNames.length === 0 || !kategoriResponse) return undefined;
    const nameSet = new Set(normalizedCategoryNames);
    return kategoriResponse.filter((c) => nameSet.has(c.nama)).map((c) => c.id);
  }, [normalizedCategoryNames, kategoriResponse]);

  const {
    data: inventoryData,
    isLoading: loading,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.inventory.list({
      page,
      limit: ITEMS_PER_PAGE,
      search: debouncedSearch,
      categoryNames: normalizedCategoryNames,
      categoryMode: effectiveCategoryMode,
      lowStockOnly,
      activeStatus,
      complimentaryFilter,
      sortBy,
      sortDir,
    }),
    queryFn: () =>
      inventoryApi.getPaginated({
        page,
        limit: ITEMS_PER_PAGE,
        search: debouncedSearch,
        categoryIds,
        categoryNames: normalizedCategoryNames,
        categoryMode: effectiveCategoryMode,
        lowStockOnly,
        activeStatus,
        complimentaryFilter,
        sortBy,
        sortDir,
      }),
  });

  const { data: globalLowStockCount } = useQuery({
    queryKey: queryKeys.inventory.lowStockCount({
      search: debouncedSearch,
      categoryNames: normalizedCategoryNames,
      categoryMode: effectiveCategoryMode,
    }),
    queryFn: () =>
      inventoryApi.getLowStockCount({
        search: debouncedSearch,
        categoryIds,
        categoryNames: normalizedCategoryNames,
        categoryMode: effectiveCategoryMode,
      }),
  });

  const items = inventoryData?.data || [];
  const totalPages = Math.ceil((inventoryData?.total || 0) / ITEMS_PER_PAGE) || 1;
  const error = queryError ? queryError.message : inventoryData?.error?.message || null;
  const kategoriList = useMemo(() => (kategoriResponse || []).map((k) => k.nama), [kategoriResponse]);

  const handleUpdate = useCallback(
    (id: string, data: Partial<InventoryItem>) => {
      // InventoryTable already handles the API call, we just need to invalidate the cache
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
    },
    [queryClient],
  );

  const handleRefresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
  }, [queryClient]);

  const handleDelete = useCallback(
    async (id: string) => {
      const result = await inventoryApi.delete(id);
      if (result.error) {
        toast.error(result.error.message || 'Gagal menghapus barang');
        return false;
      }
      toast.success('Barang berhasil dihapus');
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
      return true;
    },
    [queryClient],
  );

  const lowStockCount = globalLowStockCount || 0;

  const handleFocusSearch = useCallback(() => {
    searchInputRef.current?.focus();
  }, []);

  useHotkeys('ctrl+k, cmd+k', (e) => {
    e.preventDefault();
    handleFocusSearch();
  }, { enableOnFormTags: true });

  useHotkeys('shift+/', (e) => {
    e.preventDefault();
    setShowShortcutsHelp((prev) => !prev);
  }, { enableOnFormTags: true });

  const { excludeTerms } = useMemo(
    () => parseSearchTokens(debouncedSearch),
    [debouncedSearch],
  );

  const resetAllFilters = useCallback(() => {
    setSearch('');
    setDebouncedSearch('');
    setSelectedKategoris([]);
    setKategoriMode('include');
    setLowStockOnly(false);
    setActiveStatus('all');
    setComplimentaryFilter('all');
    setSortBy('nama_barang');
    setSortDir('asc');
    setTempSelectedKategoris([]);
    setTempKategoriMode('include');
    setTempLowStockOnly(false);
    setTempActiveStatus('all');
    setTempComplimentaryFilter('all');
    setTempSortBy('nama_barang');
    setTempSortDir('asc');
  }, []);

  const handleOpenFilter = useCallback(() => {
    setTempSelectedKategoris(selectedKategoris);
    setTempKategoriMode(kategoriMode);
    setTempLowStockOnly(lowStockOnly);
    setTempActiveStatus(activeStatus);
    setTempComplimentaryFilter(complimentaryFilter);
    setTempSortBy(sortBy);
    setTempSortDir(sortDir);
    setIsFilterOpen(true);
  }, [
    selectedKategoris,
    kategoriMode,
    lowStockOnly,
    activeStatus,
    complimentaryFilter,
    sortBy,
    sortDir,
  ]);

  const handleApplyFilter = useCallback(() => {
    setSelectedKategoris(tempSelectedKategoris);
    setKategoriMode(tempSelectedKategoris.length > 0 ? tempKategoriMode : 'include');
    setLowStockOnly(tempLowStockOnly);
    setActiveStatus(tempActiveStatus);
    setComplimentaryFilter(tempComplimentaryFilter);
    setSortBy(tempSortBy);
    setSortDir(tempSortDir);
    setIsFilterOpen(false);
  }, [
    tempSelectedKategoris,
    tempKategoriMode,
    tempLowStockOnly,
    tempActiveStatus,
    tempComplimentaryFilter,
    tempSortBy,
    tempSortDir,
  ]);

  const handleRemoveCategoryChip = useCallback((catName: string) => {
    setSelectedKategoris((prev) => {
      const next = prev.filter((item) => item !== catName);
      if (next.length === 0) {
        setKategoriMode('include');
      }
      return next;
    });
  }, []);

  const handleRemoveExcludeTermChip = useCallback(
    (term: string) => {
      const nextSearch = removeExcludeTermFromSearch(search, term);
      setSearch(nextSearch);
      setDebouncedSearch(nextSearch);
    },
    [search],
  );

  useHotkeys(
    'escape',
    (e) => {
      if (
        e.defaultPrevented ||
        isFilterOpen ||
        isScannerOpen ||
        showImportModal ||
        showShortcutsHelp
      ) {
        return;
      }
      e.preventDefault();
      resetAllFilters();
    },
    { enableOnFormTags: true },
  );

  const shortcuts = [
    { key: 'K', ctrl: true, description: 'Fokus ke pencarian (Ctrl+K)' },
    { key: '?', description: 'Tampilkan bantuan shortcut' },
    { key: 'Escape', description: 'Reset filter' },
  ];

  const pageContent = (
    <AmbientLayout>
          {showShortcutsHelp && (
            <Portal>
              <div
                className="animate-fade-in fixed inset-0 z-[100] flex items-center justify-center bg-neutral-900/60 p-4"
                onClick={() => setShowShortcutsHelp(false)}
              >
                <div
                  className="shadow-elevated animate-fade-in-up w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900"
                  onClick={(e) => e.stopPropagation()}
                >
                  <h2 className="mb-4 text-xl font-bold text-neutral-900 dark:text-white">
                    Keyboard Shortcuts
                  </h2>
                  <ul className="space-y-3">
                    {shortcuts.map((s, i) => (
                      <li
                        key={i}
                        className="flex items-center justify-between border-b border-neutral-100 py-2 last:border-0 dark:border-neutral-800"
                      >
                        <span className="text-neutral-600 dark:text-neutral-400">
                          {s.description}
                        </span>
                        <kbd className="rounded-lg bg-neutral-100 px-3 py-1.5 font-mono text-sm font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                          {s.ctrl ? 'Ctrl+' : ''}
                          {s.key}
                        </kbd>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-sm text-neutral-500 dark:text-neutral-400">
                    Tekan Esc untuk menutup
                  </p>
                </div>
              </div>
            </Portal>
          )}

          <div className="mb-4 lg:mb-6">
            <div className="mb-4 flex flex-row items-start justify-between gap-4 lg:mb-5 lg:items-center">
              <div className="animate-fade-in-up flex items-center gap-3 lg:gap-4">
                <IconPackage
                  className="text-brand-500 h-6 w-6 shrink-0 lg:h-8 lg:w-8"
                  stroke={1.5}
                />
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                    Katalog Produk
                  </h1>
                  <p className="mt-0.5 hidden md:block text-xs font-medium text-neutral-500 lg:mt-2 lg:text-base dark:text-neutral-400">
                    Master data produk, harga jual, barcode, dan total stok akumulasi.
                  </p>
                </div>
              </div>
              <div className="animate-fade-in-up flex items-center gap-2 sm:gap-3">
                {(lowStockCount > 0 || lowStockOnly) && (
                  <button
                    onClick={() => setLowStockOnly(!lowStockOnly)}
                    className={`flex items-center gap-1.5 sm:gap-2 rounded-xl border px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer btn-press h-10 sm:h-auto ${
                      lowStockOnly
                        ? 'bg-accent-rose-500 text-white border-accent-rose-500 dark:bg-accent-rose-600 dark:border-accent-rose-600 shadow-sm'
                        : 'bg-accent-rose-50 dark:bg-accent-rose-950/40 text-accent-rose-600 dark:text-accent-rose-300 border-accent-rose-200 dark:border-accent-rose-800 hover:bg-accent-rose-100 dark:hover:bg-accent-rose-900/60'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 sm:h-2 sm:w-2 animate-pulse rounded-full shrink-0 ${lowStockOnly ? 'bg-white' : 'bg-accent-rose-500'}`}></span>
                    <span>{lowStockCount} <span className="hidden sm:inline">low stock</span><span className="sm:hidden">low</span></span>
                  </button>
                )}
                <Button
                  variant="secondary"
                  onClick={() => setShowImportModal(true)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-xl !min-h-0 !p-0 shadow-sm transition-shadow hover:shadow-md sm:h-auto sm:w-auto sm:!px-4 sm:!py-2"
                >
                  <IconUpload size={20} className="shrink-0" />
                  <span className="hidden font-medium sm:inline">Import CSV</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <search
                className="animate-fade-in-up flex w-full flex-row items-center gap-2"
                style={{ animationDelay: '50ms' }}
              >
                <div className="relative flex-1">
                  <div className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">
                    <IconSearch size={18} aria-hidden="true" />
                  </div>
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Cari nama, barcode, atau -kata untuk kecualikan"
                    aria-label="Cari nama, barcode, atau -kata untuk kecualikan"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className={`focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 w-full rounded-xl border border-neutral-200/60 bg-white py-2 pl-9 text-sm shadow-sm transition-all focus:outline-none sm:py-3 sm:text-base dark:border-neutral-800/60 dark:bg-neutral-900 ${
                      isMobileScanner ? 'pr-20' : 'pr-9'
                    }`}
                  />
                  <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
                    {search && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          searchInputRef.current?.focus();
                        }}
                        aria-label="Hapus pencarian"
                        className="rounded-lg p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                      >
                        <IconX size={16} aria-hidden="true" />
                      </button>
                    )}
                    {isMobileScanner && (
                      <button
                        type="button"
                        onPointerDown={() => {
                          void import('@/components/ui/MobileQrScannerModal');
                        }}
                        onClick={() => {
                          unlockScannerAudio();
                          setIsScannerOpen(true);
                        }}
                        title="Pindai QR dengan kamera"
                        aria-label="Pindai QR dengan kamera"
                        className="border-brand-200/80 bg-brand-50 text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/60 dark:text-brand-300 flex h-8 w-8 items-center justify-center rounded-lg border transition-all active:scale-95"
                      >
                        <IconCamera size={17} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <FilterButton
                  onClick={handleOpenFilter}
                  activeCount={
                    (selectedKategoris.length > 0 ? 1 : 0) +
                    (lowStockOnly ? 1 : 0) +
                    (activeStatus !== 'all' ? 1 : 0) +
                    (complimentaryFilter !== 'all' ? 1 : 0) +
                    (sortBy !== 'nama_barang' || sortDir !== 'asc' ? 1 : 0)
                  }
                  className="sm:h-[46px]" // override desktop height to match the search bar height
                />
              </search>

              {(selectedKategoris.length > 0 ||
                excludeTerms.length > 0 ||
                activeStatus !== 'all' ||
                complimentaryFilter !== 'all' ||
                lowStockOnly) && (
                <div
                  className="no-scrollbar animate-fade-in-up flex w-full items-center gap-2 overflow-x-auto py-1 whitespace-nowrap"
                  style={{ animationDelay: '100ms' }}
                >
                  <div className="flex shrink-0 items-center gap-1 text-xs text-neutral-400">
                    <IconFilter size={13} className="text-brand-500" aria-hidden="true" />
                    <span className="hidden sm:inline">Filter aktif:</span>
                  </div>

                  {selectedKategoris.map((catName) =>
                    effectiveCategoryMode === 'exclude' ? (
                      <div
                        key={`exclude-cat-${catName}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-accent-rose-200 bg-accent-rose-50 px-3 py-1 text-xs font-medium text-accent-rose-700 dark:border-accent-rose-800/70 dark:bg-accent-rose-950/50 dark:text-accent-rose-300"
                      >
                        <IconBan size={13} stroke={2} aria-hidden="true" />
                        <span>Kecuali: {catName}</span>
                        <button
                          type="button"
                          aria-label={`Hapus pengecualian kategori ${catName}`}
                          onClick={() => handleRemoveCategoryChip(catName)}
                          className="text-accent-rose-500 transition-colors hover:text-accent-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-rose-500 rounded-full dark:hover:text-accent-rose-200"
                        >
                          <IconX size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <div
                        key={`include-cat-${catName}`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        <span>{catName}</span>
                        <button
                          type="button"
                          aria-label={`Hapus filter kategori ${catName}`}
                          onClick={() => handleRemoveCategoryChip(catName)}
                          className="text-neutral-400 transition-colors hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-full dark:hover:text-neutral-200"
                        >
                          <IconX size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ),
                  )}

                  {excludeTerms.map((term) => (
                    <div
                      key={`exclude-term-${term}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-accent-rose-200 bg-accent-rose-50 px-3 py-1 text-xs font-medium text-accent-rose-700 dark:border-accent-rose-800/70 dark:bg-accent-rose-950/50 dark:text-accent-rose-300"
                    >
                      <IconBan size={13} stroke={2} aria-hidden="true" />
                      <span>Kecuali teks: &ldquo;{term}&rdquo;</span>
                      <button
                        type="button"
                        aria-label={`Hapus pengecualian teks ${term}`}
                        onClick={() => handleRemoveExcludeTermChip(term)}
                        className="text-accent-rose-500 transition-colors hover:text-accent-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-rose-500 rounded-full dark:hover:text-accent-rose-200"
                      >
                        <IconX size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))}

                  {activeStatus !== 'all' && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      <span>{activeStatus === 'active' ? 'Barang Aktif' : 'Discontinue'}</span>
                      <button
                        type="button"
                        aria-label="Hapus filter status barang"
                        onClick={() => setActiveStatus('all')}
                        className="text-neutral-400 transition-colors hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-full dark:hover:text-neutral-200"
                      >
                        <IconX size={14} aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {lowStockOnly && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      <span>Low Stock</span>
                      <button
                        type="button"
                        aria-label="Hapus filter low stock"
                        onClick={() => setLowStockOnly(false)}
                        className="text-neutral-400 transition-colors hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-full dark:hover:text-neutral-200"
                      >
                        <IconX size={14} aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {complimentaryFilter !== 'all' && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      <span>
                        {complimentaryFilter === 'with' ? 'Punya Pelengkap' : 'Tanpa Pelengkap'}
                      </span>
                      <button
                        type="button"
                        aria-label="Hapus filter item pelengkap"
                        onClick={() => setComplimentaryFilter('all')}
                        className="text-emerald-500 transition-colors hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-full dark:hover:text-emerald-200"
                      >
                        <IconX size={14} aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {selectedKategoris.length +
                    excludeTerms.length +
                    (activeStatus !== 'all' ? 1 : 0) +
                    (complimentaryFilter !== 'all' ? 1 : 0) +
                    (lowStockOnly ? 1 : 0) >
                    1 && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="ml-1 shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold text-accent-rose-600 transition-colors hover:bg-accent-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-rose-500 dark:text-accent-rose-400 dark:hover:bg-accent-rose-950/40"
                    >
                      Reset semua
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <InventoryFilterPanel
            isOpen={isFilterOpen}
            onClose={() => setIsFilterOpen(false)}
            kategoriList={kategoriList}
            tempKategoriMode={tempKategoriMode}
            setTempKategoriMode={setTempKategoriMode}
            tempSelectedKategoris={tempSelectedKategoris}
            setTempSelectedKategoris={setTempSelectedKategoris}
            tempLowStockOnly={tempLowStockOnly}
            setTempLowStockOnly={setTempLowStockOnly}
            tempActiveStatus={tempActiveStatus}
            setTempActiveStatus={setTempActiveStatus}
            tempComplimentaryFilter={tempComplimentaryFilter}
            setTempComplimentaryFilter={setTempComplimentaryFilter}
            tempSortBy={tempSortBy}
            setTempSortBy={setTempSortBy}
            tempSortDir={tempSortDir}
            setTempSortDir={setTempSortDir}
            onReset={resetAllFilters}
            onApply={handleApplyFilter}
          />

          <div className="flex-1">
            {loading ? (
              <InventoryLoadingSkeleton />
            ) : error ? (
              <div>
                <div className="bg-danger-50/50 dark:bg-danger-900/20 border-danger-200/50 dark:border-danger-800/50 shadow-elevated rounded-3xl border py-12 text-center backdrop-blur-md">
                  <p className="text-danger-600 dark:text-danger-400 font-medium">{error}</p>
                  <button
                    onClick={() => refetch()}
                    className="text-brand-600 dark:text-brand-400 mt-4 text-sm font-semibold hover:underline"
                  >
                    {UI_MESSAGES.TRY_AGAIN}
                  </button>
                </div>
              </div>
            ) : items.length === 0 ? (
              <div>
                <div className="rounded-3xl border border-neutral-200/60 bg-white py-12 text-center shadow-sm dark:border-neutral-800/60 dark:bg-neutral-900">
                  <p className="font-medium text-neutral-500 dark:text-neutral-400">
                    {INVENTORY_MESSAGES.NO_ITEMS}
                  </p>
                </div>
              </div>
            ) : (
              <InventoryTable
                items={items}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
                onRefresh={handleRefresh}
                kategoriList={kategoriList}
                pagination={{
                  page,
                  totalPages,
                  total: inventoryData?.total || 0,
                  limit: ITEMS_PER_PAGE,
                  onPageChange: setPage,
                }}
              />
            )}
          </div>

          <ImportInventoryCSVWizard
            open={showImportModal}
            onClose={() => setShowImportModal(false)}
            onComplete={() => {
              setShowImportModal(false);
              refetch();
            }}
          />

          {isMobileScanner && isScannerOpen && (
            <MobileQrScannerModal
              onClose={() => setIsScannerOpen(false)}
              onScan={(decodedText) => {
                const normalized = normalizeBarcode(decodedText) || decodedText.trim();
                setSearch(normalized);
                setDebouncedSearch(normalized);
                setPage(1);
                return {
                  status: 'success',
                  message: `Mencari: ${normalized}`,
                };
              }}
              onManualInput={(prefillCode) => {
                setIsScannerOpen(false);
                if (prefillCode) {
                  setSearch(prefillCode);
                  setDebouncedSearch(prefillCode);
                  setPage(1);
                }
                setTimeout(() => searchInputRef.current?.focus(), 0);
              }}
              title="Scan QR Katalog"
              subtitle="Arahkan kamera ke QR Code barang untuk mencari"
              defaultMode="single"
              allowModeToggle={false}
            />
          )}
        </AmbientLayout>
  );

  return (
    <ErrorBoundary>
      {isMobile ? (
        <PullToRefresh
          onRefresh={async () => {
            await refetch();
          }}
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
          {pageContent}
        </PullToRefresh>
      ) : (
        pageContent
      )}
    </ErrorBoundary>
  );
}

interface InventoryFilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  kategoriList: string[];
  tempKategoriMode: 'include' | 'exclude';
  setTempKategoriMode: (mode: 'include' | 'exclude') => void;
  tempSelectedKategoris: string[];
  setTempSelectedKategoris: (values: string[]) => void;
  tempLowStockOnly: boolean;
  setTempLowStockOnly: (checked: boolean) => void;
  tempActiveStatus: 'all' | 'active' | 'discontinued';
  setTempActiveStatus: (val: 'all' | 'active' | 'discontinued') => void;
  tempComplimentaryFilter: 'all' | 'with' | 'without';
  setTempComplimentaryFilter: (val: 'all' | 'with' | 'without') => void;
  tempSortBy: string;
  setTempSortBy: (val: string) => void;
  tempSortDir: 'asc' | 'desc';
  setTempSortDir: (val: 'asc' | 'desc') => void;
  onReset: () => void;
  onApply: () => void;
}

function InventoryFilterPanel({
  isOpen,
  onClose,
  kategoriList,
  tempKategoriMode,
  setTempKategoriMode,
  tempSelectedKategoris,
  setTempSelectedKategoris,
  tempLowStockOnly,
  setTempLowStockOnly,
  tempActiveStatus,
  setTempActiveStatus,
  tempComplimentaryFilter,
  setTempComplimentaryFilter,
  tempSortBy,
  setTempSortBy,
  tempSortDir,
  setTempSortDir,
  onReset,
  onApply,
}: InventoryFilterPanelProps) {
  return (
    <ResponsivePanel isOpen={isOpen} onClose={onClose} title="Filter Inventory">
      <div className="space-y-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Kategori
            </span>
            <FilterModeToggle
              value={tempKategoriMode}
              onChange={setTempKategoriMode}
              ariaLabel="Mode filter kategori"
            />
          </div>
          <MultiSelectInput
            values={tempSelectedKategoris}
            onChange={setTempSelectedKategoris}
            mode={tempKategoriMode}
            options={(Array.isArray(kategoriList) ? kategoriList : []).map((k) => ({
              value: k,
              label: k,
            }))}
            placeholder={
              tempKategoriMode === 'exclude'
                ? 'Pilih kategori yang dikecualikan...'
                : 'Semua Kategori'
            }
            searchPlaceholder="Cari kategori..."
            helperText={
              tempKategoriMode === 'exclude'
                ? 'Produk tanpa kategori tetap ditampilkan.'
                : undefined
            }
            className="w-full"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Status Stok:
          </label>
          <CheckboxInput
            checked={tempLowStockOnly}
            onChange={setTempLowStockOnly}
            label="Hanya Stok Minimum"
            labelClassName="px-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800/60 shadow-sm rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-all flex items-center gap-2"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Status Barang:
          </label>
          <SelectInput
            value={tempActiveStatus}
            onChange={(val) => setTempActiveStatus(val as 'all' | 'active' | 'discontinued')}
            clearable={false}
            options={[
              { value: 'all', label: 'Semua Status' },
              { value: 'active', label: 'Hanya Barang Aktif' },
              { value: 'discontinued', label: 'Hanya Discontinue' },
            ]}
            className="w-full"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Item Pelengkap Gratis:
          </label>
          <SelectInput
            value={tempComplimentaryFilter}
            onChange={(val) => setTempComplimentaryFilter(val as 'all' | 'with' | 'without')}
            clearable={false}
            options={[
              { value: 'all', label: 'Semua Barang' },
              { value: 'with', label: 'Hanya Punya Pelengkap' },
              { value: 'without', label: 'Hanya Tanpa Pelengkap' },
            ]}
            className="w-full"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Urutkan Berdasarkan:
          </label>
          <SelectInput
            value={`${tempSortBy}:${tempSortDir}`}
            onChange={(val) => {
              const [newSortBy, newSortDir] = val.split(':');
              setTempSortBy(newSortBy);
              setTempSortDir(newSortDir as 'asc' | 'desc');
            }}
            clearable={false}
            options={[
              { value: 'nama_barang:asc', label: 'Nama Barang (A ke Z)' },
              { value: 'nama_barang:desc', label: 'Nama Barang (Z ke A)' },
              { value: 'stok:asc', label: 'Sisa Stok: Paling Sedikit' },
              { value: 'stok:desc', label: 'Sisa Stok: Paling Banyak' },
              { value: 'harga_jual:asc', label: 'Harga: Termurah ke Termahal' },
              { value: 'harga_jual:desc', label: 'Harga: Termahal ke Termurah' },
              { value: 'created_at:desc', label: 'Waktu Ditambahkan: Terbaru' },
              { value: 'created_at:asc', label: 'Waktu Ditambahkan: Terlama' },
              { value: 'updated_at:desc', label: 'Terakhir Diperbaharui: Terbaru' },
              { value: 'updated_at:asc', label: 'Terakhir Diperbaharui: Terlama' },
            ]}
            className="w-full"
          />
        </div>

        <div className="mt-6 flex gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <Button variant="secondary" className="w-1/2" onClick={onReset}>
            Reset Filter
          </Button>
          <Button variant="primary" className="w-1/2" onClick={onApply}>
            Terapkan
          </Button>
        </div>
      </div>
    </ResponsivePanel>
  );
}

function InventoryLoadingSkeleton() {
  return (
    <div>
      <div className="overflow-hidden rounded-3xl border border-neutral-200/60 bg-white shadow-sm dark:border-neutral-800/60 dark:bg-neutral-900">
        <div className="border-b border-neutral-200/50 bg-neutral-50/50 px-4 py-3 dark:border-neutral-800/50 dark:bg-neutral-950/50">
          <div className="h-5 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
        </div>
        <table className="w-full">
          <thead className="bg-white/50 backdrop-blur-md dark:bg-neutral-950/50">
            <tr>
              <th className="px-4 py-3 text-left">
                <div className="h-4 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
              <th className="px-4 py-3 text-left">
                <div className="h-4 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
              <th className="px-4 py-3 text-left">
                <div className="h-4 w-24 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
              <th className="px-4 py-3 text-right">
                <div className="h-4 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
              <th className="px-4 py-3 text-right">
                <div className="h-4 w-16 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
              <th className="px-4 py-3 text-right">
                <div className="h-4 w-12 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
              <th className="px-4 py-3 text-right">
                <div className="h-4 w-16 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
              <th className="px-4 py-3 text-center">
                <div className="h-4 w-12 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
              </th>
            </tr>
          </thead>
          <tbody>
            {[...Array(5)].map((_, i) => (
              <tr key={i} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="px-4 py-3">
                  <div className="h-4 w-24 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                </td>
                <td className="px-4 py-3">
                  <div className="h-4 w-40 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                </td>
                <td className="px-4 py-3">
                  <div className="h-5 w-20 animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-700" />
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="ml-auto h-4 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="ml-auto h-4 w-16 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="ml-auto h-4 w-12 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="ml-auto h-4 w-16 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                </td>
                <td className="px-4 py-3 text-center">
                  <div className="mx-auto h-6 w-8 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
