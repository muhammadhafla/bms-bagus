'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  IconAlertTriangle,
  IconBuildingWarehouse,
  IconChevronRight,
  IconClipboardList,
  IconGitCompare,
  IconPlus,
  IconSearch,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Badge,
  Button,
  EmptyState,
  ModernPagination,
  MultiSelectInput,
  PageLoadingSpinner,
  SelectInput,
  TextInput,
} from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { useAuthStore, useIsAdmin } from '@/lib/auth';
import { useSuppliers } from '@/lib/hooks/useSuppliers';
import { gudangApi } from '@/lib/api/warehouse';
import { supplierInquiryApi } from '@/lib/api/inquiry';
import { queryKeys } from '@/lib/queryKeys';
import { formatDateWIB } from '@/lib/utils';
import { INQUIRY_STATUS_META } from '@/lib/utils/inquiry';
import type { InquiryStatus, SupplierInquiry } from '@/types/inquiry';

const PAGE_LIMIT = 15;

const STATUS_OPTIONS = [
  { value: 'all', label: 'Semua Status' },
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Terkirim' },
  { value: 'quoted', label: 'Dibalas' },
  { value: 'partial', label: 'Sebagian' },
  { value: 'converted', label: 'Selesai' },
  { value: 'cancelled', label: 'Batal' },
];

