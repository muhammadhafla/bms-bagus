'use client';

import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import {
  IconAlertCircle,
  IconCheck,
  IconFileText,
  IconPhoto,
  IconX,
} from '@tabler/icons-react';
import {
  type BandingAbsen,
  type JenisBanding,
  JENIS_BANDING_LABEL,
  formatTimeWibHHmm,
} from '@/lib/api/payroll';
import { Badge, Button } from '@/components/ui';

function formatBandingTimeRange(
  jenis: JenisBanding,
  masuk: string,
  pulang: string,
  fallbackPulang: string,
) {
  if (jenis === 'lupa_pulang') return `Pulang ${pulang || '--:--'}`;
  if (jenis === 'koreksi_masuk') return `Masuk ${masuk || '--:--'}`;
  return `${masuk || '--:--'} - ${pulang || fallbackPulang}`;
}

function renderStatusBadge(status: BandingAbsen['status']) {
  if (status === 'disetujui') {
    return (
      <Badge variant="success">
        <IconCheck size={12} className="mr-1" /> Disetujui
      </Badge>
    );
  }
  if (status === 'ditolak') {
    return (
      <Badge variant="danger">
        <IconX size={12} className="mr-1" /> Ditolak
      </Badge>
    );
  }
  if (status === 'dibatalkan') {
    return <Badge variant="default">Dibatalkan</Badge>;
  }
  return (
    <Badge variant="warning">
      <IconAlertCircle size={12} className="mr-1" /> Pending
    </Badge>
  );
}

export interface PayrollBandingCardProps {
  bandings: BandingAbsen[];
  isLoading: boolean;
  loadingBuktiId: string | null;
  onOpenBukti: (item: BandingAbsen) => void;
  onCancelBanding: (item: BandingAbsen) => void;
}

export function PayrollBandingCard({
  bandings,
  isLoading,
  loadingBuktiId,
  onOpenBukti,
  onCancelBanding,
}: PayrollBandingCardProps) {
  const pendingCount = bandings.filter((b) => b.status === 'pending').length;

  return (
    <div className="rounded-[2rem] bg-white p-4 shadow-md sm:p-5 dark:bg-neutral-900">
      <div className="mb-4 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-blue-50 p-1.5 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
            <IconFileText size={18} />
          </div>
          <h2 className="text-sm font-bold tracking-wide text-neutral-800 uppercase dark:text-neutral-200">
            Pengajuan Banding Saya
          </h2>
        </div>
        {pendingCount > 0 && <Badge variant="warning">{pendingCount} Pending</Badge>}
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-6 text-neutral-400">
          <div className="mb-2 h-5 w-5 animate-spin rounded-full border-2 border-neutral-200 border-t-blue-500"></div>
          <span className="text-xs">Memuat pengajuan banding...</span>
        </div>
      ) : bandings.length > 0 ? (
        <div className="flex flex-col gap-3">
          {bandings.map((b) => {
            const jamUsulanMasuk = formatTimeWibHHmm(b.waktu_masuk_diajukan);
            const jamUsulanPulang = formatTimeWibHHmm(b.waktu_pulang_diajukan);
            const jamSetujuMasuk = formatTimeWibHHmm(b.waktu_masuk_disetujui);
            const jamSetujuPulang = formatTimeWibHHmm(b.waktu_pulang_disetujui);
            const lokasiLabel = b.lokasi_disetujui?.nama || b.lokasi_diajukan?.nama;

            return (
              <div
                key={b.id}
                className="rounded-2xl border border-neutral-200/80 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-neutral-900 dark:text-white">
                      {JENIS_BANDING_LABEL[b.jenis_banding]}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                      {format(new Date(b.tanggal), 'EEEE, d MMM yyyy', { locale: id })}
                      {lokasiLabel ? ` · ${lokasiLabel}` : ''}
                    </p>
                  </div>
                  {renderStatusBadge(b.status)}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                  <span>
                    Usulan:{' '}
                    {formatBandingTimeRange(
                      b.jenis_banding,
                      jamUsulanMasuk,
                      jamUsulanPulang,
                      'Belum Pulang',
                    )}
                  </span>
                  {b.status === 'disetujui' && (jamSetujuMasuk || jamSetujuPulang) && (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Disetujui:{' '}
                      {formatBandingTimeRange(
                        b.jenis_banding,
                        jamSetujuMasuk,
                        jamSetujuPulang,
                        '--:--',
                      )}
                    </span>
                  )}
                </div>

                <p className="mt-2 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                  {b.alasan}
                </p>

                {b.catatan_admin && (
                  <div className="mt-2 rounded-lg border border-neutral-200/70 bg-white/80 px-2.5 py-1.5 text-[11px] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                    <span className="font-semibold">Catatan Admin:</span> {b.catatan_admin}
                  </div>
                )}

                {(b.bukti_path || b.status === 'pending') && (
                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    {b.bukti_path && (
                      <Button
                        type="button"
                        variant="subtle"
                        size="sm"
                        loading={loadingBuktiId === b.id}
                        onClick={() => onOpenBukti(b)}
                        leftIcon={<IconPhoto size={13} />}
                        className="!px-2.5 !py-1 !text-[11px]"
                      >
                        Lihat Bukti
                      </Button>
                    )}
                    {b.status === 'pending' && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => onCancelBanding(b)}
                        className="!px-2.5 !py-1 !text-[11px]"
                      >
                        Batalkan
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-5 text-center text-xs text-neutral-400">
          Belum ada pengajuan banding absen.
        </div>
      )}
    </div>
  );
}
