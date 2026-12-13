import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { reportApi, downloadAnalyticsCsv } from '@/lib/api/reports';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import {
  IconCash,
  IconDownload,
  IconTrendingUp,
  IconSearch,
  IconAlertTriangle,
  IconExternalLink,
} from '@tabler/icons-react';
import { ReportState } from '@/components/analytics/ReportState';
import { ReportPagination } from '@/components/analytics/ReportPagination';

interface ValueReportTabProps {
  gudangId?: string;
  categoryId?: string;
}

export function ValueReportTab({ gudangId, categoryId }: ValueReportTabProps) {
  const [sortBy, setSortBy] = useState<'value_desc' | 'stok_desc' | 'margin_desc' | 'name_asc'>(
    'value_desc',
  );
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const filterKey = `${gudangId || ''}|${categoryId || ''}|${sortBy}|${debouncedSearch}`;
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const setPage = (newPage: number) => setPagination({ filterKey, page: newPage });

  const [isExporting, setIsExporting] = useState(false);
  const ITEMS_PER_PAGE = 50;

  const { data: summaryData } = useQuery({
    queryKey: queryKeys.reports.inventorySummary(gudangId, categoryId),
    queryFn: async () =>
      unwrapApiResult(await reportApi.getInventorySummary(gudangId || undefined, categoryId || undefined)),
    staleTime: 1000 * 60 * 5,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.reports.inventoryValue([
      gudangId || '',
      categoryId || '',
      sortBy,
      debouncedSearch,
      page,
    ]),
    queryFn: async () => {
      const res = await reportApi.getInventoryValue({
        pagination: { page, limit: ITEMS_PER_PAGE },
        gudangId: gudangId || undefined,
        categoryId: categoryId || undefined,
        search: debouncedSearch || undefined,
        sortBy,
      });
      return unwrapApiResult({ data: res.error ? null : res, error: res.error });
    },
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  });

  const inventoryValue = useMemo(() => data?.data || [], [data?.data]);
  const totalCount = data?.total || 0;
  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE) || 1;
  const hasMore = data?.hasMore || false;

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const { truncated } = await downloadAnalyticsCsv({
        type: 'value',
        gudangId: gudangId || undefined,
        categoryId: categoryId || undefined,
        search: debouncedSearch || undefined,
        sortBy,
      });
      if (truncated) {
        toast.warning('Ekspor dibatasi maksimal 50.000 baris.');
      } else {
        toast.success('CSV Nilai Inventaris berhasil diunduh');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Terjadi kesalahan saat mengekspor');
    } finally {
      setIsExporting(false);
    }
  };

  const pageTotalValue = useMemo(
    () => inventoryValue.reduce((sum, item) => sum + item.total_value, 0),
    [inventoryValue],
  );
  const pageTotalPotentialProfit = useMemo(
    () => inventoryValue.reduce((sum, item) => sum + (item.potential_profit || 0), 0),
    [inventoryValue],
  );
  const pageTotalStok = useMemo(
    () => inventoryValue.reduce((sum, item) => sum + item.stok, 0),
    [inventoryValue],
  );

  const exportButton = (
    <Button
      onClick={handleExportCSV}
      disabled={inventoryValue.length === 0 || isExporting}
      variant="secondary"
      size="sm"
      className="h-9 w-auto shrink-0"
    >
      <IconDownload size={18} />
      <span>{isExporting ? 'Mengekspor...' : 'Export CSV'}</span>
    </Button>
  );

  const maxCategoryVal = Math.max(
    1,
    ...(summaryData?.byCategory || []).map((c) => Number(c.cost_value || 0)),
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 md:flex-row md:items-center md:justify-between dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-neutral-500">Urut:</span>
          <div className="flex flex-wrap rounded-xl bg-neutral-100 p-1 text-xs dark:bg-neutral-800">
            {(
              [
                { id: 'value_desc', label: 'Nilai Terbesar' },
                { id: 'stok_desc', label: 'Stok Terbanyak' },
                { id: 'margin_desc', label: 'Potensi Laba' },
                { id: 'name_asc', label: 'Nama A-Z' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                  sortBy === opt.id
                    ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-64">
            <label htmlFor="value-report-search" className="sr-only">
              Cari barang atau barcode
            </label>
            <IconSearch
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
            />
            <input
              id="value-report-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari barang / barcode..."
              className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 pr-3 pl-9 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none md:text-sm dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            />
          </div>
          {exportButton}
        </div>
      </div>

      {/* Valuation Summary Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
              <IconCash size={16} />
            </div>
            <h3 className="text-xs font-bold text-neutral-600 uppercase dark:text-neutral-400">
              Modal Inventaris (HPP)
            </h3>
          </div>
          <p className="mt-2 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
            {formatCurrency(summaryData?.totalValue || 0)}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
            {(summaryData?.totalStok || 0).toLocaleString('id-ID')} unit across{' '}
            {(summaryData?.totalItems || 0).toLocaleString('id-ID')} SKU
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center gap-2">
            <div className="bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400 flex h-7 w-7 items-center justify-center rounded-md">
              <IconTrendingUp size={16} />
            </div>
            <h3 className="text-xs font-bold text-neutral-600 uppercase dark:text-neutral-400">
              Potensi Omzet Jual
            </h3>
          </div>
          <p className="mt-2 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
            {formatCurrency(summaryData?.totalRetailValue || 0)}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            Estimasi jika seluruh stok aktif terjual penuh
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-neutral-600 uppercase dark:text-neutral-400">
              Potensi Laba &amp; Margin
            </h3>
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-900/40 dark:text-emerald-300">
              {(summaryData?.potentialMarginPct || 0).toFixed(1)}%
            </span>
          </div>
          <p className="mt-2 text-xl font-extrabold text-emerald-600 tabular-nums md:text-2xl dark:text-emerald-400">
            {formatCurrency(summaryData?.potentialProfit || 0)}
          </p>
          {(summaryData?.zeroCostItemsCount || 0) > 0 ? (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
              <IconAlertTriangle size={13} />
              {summaryData?.zeroCostItemsCount} SKU berstok dengan HPP Rp 0
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Semua SKU berstok memiliki HPP tercatat
            </p>
          )}
        </div>
      </div>

      {/* Category Capital Distribution */}
      {summaryData?.byCategory && summaryData.byCategory.length > 0 && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h3 className="mb-3 text-sm font-bold text-neutral-900 dark:text-white">
            Distribusi Modal per Kategori (Top {summaryData.byCategory.length})
          </h3>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {summaryData.byCategory.map((cat) => {
              const pct = (Number(cat.cost_value || 0) / maxCategoryVal) * 100;
              return (
                <div key={cat.category_name} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-neutral-800 dark:text-neutral-200">
                      {cat.category_name}{' '}
                      <span className="font-normal text-neutral-500">({cat.total_stok} pcs)</span>
                    </span>
                    <span className="shrink-0 font-bold text-neutral-900 tabular-nums dark:text-white">
                      {formatCurrency(cat.cost_value)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                    <div
                      className="bg-brand-500 h-full rounded-full"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ReportState
        loading={isLoading}
        error={error ? (error as Error).message : null}
        isEmpty={!isLoading && inventoryValue.length === 0}
        emptyIcon={<IconCash className="h-16 w-16" />}
      >
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full">
              <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                <tr>
                  <th className="px-3 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Barcode
                  </th>
                  <th className="px-3 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Nama Barang
                  </th>
                  <th className="px-3 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Kategori
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Stok
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Harga Beli
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Harga Jual
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Nilai Modal
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Potensi Laba
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {inventoryValue.map((item) => {
                  const searchKey = encodeURIComponent(item.barcode || item.nama_barang);
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/50"
                    >
                      <td className="px-3 py-3 font-mono text-xs text-neutral-600 dark:text-neutral-400">
                        {item.barcode}
                      </td>
                      <td className="px-3 py-3 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/inventory?search=${searchKey}`}
                            className="hover:underline"
                          >
                            {item.nama_barang}
                          </Link>
                          <IconExternalLink size={12} className="text-neutral-400" />
                          {item.has_zero_cost && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              HPP Rp 0
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                          {item.kategori}
                        </span>
                      </td>
                      <td className="text-brand-600 dark:text-brand-400 px-3 py-3 text-right text-sm font-bold tabular-nums">
                        {item.stok}
                      </td>
                      <td className="px-3 py-3 text-right text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
                        {formatCurrency(item.harga_beli)}
                      </td>
                      <td className="px-3 py-3 text-right text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
                        {formatCurrency(item.harga_jual)}
                      </td>
                      <td className="px-3 py-3 text-right text-sm font-bold text-neutral-900 tabular-nums dark:text-neutral-100">
                        {formatCurrency(item.total_value)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right text-sm font-bold tabular-nums ${(item.potential_profit ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                      >
                        {formatCurrency(item.potential_profit ?? 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-neutral-200 bg-neutral-50 font-bold dark:border-neutral-800 dark:bg-neutral-900">
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-3.5 text-sm text-neutral-900 dark:text-neutral-100"
                  >
                    Total Halaman Ini
                  </td>
                  <td className="text-brand-600 dark:text-brand-400 px-3 py-3.5 text-right text-sm tabular-nums">
                    {pageTotalStok}
                  </td>
                  <td colSpan={2} />
                  <td className="px-3 py-3.5 text-right text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatCurrency(pageTotalValue)}
                  </td>
                  <td className="px-3 py-3.5 text-right text-sm text-emerald-600 tabular-nums dark:text-emerald-400">
                    {formatCurrency(pageTotalPotentialProfit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="block divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
            {inventoryValue.map((item) => (
              <div key={item.id} className="flex flex-col gap-2 p-3 md:gap-3 md:p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm leading-tight font-medium text-neutral-900 md:text-base dark:text-neutral-100">
                      {item.nama_barang}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-neutral-500 md:text-xs">
                      <span>{item.barcode}</span>
                      {item.has_zero_cost && (
                        <span className="rounded bg-amber-100 px-1 py-0.5 font-sans text-[9px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          HPP Rp 0
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600 md:text-xs dark:bg-neutral-800 dark:text-neutral-400">
                    {item.kategori}
                  </span>
                </div>

                <div className="mt-0.5 grid grid-cols-2 gap-1.5 text-sm md:mt-1 md:gap-2">
                  <div>
                    <span className="mb-0.5 block text-[9px] text-neutral-500 uppercase">Stok</span>
                    <div className="text-brand-600 dark:text-brand-400 text-xs font-bold tabular-nums md:text-sm">
                      {item.stok}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="mb-0.5 block text-[9px] text-neutral-500 uppercase">
                      Nilai Modal
                    </span>
                    <div className="text-xs font-bold text-neutral-900 tabular-nums md:text-sm dark:text-neutral-100">
                      {formatCurrency(item.total_value)}
                    </div>
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[9px] text-neutral-500 uppercase">
                      Hrg Beli / Jual
                    </span>
                    <div className="text-[11px] text-neutral-700 tabular-nums dark:text-neutral-300">
                      {formatCurrency(item.harga_beli)} / {formatCurrency(item.harga_jual)}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="mb-0.5 block text-[9px] text-neutral-500 uppercase">
                      Potensi Laba
                    </span>
                    <div className="text-xs font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                      {formatCurrency(item.potential_profit ?? 0)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-neutral-200 bg-neutral-50 p-3 font-bold md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div>
                <div className="text-xs text-neutral-900 md:text-sm dark:text-neutral-100">
                  Total Halaman Ini
                </div>
                <div className="mt-0.5 text-[10px] text-neutral-500 tabular-nums md:text-xs">
                  Stok: <span className="text-brand-600 dark:text-brand-400">{pageTotalStok}</span>
                </div>
              </div>
              <div className="text-right tabular-nums">
                <span className="text-sm font-bold text-neutral-900 md:text-base dark:text-neutral-100">
                  {formatCurrency(pageTotalValue)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <ReportPagination
          page={page}
          totalPages={totalPages}
          hasMore={hasMore}
          onPageChange={setPage}
          actions={exportButton}
        />
      </ReportState>
    </div>
  );
}
