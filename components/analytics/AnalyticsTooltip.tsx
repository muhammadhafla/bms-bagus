import React from 'react';
import { formatCurrency } from '@/lib/utils';

export function formatDateLabelWIB(label: unknown): string {
  if (typeof label !== 'string' || !label) return String(label ?? '');
  const match = label.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return d.toLocaleDateString('id-ID', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  const d = new Date(label);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'short',
    });
  }
  return label;
}

export function formatShortDateTickWIB(val: unknown): string {
  if (typeof val !== 'string' || !val) return String(val ?? '');
  const match = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return d.toLocaleDateString('id-ID', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
    });
  }
  const d = new Date(val);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'short',
    });
  }
  return val;
}

export interface AnalyticsTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: any;
  labelFormatter?: (label: any) => string;
  valueFormatter?: (value: any, name: string, entry: any) => [string, string];
}

export function AnalyticsTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
}: AnalyticsTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const displayLabel = labelFormatter ? labelFormatter(label) : formatDateLabelWIB(label);

  return (
    <div className="rounded-xl border border-neutral-200/80 bg-white/95 p-3 shadow-xl backdrop-blur-md dark:border-neutral-700/80 dark:bg-neutral-900/95">
      {displayLabel ? (
        <p className="mb-2 border-b border-neutral-100 pb-1.5 text-xs font-semibold text-neutral-900 dark:border-neutral-800 dark:text-white">
          {displayLabel}
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        {payload.map((entry: any, index: number) => {
          const rawName = String(entry.name || entry.dataKey || '');
          const [formattedVal, formattedName] = valueFormatter
            ? valueFormatter(entry.value, rawName, entry)
            : [formatCurrency(Number(entry.value || 0)), rawName];

          const dotColor = entry.color || entry.payload?.fill || entry.payload?.color || '#3b82f6';

          return (
            <div
              key={`${rawName}-${index}`}
              className="flex items-center justify-between gap-4 text-xs font-medium md:text-sm"
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: dotColor }}
                />
                <span className="text-neutral-600 dark:text-neutral-300">{formattedName}</span>
              </div>
              <span className="font-semibold text-neutral-900 tabular-nums dark:text-white">
                {formattedVal}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
