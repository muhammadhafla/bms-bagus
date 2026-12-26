'use client';

import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import {
  IconCalendarEvent,
  IconCheck,
  IconClock,
  IconFileText,
  IconHistory,
  IconLogout,
} from '@tabler/icons-react';
import {
  type BandingAbsen,
  type JenisBanding,
  type Kehadiran,
  formatTimeWibHHmm,
  getDaysDiffWib,
} from '@/lib/api/payroll';
import { Button } from '@/components/ui';

function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}j ${m}m` : `${h}j`;
}

function getPulangAwalBadge(status: Kehadiran['status_pulang_awal']) {
  if (status === 'pending') {
    return {
      label: 'Pulang Awal (Pending)',
      className:
        'border-amber-200/50 bg-amber-100/80 text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300',
    };
  }
  if (status === 'disetujui_penuh') {
    return {
      label: 'Pulang Awal (Penuh)',
      className:
        'border-emerald-200/50 bg-emerald-100/80 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300',
    };
  }
  if (status === 'disetujui_durasi') {
    return {
      label: 'Pulang Awal (Durasi)',
      className:
        'border-blue-200/50 bg-blue-100/80 text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300',
    };
  }
  return null;
}

function resolveQuickJenis(item: Kehadiran, isBelumPulangKemarin: boolean): JenisBanding | null {
  if (isBelumPulangKemarin) return 'lupa_pulang';
  if (item.status_hadir === 'alpha') return 'lupa_absen';
  if (item.status_hadir === 'hadir' && item.menit_telat > 0) return 'koreksi_masuk';
  return null;
}

export interface PayrollHistoryCardProps {
  history: Kehadiran[];
  isLoading: boolean;
  todayWib: string;
  pendingBandingByTanggal: Map<string, BandingAbsen>;
  onOpenBanding: (prefill: { tanggal?: string | null; jenis?: JenisBanding | null }) => void;
}

export function PayrollHistoryCard({
  history,
  isLoading,
  todayWib,
  pendingBandingByTanggal,
  onOpenBanding,
}: PayrollHistoryCardProps) {
  return (
    <div className="mt-2 rounded-[2rem] bg-white p-4 shadow-md sm:p-5 dark:bg-neutral-900">
      <div className="mb-5 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-slate-100 p-1.5 text-slate-600 dark:bg-neutral-800 dark:text-neutral-400">
            <IconHistory size={18} />
          </div>
          <h2 className="text-sm font-bold tracking-wide text-neutral-800 uppercase dark:text-neutral-200">
            Riwayat 7 Hari
          </h2>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onOpenBanding({})}
          leftIcon={<IconFileText size={14} />}
          className="!px-3 !py-1.5 !text-xs whitespace-nowrap"
        >
          Ajukan Banding
        </Button>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-8 text-neutral-400">
          <div className="mb-2 h-6 w-6 animate-spin rounded-full border-2 border-neutral-200 border-t-blue-500"></div>
          <span className="text-xs">Memuat...</span>
        </div>
      ) : history.length > 0 ? (
        <div className="relative space-y-6 pl-3 before:absolute before:inset-y-2 before:left-[15px] before:w-px before:bg-neutral-200 dark:before:bg-neutral-800">
          {history.map((item) => {
            const diffDays = getDaysDiffWib(item.tanggal, todayWib);
            const isWithin7Days = diffDays >= 0 && diffDays <= 7;
            const pendingBanding = pendingBandingByTanggal.get(item.tanggal);
            const isBelumPulangKemarin =
              item.status_hadir === 'hadir' && !item.waktu_pulang && item.tanggal < todayWib;
            const quickJenis = resolveQuickJenis(item, isBelumPulangKemarin);
            const pulangAwalBadge = getPulangAwalBadge(item.status_pulang_awal);
            const dotClass =
              isBelumPulangKemarin || item.status_hadir === 'alpha' || item.menit_telat > 30
                ? 'bg-rose-500'
                : item.menit_telat > 0
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';

            return (
              <div
                key={item.id}
                className="group relative flex items-start justify-between gap-2 pl-6"
              >
                <div
                  className={`absolute top-1.5 left-[11px] h-2 w-2 rounded-full ring-[3px] ring-white dark:ring-neutral-900 ${dotClass}`}
                />

                <div className="flex min-w-0 flex-col gap-1.5">
                  <p className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                    {format(new Date(item.tanggal), 'EEEE, d MMM', { locale: id })}
                  </p>
                  <div className="flex items-center gap-2 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                    {item.status_hadir !== 'hadir' ? (
                      <span className="flex items-center gap-1.5 rounded-md bg-neutral-100/80 px-2 py-0.5 font-sans capitalize dark:bg-neutral-800/80">
                        Status: {item.status_hadir}
                      </span>
                    ) : (
                      <>
                        <span className="flex items-center gap-1.5 rounded-md bg-neutral-100/80 px-2 py-0.5 dark:bg-neutral-800/80">
                          <IconClock size={12} className="text-slate-500 dark:text-neutral-400" />
                          {item.waktu_masuk ? formatTimeWibHHmm(item.waktu_masuk) : '--:--'}
                        </span>
                        <span>-</span>
                        <span className="flex items-center gap-1.5 rounded-md bg-neutral-100/80 px-2 py-0.5 dark:bg-neutral-800/80">
                          <IconLogout
                            size={12}
                            className={
                              item.waktu_pulang
                                ? 'text-slate-500 dark:text-neutral-400'
                                : 'text-neutral-400'
                            }
                          />
                          {item.waktu_pulang ? formatTimeWibHHmm(item.waktu_pulang) : '--:--'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
                  {isBelumPulangKemarin && (
                    <span className="rounded-full border border-amber-200/70 bg-amber-100/90 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/15 dark:text-amber-300">
                      Belum Pulang
                    </span>
                  )}

                  {item.menit_telat > 30 ? (
                    <span className="rounded-full border border-rose-200/50 bg-rose-100/80 px-2.5 py-0.5 text-[10px] font-bold text-rose-600 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-400">
                      Telat {formatDuration(item.menit_telat)}
                    </span>
                  ) : item.menit_telat > 0 ? (
                    <span className="rounded-full border border-amber-200/50 bg-amber-100/80 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
                      Telat {item.menit_telat}m (Toleransi)
                    </span>
                  ) : null}

                  {pulangAwalBadge && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${pulangAwalBadge.className}`}
                    >
                      {pulangAwalBadge.label}
                    </span>
                  )}

                  {item.status_lembur === 'disetujui' && (
                    <span className="rounded-full border border-indigo-200/50 bg-indigo-100/80 px-2.5 py-0.5 text-[10px] font-bold text-indigo-600 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:text-indigo-400">
                      + Lembur
                    </span>
                  )}

                  {item.menit_telat === 0 &&
                    item.waktu_pulang &&
                    item.status_pulang_awal === 'tidak_ada' && (
                      <span className="mt-1 flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-500">
                        <IconCheck size={12} /> Tepat
                      </span>
                    )}

                  {isWithin7Days && pendingBanding ? (
                    <span className="rounded-full border border-blue-200/60 bg-blue-100/80 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/15 dark:text-blue-300">
                      Banding Pending
                    </span>
                  ) : isWithin7Days && quickJenis ? (
                    <button
                      type="button"
                      onClick={() => onOpenBanding({ tanggal: item.tanggal, jenis: quickJenis })}
                      className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/50"
                    >
                      Banding
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center py-8 text-center text-neutral-400">
          <IconCalendarEvent className="mb-2 h-10 w-10 opacity-20" />
          <span className="text-xs font-medium">Belum ada riwayat.</span>
        </div>
      )}
    </div>
  );
}
