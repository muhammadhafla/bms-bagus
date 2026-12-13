'use client';

import React from 'react';
import Link from 'next/link';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconPackageOff,
  IconPercentage,
  IconRotateClockwise2,
  IconArrowRight,
  IconAlertCircle,
} from '@tabler/icons-react';
import type { DashboardAlerts, DashboardKpi } from '@/lib/api/analytics';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';
import { formatCurrency } from '@/lib/utils';

interface ActionableInsightsBannerProps {
  alerts?: DashboardAlerts;
  kpi?: DashboardKpi;
  thresholds: AnalyticsThresholds;
  isLoading: boolean;
  onNavigateTab: (tab: string) => void;
  onScrollToVelocity?: () => void;
}

export function ActionableInsightsBanner({
  alerts,
  kpi,
  thresholds,
  isLoading,
  onNavigateTab,
  onScrollToVelocity,
}: ActionableInsightsBannerProps) {
  if (isLoading) {
    return (
      <div className="h-20 animate-pulse rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900" />
    );
  }

  if (!alerts) return null;

  const criticalSkus = (alerts.critical_stock_candidates || []).filter(
    (s) => s.days_of_supply !== null && s.days_of_supply < thresholds.criticalStockDays,
  );
  const dailyRiskRevenue = criticalSkus.reduce((acc, s) => acc + Number(s.daily_revenue || 0), 0);

  const zeroCostLowMargin = (alerts.low_margin_skus || []).filter((s) => s.has_zero_cost);
  const genuineLowMargin = (alerts.low_margin_skus || []).filter(
    (s) => !s.has_zero_cost && s.margin_pct < thresholds.lowMarginPct,
  );
  const lossSkusCount = genuineLowMargin.filter((s) => s.margin_pct <= 0).length;

  const deadStockCount = alerts.dead_stock_count || 0;
  const deadStockCapital = alerts.dead_stock_capital || 0;
  const zeroCostStockCount = alerts.zero_cost_stock_count || 0;

  const returnRatePct = kpi?.return_rate_pct || 0;
  const hasHighReturn = returnRatePct > thresholds.returnRateWarningPct && (kpi?.return_count || 0) > 0;

  const cards: {
    id: string;
    tone: 'rose' | 'amber' | 'orange';
    icon: React.ReactNode;
    title: string;
    description: string;
    action: React.ReactNode;
  }[] = [];

  if (criticalSkus.length > 0) {
    cards.push({
      id: 'critical-stock',
      tone: 'rose',
      icon: <IconAlertTriangle size={18} stroke={2} />,
      title: `${criticalSkus.length} Produk Terlaris Stok Kritis (< ${thresholds.criticalStockDays} hr)`,
      description: `Potensi omzet berisiko ~${formatCurrency(dailyRiskRevenue)}/hari jika kehabisan stok.`,
      action: onScrollToVelocity ? (
        <button
          type="button"
          onClick={onScrollToVelocity}
          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline dark:text-rose-300"
        >
          Lihat &amp; Restock <IconArrowRight size={14} />
        </button>
      ) : (
        <Link
          href="/purchasing"
          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline dark:text-rose-300"
        >
          Buat Pembelian <IconArrowRight size={14} />
        </Link>
      ),
    });
  }

  if (deadStockCount > 0) {
    cards.push({
      id: 'dead-stock',
      tone: 'amber',
      icon: <IconPackageOff size={18} stroke={2} />,
      title: `${deadStockCount.toLocaleString('id-ID')} SKU Dead Stock (0 Terjual)`,
      description: `Modal tertahan sebesar ${formatCurrency(deadStockCapital)} belum berputar pada periode ini.`,
      action: (
        <Link
          href="/inventory/promo/new"
          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:underline dark:text-amber-300"
        >
          Buat Promo Cuci Gudang <IconArrowRight size={14} />
        </Link>
      ),
    });
  }

  if (genuineLowMargin.length > 0 || zeroCostLowMargin.length > 0 || zeroCostStockCount > 0) {
    const parts: string[] = [];
    if (genuineLowMargin.length > 0) {
      parts.push(
        `${genuineLowMargin.length} SKU margin < ${thresholds.lowMarginPct}%${lossSkusCount > 0 ? ` (${lossSkusCount} rugi)` : ''}`,
      );
    }
    const zeroCount = Math.max(zeroCostLowMargin.length, zeroCostStockCount);
    if (zeroCount > 0) {
      parts.push(`${zeroCount} SKU HPP belum diisi (Rp 0)`);
    }
    cards.push({
      id: 'margin-audit',
      tone: lossSkusCount > 0 ? 'rose' : 'orange',
      icon: <IconPercentage size={18} stroke={2} />,
      title: 'Anomali Margin & HPP',
      description: parts.join(' • '),
      action: (
        <button
          type="button"
          onClick={() => onNavigateTab('profit')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-orange-800 hover:underline dark:text-orange-300"
        >
          Audit Profit <IconArrowRight size={14} />
        </button>
      ),
    });
  }

  if (hasHighReturn) {
    cards.push({
      id: 'high-return',
      tone: 'rose',
      icon: <IconRotateClockwise2 size={18} stroke={2} />,
      title: `Return Rate Tinggi (${returnRatePct.toFixed(2)}% > ${thresholds.returnRateWarningPct}%)`,
      description: alerts.top_return_reason
        ? `Alasan terbanyak: "${alerts.top_return_reason}" (${alerts.top_return_reason_count}x).`
        : 'Tinjau penyebab retur untuk menekan kebocoran omzet.',
      action: (
        <button
          type="button"
          onClick={() => onNavigateTab('returns')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline dark:text-rose-300"
        >
          Analisis Retur <IconArrowRight size={14} />
        </button>
      ),
    });
  }

  if (cards.length === 0) {
    return (
      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
        <IconCircleCheck size={18} stroke={2} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          Semua indikator utama dalam batas aman sesuai ambang aktif (Stok kritis &lt;{' '}
          {thresholds.criticalStockDays} hr, Margin &ge; {thresholds.lowMarginPct}%, Retur &le;{' '}
          {thresholds.returnRateWarningPct}%).
        </span>
      </div>
    );
  }

  const toneStyles: Record<'rose' | 'amber' | 'orange', string> = {
    rose: 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-100',
    amber:
      'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100',
    orange:
      'border-orange-200 bg-orange-50/70 text-orange-900 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-100',
  };

  const iconTone: Record<'rose' | 'amber' | 'orange', string> = {
    rose: 'bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-300',
    amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
    orange: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300',
  };

  return (
    <section aria-label="Perlu Perhatian Hari Ini" className="space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-neutral-700 uppercase dark:text-neutral-300">
        <IconAlertCircle size={15} stroke={2} className="text-amber-500" />
        <span>Perlu Perhatian ({cards.length})</span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {cards.map((card) => (
          <div
            key={card.id}
            className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${toneStyles[card.tone]}`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconTone[card.tone]}`}
              >
                {card.icon}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold leading-snug md:text-sm">{card.title}</h4>
                <p className="mt-0.5 text-[11px] leading-relaxed opacity-85 md:text-xs">
                  {card.description}
                </p>
                <div className="mt-1.5">{card.action}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