function InquiryListContent() {
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const hasAnyRole = useAuthStore((s) => s.hasAnyRole);
  const userGudangId = useAuthStore((s) => s.profile?.default_gudang_id ?? null);
  const isAdminOrFinance = isAdmin || hasAnyRole(['finance']);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<InquiryStatus | 'all'>('all');
  const [supplierFilter, setSupplierFilter] = useState<string[]>([]);
  const [gudangFilter, setGudangFilter] = useState<string>('all');

  const effectiveGudangId = isAdminOrFinance ? gudangFilter : userGudangId || 'all';

  const { data: suppliers = [] } = useSuppliers();
  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
    staleTime: 5 * 60 * 1000,
  });
  const gudangs = useMemo(
    () => (Array.isArray(gudangRes?.data) ? gudangRes.data : []),
    [gudangRes],
  );

  const filters = useMemo(
    () => ({
      page,
      limit: PAGE_LIMIT,
      status: statusFilter,
      supplierIds: supplierFilter,
      gudangId: effectiveGudangId,
      search: search.trim() || undefined,
    }),
    [page, statusFilter, supplierFilter, effectiveGudangId, search],
  );

  const { data: listResult, isLoading } = useQuery({
    queryKey: queryKeys.inquiry.list(filters),
    queryFn: async () => {
      const res = await supplierInquiryApi.list(filters);
      if (res.error) throw new Error(res.error.message || 'Gagal memuat daftar inquiry');
      return res.data || { items: [], total: 0 };
    },
  });

  const { data: counts } = useQuery({
    queryKey: queryKeys.inquiry.counts(effectiveGudangId),
    queryFn: async () => {
      const res = await supplierInquiryApi.getStatusCounts(effectiveGudangId);
      return res.data || { draft: 0, sent: 0, quoted: 0, partial: 0, converted: 0, cancelled: 0 };
    },
  });

  const items: SupplierInquiry[] = listResult?.items || [];
  const total = listResult?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  const supplierOptions = useMemo(
    () => [
      { value: '__UMUM__', label: 'Daftar Umum (Tanpa Supplier)' },
      ...suppliers.map((s) => ({ value: s.id, label: s.nama })),
    ],
    [suppliers],
  );

  const gudangOptions = useMemo(
    () => [
      { value: 'all', label: 'Semua Cabang' },
      ...gudangs.map((g) => ({ value: g.id, label: `${g.nama} (${g.kode_gudang})` })),
    ],
    [gudangs],
  );

  const kpis = [
    {
      label: 'Draft',
      value: counts?.draft ?? 0,
      status: 'draft' as const,
      accent: 'text-neutral-700 dark:text-neutral-200',
    },
    {
      label: 'Menunggu Balasan',
      value: counts?.sent ?? 0,
      status: 'sent' as const,
      accent: 'text-sky-700 dark:text-sky-400',
    },
    {
      label: 'Sudah Dibalas',
      value: counts?.quoted ?? 0,
      status: 'quoted' as const,
      accent: 'text-amber-700 dark:text-amber-400',
    },
    {
      label: 'Sebagian / Selesai',
      value: (counts?.partial ?? 0) + (counts?.converted ?? 0),
      status: 'converted' as const,
      accent: 'text-emerald-700 dark:text-emerald-400',
    },
  ];

  return (
    <AmbientLayout>
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-neutral-900 sm:text-2xl dark:text-white">
              <IconClipboardList size={26} className="text-brand-600 dark:text-brand-400" />
              Inquiry Supplier
            </h1>
            <p className="mt-0.5 text-sm text-neutral-500 dark:text-neutral-400">
              Susun permintaan harga, bandingkan penawaran supplier, lalu konversi ke pembelian stok.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/purchasing/inquiry/new?source=low-stock">
              <Button variant="secondary" leftIcon={<IconAlertTriangle size={17} />}>
                Dari Stok Menipis
              </Button>
            </Link>
            <Link href="/purchasing/inquiry/new">
              <Button leftIcon={<IconPlus size={17} />}>Buat Inquiry</Button>
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => {
                setStatusFilter(statusFilter === kpi.status ? 'all' : kpi.status);
                setPage(1);
              }}
              className={`rounded-2xl border p-4 text-left transition-all hover:shadow-sm ${
                statusFilter === kpi.status
                  ? 'border-brand-500 bg-brand-50/50 dark:border-brand-500 dark:bg-brand-950/30'
                  : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'
              }`}
            >
              <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {kpi.label}
              </div>
              <div className={`mt-1 text-2xl font-bold ${kpi.accent}`}>{kpi.value}</div>
            </button>
          ))}
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5 sm:grid-cols-2 lg:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-900">
          <TextInput
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nomor inquiry / catatan..."
            icon={<IconSearch size={16} />}
          />
          <SelectInput
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter((val as InquiryStatus | 'all') || 'all');
              setPage(1);
            }}
            options={STATUS_OPTIONS}
          />
          <MultiSelectInput
            values={supplierFilter}
            onChange={(vals) => {
              setSupplierFilter(vals);
              setPage(1);
            }}
            options={supplierOptions}
            placeholder="Filter supplier..."
          />
          {isAdminOrFinance ? (
            <SelectInput
              value={gudangFilter}
              onChange={(val) => {
                setGudangFilter(val || 'all');
                setPage(1);
              }}
              options={gudangOptions}
            />
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
              <IconBuildingWarehouse size={16} />
              <span className="truncate">
                {gudangs.find((g) => g.id === userGudangId)?.nama || 'Cabang Tugas Anda'}
              </span>
            </div>
          )}
        </div>

        {/* Content */}
        {isLoading ? (
          <PageLoadingSpinner fullPage={false} message="Memuat daftar inquiry..." />
        ) : items.length === 0 ? (
          <EmptyState
            illustration={<IconClipboardList size={36} className="text-neutral-400" />}
            title="Belum ada daftar inquiry"
            description="Mulai dari barang stok menipis atau buat permintaan harga baru ke supplier."
            action={{
              label: 'Tarik dari Stok Menipis',
              href: '/purchasing/inquiry/new?source=low-stock',
            }}
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white md:block dark:border-neutral-800 dark:bg-neutral-900">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold tracking-wide text-neutral-600 uppercase dark:border-neutral-800 dark:bg-neutral-800/60 dark:text-neutral-300">
                    <th className="px-4 py-3">No. Inquiry</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Cabang Tujuan</th>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3 text-center">Item</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {items.map((inq) => {
                    const meta = INQUIRY_STATUS_META[inq.status];
                    const isGroup = (inq.group_size ?? 1) > 1;
                    return (
                      <tr
                        key={inq.id}
                        onClick={() => router.push(`/purchasing/inquiry/${inq.id}`)}
                        className="cursor-pointer transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono text-xs font-bold text-neutral-900 dark:text-white">
                            {inq.nomor_inquiry}
                          </div>
                          {isGroup && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                              <IconGitCompare size={11} /> Banding {inq.group_size} supplier
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {inq.supplier ? (
                            <div>
                              <div className="font-medium text-neutral-900 dark:text-white">
                                {inq.supplier.nama}
                              </div>
                              {inq.supplier.kontak && (
                                <div className="text-xs text-neutral-500">{inq.supplier.kontak}</div>
                              )}
                            </div>
                          ) : (
                            <Badge variant="default" size="sm">
                              Daftar Umum
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-300">
                          {inq.gudang?.nama || '-'}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-300">
                          {formatDateWIB(inq.tanggal, {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="px-4 py-3 text-center font-semibold text-neutral-900 dark:text-white">
                          {inq.item_count ?? 0}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={meta.variant} size="sm">
                            {meta.label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-400">
                            {isGroup ? 'Bandingkan' : 'Buka'} <IconChevronRight size={15} />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-2.5 md:hidden">
              {items.map((inq) => {
                const meta = INQUIRY_STATUS_META[inq.status];
                const isGroup = (inq.group_size ?? 1) > 1;
                return (
                  <button
                    key={inq.id}
                    type="button"
                    onClick={() => router.push(`/purchasing/inquiry/${inq.id}`)}
                    className="w-full rounded-2xl border border-neutral-200 bg-white p-4 text-left transition-colors active:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold text-neutral-900 dark:text-white">
                          {inq.nomor_inquiry}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                          {inq.supplier?.nama || 'Daftar Umum'}
                        </div>
                      </div>
                      <Badge variant={meta.variant} size="sm">
                        {meta.label}
                      </Badge>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                      <span>{inq.item_count ?? 0} item</span>
                      <span>
                        {formatDateWIB(inq.tanggal, {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      {inq.gudang?.nama && <span>{inq.gudang.nama}</span>}
                      {isGroup && (
                        <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400">
                          <IconGitCompare size={12} /> {inq.group_size} supplier
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {totalPages > 1 && (
              <ModernPagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                total={total}
                limit={PAGE_LIMIT}
              />
            )}
          </>
        )}
      </div>
    </AmbientLayout>
  );
}

export default function InquiryListPage() {
  return (
    <RoleGuard roles={['kepala_gudang', 'kepala_cabang', 'finance']}>
      <Suspense fallback={<PageLoadingSpinner message="Memuat Inquiry Supplier..." />}>
        <InquiryListContent />
      </Suspense>
    </RoleGuard>
  );
}
