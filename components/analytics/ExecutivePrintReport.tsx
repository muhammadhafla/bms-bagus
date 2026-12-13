'use client';

import React from 'react';
import type { DashboardSummary } from '@/lib/api/analytics';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';
import { calculateDeltaPct, formatDeltaBadgeText } from '@/lib/analytics/summaryFormatter';
import { formatCurrency } from '@/lib/utils';

interface ExecutivePrintReportProps {
  summary?: DashboardSummary;
  startDate: string;
  endDate: string;
  gudangLabel?: string;
  thresholds: AnalyticsThresholds;
}

export function ExecutivePrintReport({
  summary,
  startDate,
  endDate,
  gudangLabel,
  thresholds,
}: ExecutivePrintReportProps) {
  if (!summary) return null;

  const kpi = summary.kpi;
  const prev = summary.previous_kpi;
  const periodLabel =
    startDate && endDate
      ? `${startDate} s/d ${endDate}`
      : startDate
        ? `Mulai ${startDate}`
        : endDate
          ? `Sampai ${endDate}`
          : 'Semua Waktu';

  const totalCash = Number(summary.payments?.total_cash || 0);
  const totalQris = Number(summary.payments?.total_qris || 0);
  const totalPay = totalCash + totalQris;
  const cashPct = totalPay > 0 ? ((totalCash / totalPay) * 100).toFixed(1) : '0.0';
  const qrisPct = totalPay > 0 ? ((totalQris / totalPay) * 100).toFixed(1) : '0.0';

  const criticalSkus = (summary.alerts?.critical_stock_candidates || []).filter(
    (item) => item.days_of_supply !== null && item.days_of_supply < thresholds.criticalStockDays,
  );

  return (
    <div className="hidden bg-white p-6 text-neutral-900 print:block">
      {/* Header */}
      <div className="mb-4 flex items-start justify-between border-b-2 border-neutral-900 pb-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight">
            EXECUTIVE ANALYTICS BRIEF
          </h1>
          <p className="text-xs text-neutral-600">
            Periode: <strong>{periodLabel}</strong> &bull; Cabang:{' '}
            <strong>{gudangLabel || 'Semua Gudang / Toko'}</strong>
          </p>
        </div>
        <div className="text-right text-xs text-neutral-500">
          <div>Dicetak pada: {new Date().toLocaleDateString('id-ID')}</div>
          <div>BMS Inventory &amp; POS</div>
        </div>
      </div>

      {/* Waterfall KPI Summary */}
      <div className="mb-4">
        <h2 className="mb-1.5 text-xs font-bold tracking-wider text-neutral-700 uppercase">
          Ringkasan Performa Keuangan &amp; Operasional
        </h2>
        <table className="w-full border-collapse border border-neutral-300 text-xs">
          <thead className="bg-neutral-100">
            <tr>
              <th className="border border-neutral-300 px-2.5 py-1.5 text-left">Metrik</th>
              <th className="border border-neutral-300 px-2.5 py-1.5 text-right">Nilai</th>
              <th className="border border-neutral-300 px-2.5 py-1.5 text-right">vs Periode Lalu</th>
              <th className="border border-neutral-300 px-2.5 py-1.5 text-left">Catatan</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <tr>
              <td className="border border-neutral-300 px-2.5 py-1 font-medium">Penjualan Kotor</td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right">
                {formatCurrency(kpi?.gross_sales || 0)}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right">
                {formatDeltaBadgeText(calculateDeltaPct(kpi?.gross_sales, prev?.gross_sales)) || '-'}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-neutral-600">
                {(kpi?.transaction_count || 0).toLocaleString('id-ID')} transaksi
              </td>
            </tr>
            <tr>
              <td className="border border-neutral-300 px-2.5 py-1 font-medium">Retur Penjualan</td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right">
                -{formatCurrency(kpi?.return_value || 0)}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right">
                {formatDeltaBadgeText(calculateDeltaPct(kpi?.return_value, prev?.return_value)) || '-'}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-neutral-600">
                {(kpi?.return_rate_pct || 0).toFixed(2)}% dari penjualan kotor
              </td>
            </tr>
            <tr>
              <td className="border border-neutral-300 px-2.5 py-1 font-bold">
                Omzet Bersih (Net Sales)
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right font-bold">
                {formatCurrency(kpi?.net_sales || 0)}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right font-semibold">
                {formatDeltaBadgeText(calculateDeltaPct(kpi?.net_sales, prev?.net_sales)) || '-'}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-neutral-600">
                ATV: {formatCurrency(kpi?.avg_transaction_value || 0)} | IPT:{' '}
                {kpi?.items_per_ticket || 0}
              </td>
            </tr>
            <tr>
              <td className="border border-neutral-300 px-2.5 py-1 font-bold">Laba Kotor</td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right font-bold">
                {formatCurrency(kpi?.gross_profit || 0)}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right">
                {formatDeltaBadgeText(calculateDeltaPct(kpi?.gross_profit, prev?.gross_profit)) || '-'}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-neutral-600">
                Margin {(kpi?.gross_margin_pct || 0).toFixed(1)}%
              </td>
            </tr>
            <tr>
              <td className="border border-neutral-300 px-2.5 py-1 font-medium">
                Biaya Operasional
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right">
                -{formatCurrency(kpi?.operational_expense || 0)}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1 text-right">-</td>
              <td className="border border-neutral-300 px-2.5 py-1 text-neutral-600">
                Tidak termasuk slip gaji bulanan
              </td>
            </tr>
            <tr className="bg-neutral-50">
              <td className="border border-neutral-300 px-2.5 py-1.5 font-extrabold">
                Estimasi Laba Operasional
              </td>
              <td className="border border-neutral-300 px-2.5 py-1.5 text-right font-extrabold">
                {formatCurrency(kpi?.net_operating_profit || 0)}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1.5 text-right font-bold">
                {formatDeltaBadgeText(
                  calculateDeltaPct(kpi?.net_operating_profit, prev?.net_operating_profit),
                ) || '-'}
              </td>
              <td className="border border-neutral-300 px-2.5 py-1.5 text-neutral-600">
                Net Margin {(kpi?.net_operating_margin_pct || 0).toFixed(1)}%
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 2 Column: Payment & Top Categories */}
      <div className="mb-4 grid grid-cols-2 gap-4">
        <div>
          <h2 className="mb-1.5 text-xs font-bold tracking-wider text-neutral-700 uppercase">
            Metode Pembayaran
          </h2>
          <table className="w-full border-collapse border border-neutral-300 text-xs tabular-nums">
            <tbody>
              <tr>
                <td className="border border-neutral-300 px-2.5 py-1">Cash (Tunai)</td>
                <td className="border border-neutral-300 px-2.5 py-1 text-right font-semibold">
                  {formatCurrency(totalCash)} ({cashPct}%)
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-300 px-2.5 py-1">QRIS (Non-Tunai)</td>
                <td className="border border-neutral-300 px-2.5 py-1 text-right font-semibold">
                  {formatCurrency(totalQris)} ({qrisPct}%)
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <h2 className="mb-1.5 text-xs font-bold tracking-wider text-neutral-700 uppercase">
            Top 5 Kategori Penjualan
          </h2>
          <table className="w-full border-collapse border border-neutral-300 text-xs tabular-nums">
            <tbody>
              {(summary.categories || []).slice(0, 5).map((cat) => (
                <tr key={cat.category_name}>
                  <td className="border border-neutral-300 px-2.5 py-1">{cat.category_name}</td>
                  <td className="border border-neutral-300 px-2.5 py-1 text-right font-semibold">
                    {formatCurrency(cat.total_revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fast Moving & Operational Alerts */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <h2 className="mb-1.5 text-xs font-bold tracking-wider text-neutral-700 uppercase">
            Top 5 Fast Moving
          </h2>
          <table className="w-full border-collapse border border-neutral-300 text-xs tabular-nums">
            <thead className="bg-neutral-100">
              <tr>
                <th className="border border-neutral-300 px-2 py-1 text-left">Barang</th>
                <th className="border border-neutral-300 px-2 py-1 text-right">Terjual</th>
                <th className="border border-neutral-300 px-2 py-1 text-right">Stok</th>
                <th className="border border-neutral-300 px-2 py-1 text-right">Est.</th>
              </tr>
            </thead>
            <tbody>
              {(summary.fast_moving || []).slice(0, 5).map((item) => (
                <tr key={item.inventory_id}>
                  <td className="max-w-[160px] truncate border border-neutral-300 px-2 py-1">
                    {item.nama_barang}
                  </td>
                  <td className="border border-neutral-300 px-2 py-1 text-right">
                    {item.total_sold}
                  </td>
                  <td className="border border-neutral-300 px-2 py-1 text-right">
                    {item.current_stock}
                  </td>
                  <td className="border border-neutral-300 px-2 py-1 text-right">
                    {item.days_of_supply !== null && item.days_of_supply !== undefined
                      ? `${Math.round(item.days_of_supply)} hr`
                      : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <h2 className="mb-1.5 text-xs font-bold tracking-wider text-neutral-700 uppercase">
            Peringatan Operasional
          </h2>
          <div className="space-y-1.5 rounded border border-neutral-300 p-2.5 text-xs">
            <div>
              <strong>Stok Kritis (&lt; {thresholds.criticalStockDays} hr):</strong>{' '}
              {criticalSkus.length} SKU
              {criticalSkus.length > 0 && (
                <span className="text-neutral-600">
                  {' '}
                  ({criticalSkus
                    .slice(0, 3)
                    .map((s) => s.nama_barang)
                    .join(', ')})
                </span>
              )}
            </div>
            <div>
              <strong>Dead Stock (0 terjual):</strong>{' '}
              {(summary.alerts?.dead_stock_count || 0).toLocaleString('id-ID')} SKU (Modal:{' '}
              {formatCurrency(summary.alerts?.dead_stock_capital || 0)})
            </div>
            {(summary.alerts?.zero_cost_stock_count || 0) > 0 && (
              <div>
                <strong>HPP Belum Diisi:</strong> {summary.alerts?.zero_cost_stock_count} SKU
              </div>
            )}
            {summary.alerts?.top_return_reason && (
              <div>
                <strong>Alasan Retur Terbanyak:</strong> {summary.alerts.top_return_reason} (
                {summary.alerts.top_return_reason_count}x)
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
