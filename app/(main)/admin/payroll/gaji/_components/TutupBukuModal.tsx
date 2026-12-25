'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  IconAlertTriangle,
  IconCheck,
  IconRefresh,
  IconShieldExclamation,
} from '@tabler/icons-react';
import { Button, Modal, MonthPicker } from '@/components/ui';
import { gajiApi } from '@/lib/api/payroll';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { formatPeriodeLabel } from './payrollHelpers';

interface TutupBukuModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedPeriode: string;
  defaultPeriode: string;
  currentPeriodeWib: string;
  onPeriodeChange: (periode: string) => void;
  onConfirm: (periode: string) => void;
  isPending: boolean;
}

export function TutupBukuModal({
  isOpen,
  onClose,
  selectedPeriode,
  defaultPeriode,
  currentPeriodeWib,
  onPeriodeChange,
  onConfirm,
  isPending,
}: TutupBukuModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const rafId = requestAnimationFrame(() => {
      cancelBtnRef.current?.focus();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  const {
    data: preview,
    isLoading: isLoadingPreview,
    isError: isErrorPreview,
    error: previewError,
    refetch: refetchPreview,
  } = useQuery({
    queryKey: queryKeys.payroll.adminTutupBukuPreview(selectedPeriode),
    queryFn: () => gajiApi.getTutupBukuPreview(selectedPeriode),
    enabled: isOpen && Boolean(selectedPeriode),
    staleTime: 30_000,
  });

  const periodeLabel = formatPeriodeLabel(selectedPeriode);
  const defaultPeriodeLabel = formatPeriodeLabel(defaultPeriode);
  const isOngoingOrFuturePeriode = selectedPeriode >= currentPeriodeWib;
  const hasBlockers = Boolean(preview && preview.blockers.length > 0);
  const allAlreadyPaid = Boolean(
    preview && preview.totalKaryawanAktif > 0 && preview.akanDiprosesCount === 0,
  );
  const isConfirmDisabled =
    isPending || !selectedPeriode || isLoadingPreview || hasBlockers || allAlreadyPaid;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isPending) onClose();
      }}
      preventClose={isPending}
      title="Tutup Buku Gaji"
      size="md"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button
            ref={cancelBtnRef}
            variant="subtle"
            size="sm"
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="whitespace-nowrap"
          >
            Batal
          </Button>
          <Button
            variant={isOngoingOrFuturePeriode ? 'warning' : 'primary'}
            size="sm"
            type="button"
            loading={isPending}
            onClick={() => onConfirm(selectedPeriode)}
            disabled={isConfirmDisabled}
            className="whitespace-nowrap"
          >
            {isPending ? 'Memproses...' : 'Ya, Proses Gaji'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3.5 py-1">
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Pilih periode bulan yang ingin diproses dan ditutup buku. Sistem akan menghitung
          kehadiran, lembur, serta potongan libur, lalu mengkreditkan hak Gaji Pokok Bulanan ke
          saldo dompet karyawan.
        </p>

        <div className="flex flex-col gap-1.5">
          <MonthPicker
            label="Pilih Periode Bulan"
            value={selectedPeriode}
            disabled={isPending}
            onChange={onPeriodeChange}
          />
          {selectedPeriode !== defaultPeriode && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => onPeriodeChange(defaultPeriode)}
              className="self-start rounded text-xs font-semibold text-brand-600 hover:underline focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-50 dark:text-brand-400"
            >
              Kembali ke {defaultPeriodeLabel}
            </button>
          )}
        </div>

        {/* Ongoing or future period warning */}
        {isOngoingOrFuturePeriode && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <IconAlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <span>
              Periode <strong>{periodeLabel}</strong> adalah bulan berjalan atau mendatang.
              Memproses tutup buku sebelum akhir bulan akan langsung mengkreditkan gaji pokok
              bulanan karyawan (slip yang sudah berstatus dibayar tetap tidak akan ditimpa).
            </span>
          </div>
        )}

        {/* Live Impact Preview */}
        {isLoadingPreview ? (
          <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/60">
            <div className="h-3.5 w-36 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
            <div className="grid grid-cols-3 gap-2">
              <div className="h-12 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
              <div className="h-12 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
              <div className="h-12 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
            </div>
          </div>
        ) : isErrorPreview ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
            <span className="min-w-0 flex-1">
              Gagal memuat ringkasan dampak:{' '}
              {previewError instanceof Error ? previewError.message : 'Terjadi kesalahan'}.
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              leftIcon={<IconRefresh size={14} />}
              onClick={() => refetchPreview()}
              className="shrink-0"
            >
              Ulangi
            </Button>
          </div>
        ) : preview ? (
          <div className="flex flex-col gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/70">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-300">
                Ringkasan Dampak — {periodeLabel}
              </p>
              <span className="text-[11px] font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
                {preview.totalKaryawanAktif} staf aktif
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-neutral-200/80 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[10px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  Akan Diproses
                </p>
                <p className="mt-0.5 text-base font-black text-neutral-900 tabular-nums dark:text-white">
                  {preview.akanDiprosesCount}
                </p>
                <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                  {preview.bulananAkanDiprosesCount} bln · {preview.harianAkanDiprosesCount} hr
                </p>
              </div>

              <div className="rounded-lg border border-neutral-200/80 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[10px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  Sudah Dibayar
                </p>
                <p className="mt-0.5 text-base font-black text-emerald-600 tabular-nums dark:text-emerald-400">
                  {preview.sudahDibayarAktifCount}
                </p>
                <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                  dilewati aman
                </p>
              </div>

              <div className="rounded-lg border border-neutral-200/80 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[10px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  Est. Gaji Bersih
                </p>
                <p className="mt-0.5 text-xs leading-tight font-black text-neutral-900 tabular-nums sm:text-sm dark:text-white">
                  {formatCurrency(preview.estimasiTotalGajiBersih)}
                </p>
                <p className="text-[10px] text-neutral-500 dark:text-neutral-400">total slip</p>
              </div>
            </div>

            {preview.bulananAkanDiprosesCount > 0 && (
              <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
                Est. kredit gaji pokok bulanan ke dompet:{' '}
                <strong className="font-bold text-neutral-900 tabular-nums dark:text-white">
                  {formatCurrency(preview.estimasiKreditGajiBulanan)}
                </strong>
                {preview.draftExistingCount > 0
                  ? ` · ${preview.draftExistingCount} slip draft akan diperbarui.`
                  : '.'}
              </p>
            )}

            {allAlreadyPaid && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <IconCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Seluruh slip karyawan aktif untuk periode {periodeLabel} sudah berstatus dibayar.</span>
              </div>
            )}

            {hasBlockers && (
              <div
                role="alert"
                className="flex flex-col gap-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <IconShieldExclamation className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <span>
                    Ditemukan {preview.blockers.length} kendala data (transaksi akan ditolak DB)
                  </span>
                </div>
                <ul className="list-disc space-y-0.5 pl-5 text-[11px]">
                  {preview.blockers.slice(0, 5).map((b, idx) => (
                    <li key={`${b.userId}-${b.reason}-${idx}`}>
                      <strong>{b.nama}</strong>:{' '}
                      {b.reason === 'kredit_bulanan_negatif'
                        ? 'kredit pokok bulanan minus'
                        : 'gaji bersih minus'}{' '}
                      (<span className="tabular-nums">-{formatCurrency(Math.abs(b.amount))}</span>)
                    </li>
                  ))}
                  {preview.blockers.length > 5 && (
                    <li>...dan {preview.blockers.length - 5} kendala lainnya.</li>
                  )}
                </ul>
                <p className="text-[11px] opacity-90">
                  Periksa data kasbon, denda telat, atau potongan libur karyawan di atas sebelum
                  menutup buku.
                </p>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
