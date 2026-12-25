'use client';

import React from 'react';
import {
  IconAlertTriangle,
  IconCalendarOff,
  IconPackageExport,
  IconGift,
  IconZoomQuestion,
  IconDots,
  IconClock,
  IconCircleCheck,
  IconX,
} from '@tabler/icons-react';
import { Badge } from '@/components/ui/Badge';
import { StatusPengeluaranGudang, TipePengeluaranGudang } from '@/types/warehouse';

export type BadgeVariant = 'danger' | 'warning' | 'info' | 'success' | 'default';
type IconComponent = React.ComponentType<{ size?: number; stroke?: number; className?: string }>;

export interface OutboundTipeConfig {
  value: TipePengeluaranGudang;
  label: string;
  shortLabel: string;
  description: string;
  variant: BadgeVariant;
  icon: IconComponent;
  chipActiveClass: string;
}

export const OUTBOUND_TIPE_CONFIG: Record<TipePengeluaranGudang, OutboundTipeConfig> = {
  RUSAK: {
    value: 'RUSAK',
    label: 'Rusak / Pecah',
    shortLabel: 'Rusak / Pecah',
    description: 'Barang cacat fisik, bocor, atau pecah',
    variant: 'danger',
    icon: IconAlertTriangle,
    chipActiveClass:
      'border-rose-500 bg-rose-50 text-rose-700 ring-1 ring-rose-500/30 dark:border-rose-500/70 dark:bg-rose-950/40 dark:text-rose-300',
  },
  KADALUARSA: {
    value: 'KADALUARSA',
    label: 'Kadaluarsa',
    shortLabel: 'Kadaluarsa',
    description: 'Melewati tanggal expired / tidak layak jual',
    variant: 'warning',
    icon: IconCalendarOff,
    chipActiveClass:
      'border-amber-500 bg-amber-50 text-amber-800 ring-1 ring-amber-500/30 dark:border-amber-500/70 dark:bg-amber-950/40 dark:text-amber-300',
  },
  PEMAKAIAN_SENDIRI: {
    value: 'PEMAKAIAN_SENDIRI',
    label: 'Pemakaian Internal',
    shortLabel: 'Internal',
    description: 'Dipakai untuk operasional toko / gudang',
    variant: 'info',
    icon: IconPackageExport,
    chipActiveClass:
      'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/30 dark:border-indigo-500/70 dark:bg-indigo-950/40 dark:text-indigo-300',
  },
  SAMPEL_PROMOSI: {
    value: 'SAMPEL_PROMOSI',
    label: 'Sampel Promosi',
    shortLabel: 'Sampel',
    description: 'Tester produk, display, atau giveaway',
    variant: 'info',
    icon: IconGift,
    chipActiveClass:
      'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/30 dark:border-indigo-500/70 dark:bg-indigo-950/40 dark:text-indigo-300',
  },
  SELISIH_HILANG: {
    value: 'SELISIH_HILANG',
    label: 'Selisih Hilang',
    shortLabel: 'Hilang / Susut',
    description: 'Barang hilang, susut, atau tidak ditemukan',
    variant: 'danger',
    icon: IconZoomQuestion,
    chipActiveClass:
      'border-rose-500 bg-rose-50 text-rose-700 ring-1 ring-rose-500/30 dark:border-rose-500/70 dark:bg-rose-950/40 dark:text-rose-300',
  },
  LAINNYA: {
    value: 'LAINNYA',
    label: 'Lainnya',
    shortLabel: 'Lainnya',
    description: 'Pengeluaran khusus non-penjualan lainnya',
    variant: 'default',
    icon: IconDots,
    chipActiveClass:
      'border-neutral-600 bg-neutral-100 text-neutral-900 ring-1 ring-neutral-500/30 dark:border-neutral-400 dark:bg-neutral-800 dark:text-white',
  },
};

export const OUTBOUND_TIPE_LIST: OutboundTipeConfig[] = [
  OUTBOUND_TIPE_CONFIG.RUSAK,
  OUTBOUND_TIPE_CONFIG.KADALUARSA,
  OUTBOUND_TIPE_CONFIG.PEMAKAIAN_SENDIRI,
  OUTBOUND_TIPE_CONFIG.SAMPEL_PROMOSI,
  OUTBOUND_TIPE_CONFIG.SELISIH_HILANG,
  OUTBOUND_TIPE_CONFIG.LAINNYA,
];

export const OUTBOUND_STATUS_CONFIG: Record<
  StatusPengeluaranGudang,
  { label: string; shortLabel: string; variant: BadgeVariant; icon: IconComponent }
> = {
  DRAFT: {
    label: 'Menunggu Persetujuan',
    shortLabel: 'Menunggu',
    variant: 'warning',
    icon: IconClock,
  },
  APPROVED: {
    label: 'Disetujui',
    shortLabel: 'Disetujui',
    variant: 'success',
    icon: IconCircleCheck,
  },
  REJECTED: {
    label: 'Ditolak',
    shortLabel: 'Ditolak',
    variant: 'danger',
    icon: IconX,
  },
};

export const QUICK_REJECT_REASONS: string[] = [
  'Barang masih layak pakai',
  'Qty fisik tidak sesuai',
  'Salah lokasi gudang',
  'Perlu verifikasi fisik / foto ulang',
];

export function getOutboundTipeLabel(tipe: TipePengeluaranGudang | string): string {
  return OUTBOUND_TIPE_CONFIG[tipe as TipePengeluaranGudang]?.label ?? tipe.replace(/_/g, ' ');
}

export function getOutboundStatusLabel(status: StatusPengeluaranGudang | string): string {
  return OUTBOUND_STATUS_CONFIG[status as StatusPengeluaranGudang]?.label ?? status;
}

export function renderOutboundTipeBadge(tipe: TipePengeluaranGudang) {
  const conf = OUTBOUND_TIPE_CONFIG[tipe] ?? OUTBOUND_TIPE_CONFIG.LAINNYA;
  const Icon = conf.icon;
  return (
    <Badge variant={conf.variant} size="sm" className="inline-flex items-center gap-1 whitespace-nowrap">
      <Icon size={12} stroke={2} aria-hidden="true" />
      <span>{conf.label}</span>
    </Badge>
  );
}

export function renderOutboundStatusBadge(status: StatusPengeluaranGudang) {
  const conf = OUTBOUND_STATUS_CONFIG[status] ?? {
    label: status,
    shortLabel: status,
    variant: 'default' as const,
    icon: IconClock,
  };
  const Icon = conf.icon;
  return (
    <Badge variant={conf.variant} size="sm" className="inline-flex items-center gap-1 whitespace-nowrap">
      <Icon size={12} stroke={2} aria-hidden="true" />
      <span>{conf.label}</span>
    </Badge>
  );
}
