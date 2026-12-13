import { useState, useMemo, useEffect } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { reportApi, StockMutation, downloadAnalyticsCsv } from '@/lib/api/reports';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import {
  IconPackage,
  IconDownload,
  IconSearch,
  IconArrowDownLeft,
  IconArrowUpRight,
  IconAdjustments,
} from '@tabler/icons-react';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';
import { ReportState } from '@/components/analytics/ReportState';
import { ReportPagination } from '@/components/analytics/ReportPagination';

interface StockReportTabProps {
  startDate: string;
  endDate: string;
  gudangId?: string;
}

export function StockReportTab({ startDate, endDate, gudangId }: StockReportTabProps) {
  const [tipeFilter, setTipeFilter] = useState<'ALL' | 'IN' | 'OUT' | 'ADJUSTMENT'>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const filterKey = `${startDate}|${endDate}|${gudangId || ''}|${tipeFilter}|${debouncedSearch}`;
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const setPage = (newPage: number) => setPagination({ filterKey, page: newPage });

  const [isExporting, setIsExporting] = useState(false);
  const ITEMS_PER_PAGE = 50;
  const activeTipe = tipeFilter === 'ALL' ? '' : tipeFilter;

  const { data: summaryData } = useQuery({
    queryKey: queryKeys.reports.stockSummary([
      startDate,
      endDate,
      gudangId || '',
      activeTipe,
      debouncedSearch,
    ]),
    queryFn: async () =>
      unwrapApiResult(
        await reportApi.getStockMutationsSummary(
          startDate || undefined,
          endDate || undefined,
          gudangId || undefined,
          activeTipe,
          debouncedSearch || undefined,
        ),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.reports.stock([
      startDate,
      endDate,
      gudangId || '',
      activeTipe,
      debouncedSearch,
      page,
    ]),
    queryFn: async () =>
      unwrapApiResult({
        data: await reportApi.getStockMutations(
          startDate || undefined,
          endDate || undefined,
          { page, limit: ITEMS_PER_PAGE },
          gudangId || undefined,
          { tipe: activeTipe, search: debouncedSearch || undefined },
        ),
        error: null,
      }),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  });

  const apiError = data?.error ? data.error.message : error ? (error as Error).message : null;
  const stockMutations = useMemo(() => data?.data || [], [data?.data]);
  const hasMore = data?.hasMore || false;

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const { truncated } = await downloadAnalyticsCsv({
        type: 'stock',
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        gudangId: gudangId || undefined,
        tipe: activeTipe || undefined,
        search: debouncedSearch || undefined,
      });
      if (truncated) {
        toast.warning('Ekspor dibatasi maksimal 50.000 baris. Persempit rentang tanggal untuk data lengkap.');
      } else {
        toast.success('CSV Mutasi Stock berhasil diunduh');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Terjadi kesalahan saat mengekspor');
    } finally {
      setIsExporting(false);
    }
  };

  const pageTotalIn = useMemo(
    () =>
      stockMutations
        .filter((m: StockMutation) => m.type === 'in')
        .reduce((sum: number, m: StockMutation) => sum + m.qty_mutation, 0),
    [stockMutations],
  );
  const pageTotalOut = useMemo(
    () =>
      stockMutations
        .filter((m: StockMutation) => m.type === 'out')
        .reduce((sum: number, m: StockMutation) => sum + Math.abs(m.qty_mutation), 0),
    [stockMutations],
  );

  const exportButton = (
    <Button
      onClick={handleExportCSV}
      disabled={stockMutations.length === 0 || isExporting}
      variant="secondary"
      size="sm"
      className="h-9 w-auto shrink-0"
    >
      <IconDownload size={18} />
      <span>{isExporting ? 'Mengekspor...' : 'Export CSV'}</span>
    </Button>
  );

  return (
    <div className="space-y-4">
      {/* Period Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <IconArrowDownLeft size={16} className="text-emerald-600" />
            <span>Total Masuk (IN)</span>
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
            +{(summaryData?.total_in || 0).toLocaleString('id-ID')}
          </p>
          <p className="mt-0.5 text-[11px] text-neutral-500">
            {(summaryData?.mutation_count || 0).toLocaleString('id-ID')} catatan mutasi
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <IconArrowUpRight size={16} className="text-rose-600" />
            <span>Total Keluar (OUT)</span>
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
            -{(summaryData?.total_out || 0).toLocaleString('id-ID')}
          </p>
          <p className="mt-0.5 text-[11px] text-neutral-500">Penjualan, transfer, &amp; selisih</p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <IconPackage size={16} className="text-brand-600" />
            <span>Perubahan Bersih</span>
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums dark:text-white">
            {(summaryData?.net_change || 0) > 0
              ? `+${(summaryData?.net_change || 0).toLocaleString('id-ID')}`
              : (summaryData?.net_change || 0).toLocaleString('id-ID')}
          </p>
          <p className="mt-0.5 text-[11px] text-neutral-500">Selisih unit masuk &amp; keluar</p>
        </div>

        <button
          type="button"
          onClick={() => setTipeFilter(tipeFilter === 'ADJUSTMENT' ? 'ALL' : 'ADJUSTMENT')}
          className={`rounded-xl border p-3.5 text-left transition-colors ${
            tipeFilter === 'ADJUSTMENT'
              ? 'border-amber-400 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30'
              : 'border-neutral-200 bg-white hover:border-amber-300 dark:border-neutral-800 dark:bg-neutral-900'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <IconAdjustments size={16} className="text-amber-600" />
            <span>Penyusutan / Opname</span>
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-amber-700 tabular-nums dark:text-amber-400">
            {formatCurrency(summaryData?.shrinkage_value || 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
            {summaryData?.adjustment_count || 0} adj ({summaryData?.shrinkage_qty || 0} unit susut)
          </p>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 md:flex-row md:items-center md:justify-between dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap rounded-xl bg-neutral-100 p-1 text-xs dark:bg-neutral-800">
          {(
            [
              { id: 'ALL', label: 'Semua' },
              { id: 'IN', label: 'IN (Masuk)' },
              { id: 'OUT', label: 'OUT (Keluar)' },
              { id: 'ADJUSTMENT', label: 'Adjustment / Opname' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTipeFilter(opt.id)}
              className={`rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                tipeFilter === opt.id
                  ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-64">
            <label htmlFor="stock-mutation-search" className="sr-only">
              Cari barang, barcode, atau referensi
            </label>
            <IconSearch
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
            />
            <input
              id="stock-mutation-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari barang / barcode / ref..."
              className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 pr-3 pl-9 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none md:text-sm dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            />
          </div>
          {exportButton}
        </div>
      </div>

      <ReportState
        loading={isLoading}
        error={apiError}
        isEmpty={!isLoading && stockMutations.length === 0}
        emptyIcon={<IconPackage className="h-16 w-16" />}
      >
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[900px]">
              <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                <tr>
                  <th className="px-4 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Tanggal (WIB)
                  </th>
                  <th className="px-4 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Barcode
                  </th>
                  <th className="px-4 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Nama Barang
                  </th>
                  <th className="px-4 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Gudang
                  </th>
                  <th className="px-4 py-3.5 text-center text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Tipe
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Qty
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {stockMutations.map((mutation: StockMutation) => (
                  <tr
                    key={mutation.id}
                    className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/50"
                  >
                    <td className="px-4 py-3 text-sm whitespace-nowrap text-neutral-700 tabular-nums dark:text-neutral-300">
                      {formatDateTimeWIB(mutation.created_at)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                      {mutation.barcode}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      <div>{mutation.nama_barang}</div>
                      {mutation.referensi && (
                        <div className="mt-0.5 text-xs font-normal text-neutral-500">
                          {mutation.referensi}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-neutral-600 dark:text-neutral-400">
                      {mutation.gudang_nama || '-'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          mutation.tipe === 'ADJUSTMENT'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                            : mutation.type === 'in'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400'
                        }`}
                      >
                        {mutation.tipe === 'ADJUSTMENT'
                          ? `ADJ (${mutation.type === 'in' ? '+' : '-'})`
                          : mutation.type === 'in'
                            ? 'IN'
                            : 'OUT'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
                      {mutation.qty_mutation > 0
                        ? `+${mutation.qty_mutation}`
                        : mutation.qty_mutation}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-neutral-200 bg-neutral-50 font-bold dark:border-neutral-800 dark:bg-neutral-900">
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-3.5 text-sm text-neutral-900 dark:text-neutral-100"
                  >
                    Total Mutasi (Halaman Ini)
                  </td>
                  <td className="px-4 py-3.5 text-center text-sm tabular-nums">
                    <span className="mr-2 text-emerald-600 dark:text-emerald-400">
                      IN: {pageTotalIn}
                    </span>
                    <span className="text-rose-600 dark:text-rose-400">OUT: {pageTotalOut}</span>
                  </td>
                  <td className="px-4 py-3.5 text-right text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                    {pageTotalIn - pageTotalOut > 0
                      ? `+${pageTotalIn - pageTotalOut}`
                      : pageTotalIn - pageTotalOut}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="block divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
            {stockMutations.map((mutation: StockMutation) => (
              <div key={mutation.id} className="flex flex-col gap-0.5 p-3 md:gap-1 md:p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 truncate text-sm leading-tight font-medium text-neutral-900 md:text-base dark:text-neutral-100">
                    {mutation.nama_barang}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-1.5 py-[2px] text-[9px] font-bold tracking-wider uppercase ${
                        mutation.tipe === 'ADJUSTMENT'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                          : mutation.type === 'in'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400'
                      }`}
                    >
                      {mutation.tipe === 'ADJUSTMENT'
                        ? 'ADJ'
                        : mutation.type === 'in'
                          ? 'IN'
                          : 'OUT'}
                    </span>
                    <span className="text-sm font-bold text-neutral-900 tabular-nums md:text-base dark:text-neutral-100">
                      {mutation.qty_mutation > 0
                        ? `+${mutation.qty_mutation}`
                        : mutation.qty_mutation}
                    </span>
                  </div>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-neutral-500 md:text-xs">
                  <span className="font-mono">{mutation.barcode}</span>
                  <span>•</span>
                  <span>{formatDateTimeWIB(mutation.created_at)}</span>
                  {mutation.gudang_nama && mutation.gudang_nama !== '-' && (
                    <>
                      <span>•</span>
                      <span>{mutation.gudang_nama}</span>
                    </>
                  )}
                  {mutation.referensi && (
                    <>
                      <span>•</span>
                      <span className="max-w-[200px] truncate text-neutral-400">
                        {mutation.referensi}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-neutral-200 bg-neutral-50 p-3 font-bold md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="text-xs text-neutral-900 md:text-sm dark:text-neutral-100">
                Total Halaman Ini
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[10px] md:text-xs">
                  <span className="text-emerald-600 dark:text-emerald-400">IN: {pageTotalIn}</span>{' '}
                  • <span className="text-rose-600 dark:text-rose-400">OUT: {pageTotalOut}</span>
                </div>
                <div className="mt-0.5 text-sm font-bold text-neutral-900 md:mt-1 md:text-base dark:text-neutral-100">
                  Net: {pageTotalIn - pageTotalOut}
                </div>
              </div>
            </div>
          </div>
        </div>

        <ReportPagination
          page={page}
          hasMore={hasMore}
          onPageChange={setPage}
          actions={exportButton}
        />
      </ReportState>
    </div>
  );
}
