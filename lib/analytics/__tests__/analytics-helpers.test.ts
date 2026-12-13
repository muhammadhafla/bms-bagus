import { describe, it, expect } from 'vitest';
import {
  calculateDeltaPct,
  formatDeltaBadgeText,
  normalizeWhatsappPhone,
  formatAnalyticsWhatsappSummary,
} from '../summaryFormatter';
import {
  DEFAULT_ANALYTICS_THRESHOLDS,
  sanitizeAnalyticsThresholds,
} from '../thresholds';
import type { DashboardSummary } from '@/lib/api/analytics';

describe('analytics helpers (summaryFormatter & thresholds)', () => {
  it('calculateDeltaPct handles positive, negative, flat, zero-previous, and missing values', () => {
    expect(calculateDeltaPct(120, 100)).toEqual({ pct: 20, direction: 'up' });
    expect(calculateDeltaPct(80, 100)).toEqual({ pct: -20, direction: 'down' });
    expect(calculateDeltaPct(100, 100)).toEqual({ pct: 0, direction: 'flat' });
    expect(calculateDeltaPct(50, 0)).toEqual({ pct: null, direction: 'up' });
    expect(calculateDeltaPct(0, 0)).toEqual({ pct: 0, direction: 'flat' });
    expect(calculateDeltaPct(100, null)).toEqual({ pct: null, direction: 'none' });
  });

  it('formatDeltaBadgeText formats delta labels concisely', () => {
    expect(formatDeltaBadgeText({ pct: 12.3, direction: 'up' })).toBe('+12.3%');
    expect(formatDeltaBadgeText({ pct: -5.5, direction: 'down' })).toBe('-5.5%');
    expect(formatDeltaBadgeText({ pct: null, direction: 'up' })).toBe('Baru +');
    expect(formatDeltaBadgeText({ pct: null, direction: 'none' })).toBeNull();
  });

  it('normalizeWhatsappPhone converts 08/8 prefixes to 62', () => {
    expect(normalizeWhatsappPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsappPhone('81234567890')).toBe('6281234567890');
    expect(normalizeWhatsappPhone('+62 812 3456 7890')).toBe('6281234567890');
  });

  it('sanitizeAnalyticsThresholds enforces safe bounds and warning >= critical invariant', () => {
    const sanitized = sanitizeAnalyticsThresholds({
      criticalStockDays: 20,
      warningStockDays: 10, // lower than critical -> must clamp up to critical
      lowMarginPct: -5, // below 0 -> clamp to 0
      returnRateWarningPct: 100, // above 50 -> clamp to 50
    });
    expect(sanitized.criticalStockDays).toBe(20);
    expect(sanitized.warningStockDays).toBe(20);
    expect(sanitized.lowMarginPct).toBe(0);
    expect(sanitized.returnRateWarningPct).toBe(50);

    expect(sanitizeAnalyticsThresholds(undefined)).toEqual(DEFAULT_ANALYTICS_THRESHOLDS);
  });

  it('formatAnalyticsWhatsappSummary produces formatted summary with KPIs and alerts', () => {
    const summary: DashboardSummary = {
      categories: [],
      payments: { total_cash: 700000, total_qris: 300000, transaction_count: 20 },
      atv: { avg_transaction_value: 50000, items_per_ticket: 2.5 },
      top_profit_item: null,
      fast_moving: [
        {
          inventory_id: '1',
          nama_barang: 'Kopi Sachet',
          total_sold: 40,
          sales_velocity: 4,
          current_stock: 8,
          days_of_supply: 2,
        },
      ],
      slow_moving: [],
      kpi: {
        gross_sales: 1000000,
        return_value: 50000,
        net_sales: 950000,
        gross_profit: 300000,
        gross_margin_pct: 31.6,
        operational_expense: 100000,
        net_operating_profit: 200000,
        net_operating_margin_pct: 21.1,
        transaction_count: 20,
        return_count: 1,
        return_rate_pct: 5,
        total_items: 50,
        avg_transaction_value: 50000,
        items_per_ticket: 2.5,
      },
      previous_kpi: {
        net_sales: 800000,
        net_operating_profit: 160000,
      },
      alerts: {
        critical_stock_candidates: [
          {
            inventory_id: '1',
            barcode: '111',
            nama_barang: 'Kopi Sachet',
            current_stock: 8,
            sales_velocity: 4,
            days_of_supply: 2,
            daily_revenue: 40000,
          },
        ],
        dead_stock_count: 3,
        dead_stock_capital: 250000,
        zero_cost_stock_count: 0,
        low_margin_skus: [],
        top_return_reason: 'Rusak',
        top_return_reason_count: 1,
      },
    };

    const text = formatAnalyticsWhatsappSummary({
      summary,
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      gudangLabel: 'Toko Pusat',
      thresholds: DEFAULT_ANALYTICS_THRESHOLDS,
    });

    expect(text).toContain('*RINGKASAN ANALITIK BISNIS*');
    expect(text).toContain('Periode: 2026-12-01 s/d 2026-12-10');
    expect(text).toContain('Cabang: Toko Pusat');
    expect(text).toContain('+18.8% vs prev');
    expect(text).toContain('Kopi Sachet');
    expect(text).toContain('1 SKU fast-moving stok kritis (< 7 hari)');
    expect(text).toContain('3 SKU dead stock');
  });
});
