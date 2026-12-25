'use client';

import React from 'react';
import { IconCheck, IconBuildingWarehouse } from '@tabler/icons-react';
import { ResponsivePanel } from '@/components/ui/ResponsivePanel';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Gudang, TipePengeluaranGudang } from '@/types/warehouse';
import { OutboundDatePreset, OutboundTabStatus } from '../_hooks/useWarehouseOutbounds';
import { OUTBOUND_TIPE_LIST } from './OutboundStatusBadge';

interface OutboundFilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: OutboundTabStatus;
  onTabChange: (tab: OutboundTabStatus) => void;
  isRestrictedBranchUser: boolean;
  userAssignedWarehouse: Gudang | null;
  warehouses: Gudang[];
  selectedGudangId: string;
  onSelectGudang: (val: string) => void;
  selectedTipe: TipePengeluaranGudang | '';
  onSelectTipe: (val: TipePengeluaranGudang | '') => void;
  dateFilterPreset: OutboundDatePreset;
  onApplyDatePreset: (preset: Exclude<OutboundDatePreset, 'custom'>) => void;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  onResetFilters: () => void;
  onApply: () => void;
}

const STATUS_OPTIONS: Array<{ id: OutboundTabStatus; label: string }> = [
  { id: 'ALL', label: 'Semua Status' },
  { id: 'DRAFT', label: 'Menunggu Persetujuan' },
  { id: 'APPROVED', label: 'Disetujui' },
  { id: 'REJECTED', label: 'Ditolak' },
];

const DATE_PRESETS: Array<{ id: Exclude<OutboundDatePreset, 'custom'>; label: string }> = [
  { id: 'all', label: 'Semua Waktu' },
  { id: 'today', label: 'Hari Ini' },
  { id: '7days', label: '7 Hari Terakhir' },
  { id: '30days', label: '30 Hari Terakhir' },
];

export function OutboundFilterPanel({
  isOpen,
  onClose,
  activeTab,
  onTabChange,
  isRestrictedBranchUser,
  userAssignedWarehouse,
  warehouses,
  selectedGudangId,
  onSelectGudang,
  selectedTipe,
  onSelectTipe,
  dateFilterPreset,
  onApplyDatePreset,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  onResetFilters,
  onApply,
}: OutboundFilterPanelProps) {
  return (
    <ResponsivePanel
      isOpen={isOpen}
      onClose={onClose}
      title="Filter Pengeluaran Gudang"
      footer={
        <div className="flex items-center justify-between gap-2">
          <Button variant="subtle" size="sm" onClick={onResetFilters}>
            Reset Filter
          </Button>
          <Button variant="primary" size="sm" onClick={onApply}>
            Terapkan Filter
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Status */}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
            Status Dokumen
          </span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {STATUS_OPTIONS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onTabChange(st.id)}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  activeTab === st.id
                    ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-500/60 dark:bg-brand-900/20 dark:text-brand-300'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                <span className="text-xs font-medium sm:text-sm">{st.label}</span>
                {activeTab === st.id && <IconCheck size={16} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>

        {/* Gudang */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor="outbound-filter-panel-gudang"
            className="text-sm font-semibold text-neutral-800 dark:text-neutral-200"
          >
            Lokasi Gudang
          </label>
          {isRestrictedBranchUser ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
              <IconBuildingWarehouse
                size={18}
                className="shrink-0 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              <div>
                <div className="font-bold">
                  {userAssignedWarehouse?.nama || 'Cabang Tugas'}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Data otomatis dibatasi hanya untuk gudang tugas Anda.
                </div>
              </div>
            </div>
          ) : (
            <select
              id="outbound-filter-panel-gudang"
              value={selectedGudangId}
              onChange={(e) => onSelectGudang(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs font-medium text-neutral-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 sm:text-sm dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <option value="">Semua Gudang</option>
              {warehouses.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nama} ({g.kode_gudang})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Kategori */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor="outbound-filter-panel-tipe"
            className="text-sm font-semibold text-neutral-800 dark:text-neutral-200"
          >
            Kategori Pengeluaran
          </label>
          <select
            id="outbound-filter-panel-tipe"
            value={selectedTipe}
            onChange={(e) => onSelectTipe(e.target.value as TipePengeluaranGudang | '')}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs font-medium text-neutral-800 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 sm:text-sm dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
          >
            <option value="">Semua Kategori</option>
            {OUTBOUND_TIPE_LIST.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Date Range */}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
            Rentang Tanggal Dokumen
          </span>
          <div className="grid grid-cols-2 gap-2">
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyDatePreset(preset.id)}
                className={`rounded-xl border px-3 py-2 text-center text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  dateFilterPreset === preset.id
                    ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-500/60 dark:bg-brand-900/20 dark:text-brand-300'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="outbound-filter-start-date"
                className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400"
              >
                Dari Tanggal
              </label>
              <DateInput
                id="outbound-filter-start-date"
                value={startDate}
                onChange={onStartDateChange}
              />
            </div>
            <div>
              <label
                htmlFor="outbound-filter-end-date"
                className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-400"
              >
                Sampai Tanggal
              </label>
              <DateInput
                id="outbound-filter-end-date"
                value={endDate}
                onChange={onEndDateChange}
              />
            </div>
          </div>
        </div>
      </div>
    </ResponsivePanel>
  );
}
