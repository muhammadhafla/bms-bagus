import type { DashboardSummary } from '@/lib/api/analytics';
import type { AnalyticsThresholds } from './thresholds';
import { formatCurrency } from '@/lib/utils';

export interface DeltaResult {
  pct: number | null;
  direction: 'up' | 'down' | 'flat' | 'none';
}

export function calculateDeltaPct(
  current: number | null | undefined,
  previous: number | null | undefined,
): DeltaResult {
  if (
    current === null ||
    current === undefined ||
    previous === null ||
    previous === undefined ||
    !Number.isFinite(current) ||
    !Number.isFinite(previous)
  ) {
    return { pct: null, direction: 'none' };
  }

  if (previous === 0) {
    if (current === 0) return { pct: 0, direction: 'flat' };
    return { pct: null, direction: current > 0 ? 'up' : 'down' };
  }

  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const rounded = Math.round(pct * 10) / 10;
  const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
  return { pct: rounded, direction };
}

export function formatDeltaBadgeText(delta: DeltaResult): string | null {
  if (delta.direction === 'none') return null;
  if (delta.pct === null) {
    return delta.direction === 'up' ? 'Baru +' : 'Baru -';
  }
  const sign = delta.pct > 0 ? '+' : '';
  return `${sign}${delta.pct.toFixed(1)}%`;
}

export function normalizeWhatsappPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export interface WhatsappSummaryInput {
  summary: DashboardSummary;
  startDate?: string;
  endDate?: string;
  gudangLabel?: string;
  thresholds: AnalyticsThresholds;
}

export function formatAnalyticsWhatsappSummary({
  summary,
  startDate,
  endDate,
  gudangLabel,
  thresholds,
}: WhatsappSummaryInput): string {
  const kpi = summary.kpi;
  const prev = summary.previous_kpi;
  const periodeStr =
    startDate && endDate
      ? startDate === endDate
        ? startDate
        : `${startDate} s/d ${endDate}`
      : startDate
        ? `Mulai ${startDate}`
        : endDate
          ? `Sampai ${endDate}`
          : 'Semua Waktu';

  const branchStr = gudangLabel || 'Semua Gudang / Cabang';
  const netSalesDelta = formatDeltaBadgeText(calculateDeltaPct(kpi?.net_sales, prev?.net_sales));
  const profitDelta = formatDeltaBadgeText(
    calculateDeltaPct(kpi?.net_operating_profit, prev?.net_operating_profit),
  );

  const totalCash = Number(summary.payments?.total_cash || 0);
  const totalQris = Number(summary.payments?.total_qris || 0);
  const totalPay = totalCash + totalQris;
  const cashPct = totalPay > 0 ? ((totalCash / totalPay) * 100).toFixed(1) : '0.0';
  const qrisPct = totalPay > 0 ? ((totalQris / totalPay) * 100).toFixed(1) : '0.0';

  const criticalCount = (summary.alerts?.critical_stock_candidates || []).filter(
    (item) =>
      item.days_of_supply !== null && item.days_of_supply < thresholds.criticalStockDays,
  ).length;
  const deadCount = summary.alerts?.dead_stock_count || 0;
  const deadCapital = summary.alerts?.dead_stock_capital || 0;

  const lines: string[] = [
    `*RINGKASAN ANALITIK BISNIS*`,
    `Periode: ${periodeStr}`,
    `Cabang: ${branchStr}`,
    ``,
    `*Performa Keuangan*`,
    `• Omzet Kotor: ${formatCurrency(kpi?.gross_sales || 0)}`,
    `• Retur: ${formatCurrency(kpi?.return_value || 0)} (${(kpi?.return_rate_pct || 0).toFixed(2)}%)`,
    `• Omzet Bersih: ${formatCurrency(kpi?.net_sales || 0)}${netSalesDelta ? ` (${netSalesDelta} vs prev)` : ''}`,
    `• Laba Kotor: ${formatCurrency(kpi?.gross_profit || 0)} (Margin ${(kpi?.gross_margin_pct || 0).toFixed(1)}%)`,
    `• Biaya Operasional: ${formatCurrency(kpi?.operational_expense || 0)}`,
    `• Est. Laba Operasional: ${formatCurrency(kpi?.net_operating_profit || 0)}${profitDelta ? ` (${profitDelta} vs prev)` : ''}`,
    ``,
    `*Transaksi & Pembayaran*`,
    `• Transaksi: ${(kpi?.transaction_count || summary.payments?.transaction_count || 0).toLocaleString('id-ID')} struk | ATV: ${formatCurrency(kpi?.avg_transaction_value || summary.atv?.avg_transaction_value || 0)} | IPT: ${(kpi?.items_per_ticket || summary.atv?.items_per_ticket || 0)}`,
    `• Cash: ${formatCurrency(totalCash)} (${cashPct}%) | QRIS: ${formatCurrency(totalQris)} (${qrisPct}%)`,
  ];

  const topFast = (summary.fast_moving || []).slice(0, 3);
  if (topFast.length > 0) {
    lines.push(``);
    lines.push(`*Top 3 Fast Moving*`);
    topFast.forEach((item, idx) => {
      const dosText =
        item.days_of_supply !== null && item.days_of_supply !== undefined
          ? `, est. habis ${item.days_of_supply} hr`
          : '';
      lines.push(
        `${idx + 1}. ${item.nama_barang} (${item.total_sold} terjual, stok ${item.current_stock}${dosText})`,
      );
    });
  }

  if (criticalCount > 0 || deadCount > 0) {
    lines.push(``);
    lines.push(`*Perlu Perhatian*`);
    if (criticalCount > 0) {
      lines.push(`• ${criticalCount} SKU fast-moving stok kritis (< ${thresholds.criticalStockDays} hari)`);
    }
    if (deadCount > 0) {
      lines.push(`• ${deadCount} SKU dead stock (modal tertahan ${formatCurrency(deadCapital)})`);
    }
  }

  return lines.join('\n');
}
