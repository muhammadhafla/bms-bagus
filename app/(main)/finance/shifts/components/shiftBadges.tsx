import { Badge } from '@/components/ui';
import { formatCurrency } from '@/lib/utils';
import {
  getCloseReasonLabel,
  isAutoClosedShift,
  isLegacyShift,
  isStaleOpenShift,
} from '@/lib/utils/shiftReport';
import type { ShiftSessionContract } from '@/types/domain/pos-contract';

export function PlatformBadge({ platform }: { platform?: string | null }) {
  if (!platform) {
    return (
      <span className="inline-flex items-center rounded-md border border-neutral-200/70 bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 dark:border-neutral-700/70 dark:bg-neutral-800 dark:text-neutral-400">
        -
      </span>
    );
  }

  const normalized = platform.toUpperCase();
  const styles =
    normalized === 'WINDOWS'
      ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300'
      : normalized === 'LINUX'
        ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300'
        : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${styles}`}
    >
      {normalized}
    </span>
  );
}

export function ShiftStatusBadges({
  shift,
  className = '',
}: {
  shift: ShiftSessionContract;
  className?: string;
}) {
  if (shift.status === 'OPEN') {
    const stale = isStaleOpenShift(shift);
    return (
      <div className={`flex flex-wrap items-center gap-1 ${className}`}>
        <Badge variant="warning">Aktif</Badge>
        {stale && (
          <Badge variant="danger" title="Shift terbuka lebih dari 24 jam">
            &gt;24 jam
          </Badge>
        )}
      </div>
    );
  }

  const autoClosed = isAutoClosedShift(shift);
  const legacy = isLegacyShift(shift);

  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      {autoClosed ? (
        <Badge variant="warning" title={getCloseReasonLabel(shift.close_reason)}>
          {shift.close_reason === 'AUTO_EXPIRED' ? 'Auto >24j' : 'Auto Tertinggal'}
        </Badge>
      ) : (
        <Badge variant="default">Manual</Badge>
      )}
      {legacy && (
        <Badge variant="info" size="sm" title="Shift sebelum migrasi snapshot">
          Legacy
        </Badge>
      )}
    </div>
  );
}

export function DifferenceDisplay({ shift }: { shift: ShiftSessionContract }) {
  if (shift.status === 'OPEN') {
    return <span className="text-neutral-400 dark:text-neutral-500">-</span>;
  }
  if (isAutoClosedShift(shift)) {
    return (
      <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
        Tdk dihitung
      </span>
    );
  }
  if (shift.cash_difference == null) {
    return <span className="text-neutral-400 dark:text-neutral-500">-</span>;
  }

  const diff = Number(shift.cash_difference);
  if (diff === 0) {
    return (
      <span className="font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
        Rp 0 (Pas)
      </span>
    );
  }
  if (diff > 0) {
    return (
      <span className="font-semibold text-blue-600 tabular-nums dark:text-blue-400">
        +{formatCurrency(diff)}
      </span>
    );
  }
  return (
    <span className="font-semibold text-rose-600 tabular-nums dark:text-rose-400">
      -{formatCurrency(Math.abs(diff))}
    </span>
  );
}

export function SaleStatusBadge({ status }: { status?: string | null }) {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'paid' || normalized === 'lunas') {
    return <Badge variant="success">Lunas</Badge>;
  }
  if (normalized === 'refunded') {
    return <Badge variant="warning">Retur</Badge>;
  }
  if (normalized === 'void' || normalized === 'cancelled') {
    return <Badge variant="danger">Void</Badge>;
  }
  return <Badge variant="default">{status || '-'}</Badge>;
}
