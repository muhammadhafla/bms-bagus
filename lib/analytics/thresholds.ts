'use client';

import { useState, useEffect, useCallback } from 'react';

export interface AnalyticsThresholds {
  criticalStockDays: number;
  warningStockDays: number;
  lowMarginPct: number;
  returnRateWarningPct: number;
}

export const DEFAULT_ANALYTICS_THRESHOLDS: AnalyticsThresholds = {
  criticalStockDays: 7,
  warningStockDays: 14,
  lowMarginPct: 10,
  returnRateWarningPct: 3,
};

export const ANALYTICS_THRESHOLDS_STORAGE_KEY = 'bms_analytics_thresholds_v1';

export function sanitizeAnalyticsThresholds(
  raw: Partial<AnalyticsThresholds> | null | undefined,
): AnalyticsThresholds {
  const num = (val: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(val);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed * 10) / 10));
  };

  const critical = num(
    raw?.criticalStockDays,
    DEFAULT_ANALYTICS_THRESHOLDS.criticalStockDays,
    1,
    90,
  );
  const warning = Math.max(
    critical,
    num(raw?.warningStockDays, DEFAULT_ANALYTICS_THRESHOLDS.warningStockDays, 1, 180),
  );
  const lowMargin = num(raw?.lowMarginPct, DEFAULT_ANALYTICS_THRESHOLDS.lowMarginPct, 0, 80);
  const returnRate = num(
    raw?.returnRateWarningPct,
    DEFAULT_ANALYTICS_THRESHOLDS.returnRateWarningPct,
    0.1,
    50,
  );

  return {
    criticalStockDays: critical,
    warningStockDays: warning,
    lowMarginPct: lowMargin,
    returnRateWarningPct: returnRate,
  };
}

export function loadAnalyticsThresholds(): AnalyticsThresholds {
  if (typeof window === 'undefined') return DEFAULT_ANALYTICS_THRESHOLDS;
  try {
    const raw = window.localStorage.getItem(ANALYTICS_THRESHOLDS_STORAGE_KEY);
    if (!raw) return DEFAULT_ANALYTICS_THRESHOLDS;
    return sanitizeAnalyticsThresholds(JSON.parse(raw) as Partial<AnalyticsThresholds>);
  } catch {
    return DEFAULT_ANALYTICS_THRESHOLDS;
  }
}

export function useAnalyticsThresholds() {
  const [thresholds, setThresholdsState] = useState<AnalyticsThresholds>(() =>
    loadAnalyticsThresholds(),
  );

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === ANALYTICS_THRESHOLDS_STORAGE_KEY) {
        setThresholdsState(loadAnalyticsThresholds());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setThresholds = useCallback((next: Partial<AnalyticsThresholds>) => {
    setThresholdsState((prev) => {
      const sanitized = sanitizeAnalyticsThresholds({ ...prev, ...next });
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(ANALYTICS_THRESHOLDS_STORAGE_KEY, JSON.stringify(sanitized));
        } catch {
          // ignore storage quota errors
        }
      }
      return sanitized;
    });
  }, []);

  const resetThresholds = useCallback(() => {
    setThresholdsState(DEFAULT_ANALYTICS_THRESHOLDS);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(ANALYTICS_THRESHOLDS_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }, []);

  return { thresholds, setThresholds, resetThresholds };
}
