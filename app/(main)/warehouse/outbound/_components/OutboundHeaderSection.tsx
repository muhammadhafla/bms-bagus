'use client';

import React from 'react';
import {
  IconTrashX,
  IconPlus,
  IconSearch,
  IconX,
  IconBuildingWarehouse,
  IconChevronDown,
  IconList,
  IconClock,
  IconCheck,
  IconCategory,
  IconCalendar,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/Button';
import { FilterButton } from '@/components/ui/FilterButton';
import { Tabs } from '@/components/ui/Tabs';
import { Gudang, TipePengeluaranGudang } from '@/types/warehouse';
import { OutboundTabStatus } from '../_hooks/useWarehouseOutbounds';
import { OUTBOUND_TIPE_LIST, getOutboundTipeLabel } from './OutboundStatusBadge';

interface OutboundHeaderSectionProps {
  isSupervisorOrAdmin: boolean;
  onOpenCreate: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  search: string;
  onSearchChange: (val: string) => void;
  isRestrictedBranchUser: boolean;
  userAssignedWarehouse: Gudang | null;
  warehouses: Gudang[];
  selectedGudangId: string;
  onSelectGudang: (val: string) => void;
  selectedWarehouseObj?: Gudang;
  selectedTipe: TipePengeluaranGudang | '';
  onSelectTipe: (val: TipePengeluaranGudang | '') => void;
  activeTab: OutboundTabStatus;
  onTabChange: (tab: OutboundTabStatus) => void;
  counts?: { ALL: number; DRAFT: number; APPROVED: number; REJECTED: number };
  startDate: string;
  endDate: string;
  onClearDates: () => void;
  activeFilterCount: number;
  onOpenFilter: () => void;
  onResetFilters: () => void;
}

export function OutboundHeaderSection({
  isSupervisorOrAdmin,
  onOpenCreate,
  searchInputRef,
  search,
  onSearchChange,
  isRestrictedBranchUser,
  userAssignedWarehouse,
  warehouses,
  selectedGudangId,
  onSelectGudang,
  selectedWarehouseObj,
  selectedTipe,
  onSelectTipe,
  activeTab,
  onTabChange,
  counts,
  startDate,
  endDate,
  onClearDates,
  activeFilterCount,
  onOpenFilter,
  onResetFilters,
}: OutboundHeaderSectionProps) {
  const hasDateFilter = Boolean(startDate || endDate);

  return (
    <div className="flex flex-col gap-3">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="animate-fade-in-up flex items-center gap-3 lg:gap-4">
          <IconTrashX
            className="h-6 w-6 shrink-0 text-rose-600 lg:h-8 lg:w-8 dark:text-rose-400"
            stroke={1.5}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
              Pengeluaran Khusus &amp; Waste
            </h1>
            <p className="mt-0.5 hidden text-xs font-medium text-neutral-500 md:block lg:mt-1 lg:text-sm dark:text-neutral-400">
              Pencatatan barang rusak, kadaluarsa, sampel promosi, dan pemakaian internal dengan alur verifikasi.
            </p>
          </div>
        </div>

        <div className="animate-fade-in-up shrink-0">
          <Button
            variant="primary"
            size="md"
            leftIcon={<IconPlus className="h-4 w-4" aria-hidden="true" />}
            onClick={onOpenCreate}
            className="w-full whitespace-nowrap sm:w-auto"
          >
            {isSupervisorOrAdmin ? 'Catat Pengeluaran' : 'Ajukan Pengeluaran'}
          </Button>
        </div>
      </div>

      {/* Unified Search & Filter Toolbar */}
      <div
        className="animate-fade-in-up flex flex-col gap-2 sm:flex-row sm:items-center"
        style={{ animationDelay: '40ms' }}
      >
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1">
            <IconSearch
              size={18}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Cari nomor dokumen... (Ctrl+K)"
              aria-label="Cari nomor dokumen pengeluaran"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="focus:border-brand-500 focus:ring-brand-500/20 h-10 w-full rounded-xl border border-neutral-200/80 bg-white pr-9 pl-9 text-sm shadow-sm transition-all focus:ring-2 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Hapus teks pencarian"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
              >
                <IconX size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="sm:hidden">
            <FilterButton onClick={onOpenFilter} activeCount={activeFilterCount} />
          </div>
        </div>

        {/* Desktop inline selects */}
        <div className="hidden items-center gap-2 sm:flex">
          {isRestrictedBranchUser ? (
            <div
              className="flex h-10 items-center gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50 px-3 text-xs font-semibold text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300"
              title="Gudang terkunci sesuai penugasan akun Anda"
            >
              <IconBuildingWarehouse
                size={15}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              <span className="max-w-[160px] truncate">
                {userAssignedWarehouse?.nama || 'Cabang Tugas'}
              </span>
            </div>
          ) : (
            <div className="relative">
              <IconBuildingWarehouse
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <select
                aria-label="Filter lokasi gudang"
                value={selectedGudangId}
                onChange={(e) => onSelectGudang(e.target.value)}
                className="focus:border-brand-500 focus:ring-brand-500/20 h-10 appearance-none rounded-xl border border-neutral-200/80 bg-white pr-8 pl-9 text-xs font-medium text-neutral-800 shadow-sm transition-all focus:ring-2 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
              >
                <option value="">Semua Gudang</option>
                {warehouses.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nama} ({g.kode_gudang})
                  </option>
                ))}
              </select>
              <IconChevronDown
                size={14}
                className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
            </div>
          )}

          <div className="relative">
            <IconCategory
              size={15}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <select
              aria-label="Filter kategori pengeluaran"
              value={selectedTipe}
              onChange={(e) => onSelectTipe(e.target.value as TipePengeluaranGudang | '')}
              className="focus:border-brand-500 focus:ring-brand-500/20 h-10 appearance-none rounded-xl border border-neutral-200/80 bg-white pr-8 pl-9 text-xs font-medium text-neutral-800 shadow-sm transition-all focus:ring-2 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <option value="">Semua Kategori</option>
              {OUTBOUND_TIPE_LIST.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <IconChevronDown
              size={14}
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
          </div>

          <FilterButton
            onClick={onOpenFilter}
            activeCount={hasDateFilter ? 1 : 0}
          />
        </div>
      </div>

      {/* Active filter chips */}
      {activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-neutral-500 dark:text-neutral-400">Filter aktif:</span>
          {!isRestrictedBranchUser && selectedWarehouseObj && (
            <button
              type="button"
              onClick={() => onSelectGudang('')}
              className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <IconBuildingWarehouse size={12} aria-hidden="true" />
              <span>{selectedWarehouseObj.nama}</span>
              <IconX size={12} className="text-neutral-400" aria-hidden="true" />
            </button>
          )}
          {selectedTipe && (
            <button
              type="button"
              onClick={() => onSelectTipe('')}
              className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <span>Kategori: {getOutboundTipeLabel(selectedTipe)}</span>
              <IconX size={12} className="text-neutral-400" aria-hidden="true" />
            </button>
          )}
          {hasDateFilter && (
            <button
              type="button"
              onClick={onClearDates}
              className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <IconCalendar size={12} aria-hidden="true" />
              <span>
                {startDate || '...'} – {endDate || '...'}
              </span>
              <IconX size={12} className="text-neutral-400" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onResetFilters}
            className="text-brand-600 hover:text-brand-700 dark:text-brand-400 ml-1 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
          >
            Reset semua
          </button>
        </div>
      )}

      {/* Status Tabs with Counts */}
      <Tabs
        activeId={activeTab}
        onChange={(tab) => onTabChange(tab as OutboundTabStatus)}
        items={[
          {
            id: 'ALL',
            label: 'Semua',
            icon: <IconList className="h-4 w-4" aria-hidden="true" />,
            count: counts?.ALL,
          },
          {
            id: 'DRAFT',
            label: 'Menunggu Persetujuan',
            icon: <IconClock className="h-4 w-4" aria-hidden="true" />,
            count: counts?.DRAFT,
          },
          {
            id: 'APPROVED',
            label: 'Disetujui',
            icon: <IconCheck className="h-4 w-4" aria-hidden="true" />,
            count: counts?.APPROVED,
          },
          {
            id: 'REJECTED',
            label: 'Ditolak',
            icon: <IconX className="h-4 w-4" aria-hidden="true" />,
            count: counts?.REJECTED,
          },
        ]}
      />
    </div>
  );
}
