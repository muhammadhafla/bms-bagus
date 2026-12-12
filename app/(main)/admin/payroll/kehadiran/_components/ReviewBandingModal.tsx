'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Modal,
  TextInput,
  SelectInput,
  TextareaInput,
  Button,
  Badge,
} from '@/components/ui';
import {
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconExternalLink,
  IconInfoCircle,
  IconPhoto,
  IconX,
} from '@tabler/icons-react';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { toast } from 'sonner';
import {
  bandingAbsenApi,
  type BandingAbsen,
  JENIS_BANDING_LABEL,
  formatTimeWibHHmm,
  getTodayWibString,
} from '@/lib/api/payroll';
import { formatDateTimeWIB } from '@/lib/utils';

interface ReviewBandingModalProps {
  item: BandingAbsen | null;
  onClose: () => void;
  storeFormOptions: { label: string; value: string }[];
  reviewMutation: any;
}

export function ReviewBandingModal({
  item,
  onClose,
  storeFormOptions,
  reviewMutation,
}: ReviewBandingModalProps) {
  const [prevItem, setPrevItem] = useState(item);
  const [jamMasuk, setJamMasuk] = useState('');
  const [jamPulang, setJamPulang] = useState('');
  const [lokasiId, setLokasiId] = useState('');
  const [catatanAdmin, setCatatanAdmin] = useState('');

  const todayWib = getTodayWibString();

  if (item !== prevItem) {
    setPrevItem(item);
    if (item) {
      setJamMasuk(formatTimeWibHHmm(item.waktu_masuk_diajukan) || formatTimeWibHHmm(item.waktu_masuk_sebelum));
      setJamPulang(formatTimeWibHHmm(item.waktu_pulang_diajukan) || formatTimeWibHHmm(item.waktu_pulang_sebelum));
      setLokasiId(item.lokasi_id_diajukan || '');
      setCatatanAdmin(item.catatan_admin || '');
    }
  }

  const { data: buktiUrl, isLoading: isLoadingBukti } = useQuery({
    queryKey: ['banding_bukti_signed_url', item?.id, item?.bukti_path],
    queryFn: async () => {
      if (!item?.bukti_path) return null;
      const res = await bandingAbsenApi.getBuktiSignedUrl(item.bukti_path);
      return res.url;
    },
    enabled: !!item?.bukti_path,
    staleTime: 10 * 60 * 1000,
  });

  const periodeBulan = item?.tanggal ? item.tanggal.slice(0, 7) : '';
  const { data: slipStatus } = useQuery({
    queryKey: ['banding_slip_status', item?.user_id, periodeBulan],
    queryFn: () => bandingAbsenApi.getSlipStatusForPeriode(item!.user_id, periodeBulan),
    enabled: !!item && item.status === 'pending' && !!periodeBulan,
    staleTime: 30 * 1000,
  });

  if (!item) return null;

  const isPending = item.status === 'pending';
  const isPeriodLocked = slipStatus === 'dibayar';

  const handleApprove = () => {
    if (item.jenis_banding === 'lupa_pulang' && !jamPulang) {
      toast.error('Jam pulang final wajib diisi.');
      return;
    }
    if (item.jenis_banding === 'koreksi_masuk' && !jamMasuk) {
      toast.error('Jam masuk final wajib diisi.');
      return;
    }
    if (item.jenis_banding === 'lupa_absen') {
      if (!jamMasuk) {
        toast.error('Jam masuk final wajib diisi.');
        return;
      }
      if (item.tanggal < todayWib && !jamPulang) {
        toast.error('Jam pulang final wajib diisi untuk tanggal sebelum hari ini.');
        return;
      }
      if (!lokasiId) {
        toast.error('Lokasi kerja final wajib dipilih.');
        return;
      }
    }

    reviewMutation.mutate(
      {
        id: item.id,
        keputusan: 'disetujui',
        jam_masuk: item.jenis_banding === 'lupa_pulang' ? null : jamMasuk || null,
        jam_pulang: item.jenis_banding === 'koreksi_masuk' ? null : jamPulang || null,
        lokasi_id: lokasiId || null,
        catatan_admin: catatanAdmin.trim() || null,
      },
      {
        onSuccess: (res: any) => {
          if (!res?.error) onClose();
        },
      },
    );
  };

  const handleReject = () => {
    reviewMutation.mutate(
      {
        id: item.id,
        keputusan: 'ditolak',
        catatan_admin: catatanAdmin.trim() || null,
      },
      {
        onSuccess: (res: any) => {
          if (!res?.error) onClose();
        },
      },
    );
  };

  return (
    <Modal
      isOpen={!!item}
      onClose={onClose}
      title={`Tinjau Banding: ${item.profiles?.nama || 'Karyawan'}`}
      size="lg"
      isBottomSheetOnMobile
      repositionInputs
    >
      <div className="flex flex-col gap-4 pt-2">
        {/* Header Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-bold text-neutral-900 dark:text-white">
              {JENIS_BANDING_LABEL[item.jenis_banding]}
            </span>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              {format(new Date(item.tanggal), 'EEEE, dd MMM yyyy', { locale: idLocale })}
            </span>
          </div>
          {item.status === 'disetujui' ? (
            <Badge variant="success">
              <IconCheck size={12} className="mr-1" /> Disetujui
            </Badge>
          ) : item.status === 'ditolak' ? (
            <Badge variant="danger">
              <IconX size={12} className="mr-1" /> Ditolak
            </Badge>
          ) : item.status === 'dibatalkan' ? (
            <Badge variant="default">Dibatalkan</Badge>
          ) : (
            <Badge variant="warning">
              <IconClock size={12} className="mr-1" /> Pending
            </Badge>
          )}
        </div>

        {/* Peringatan Slip Gaji */}
        {isPending && slipStatus === 'dibayar' && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <IconAlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-600" />
            <div>
              <p className="font-bold">Periode Gaji {periodeBulan} Sudah Dibayar</p>
              <p className="mt-0.5">
                Slip gaji karyawan untuk periode ini sudah berstatus dibayar dan terkunci. Pengajuan hanya dapat ditolak.
              </p>
            </div>
          </div>
        )}

        {isPending && slipStatus === 'draft' && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            <IconInfoCircle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <p>
              Slip gaji periode <span className="font-bold">{periodeBulan}</span> sudah berstatus{' '}
              <span className="font-bold">draft</span>. Jika banding ini disetujui, silakan jalankan ulang Proses Gaji pada periode tersebut agar slip draft ikut terbarui.
            </p>
          </div>
        )}

        {/* Perbandingan Data Sebelum vs Usulan */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-neutral-200 p-3 text-xs dark:border-neutral-800">
            <p className="font-bold uppercase tracking-wider text-[10px] text-neutral-500 mb-1.5">
              Data Tercatat Sebelumnya
            </p>
            {item.status_hadir_sebelum ? (
              <div className="space-y-1 font-mono text-neutral-700 dark:text-neutral-300">
                <p className="font-sans capitalize">Status: {item.status_hadir_sebelum}</p>
                <p>Masuk: {formatTimeWibHHmm(item.waktu_masuk_sebelum) || '--:--'}</p>
                <p>Pulang: {formatTimeWibHHmm(item.waktu_pulang_sebelum) || '--:--'}</p>
              </div>
            ) : (
              <p className="text-neutral-500">Belum ada record kehadiran</p>
            )}
          </div>

          <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3 text-xs dark:border-blue-900/40 dark:bg-blue-950/20">
            <p className="font-bold uppercase tracking-wider text-[10px] text-blue-700 dark:text-blue-400 mb-1.5">
              Usulan Karyawan
            </p>
            <div className="space-y-1 font-mono text-neutral-800 dark:text-neutral-200">
              {(item.jenis_banding === 'koreksi_masuk' || item.jenis_banding === 'lupa_absen') && (
                <p>Masuk: {formatTimeWibHHmm(item.waktu_masuk_diajukan) || '--:--'}</p>
              )}
              {(item.jenis_banding === 'lupa_pulang' || item.jenis_banding === 'lupa_absen') && (
                <p>Pulang: {formatTimeWibHHmm(item.waktu_pulang_diajukan) || 'Belum Pulang'}</p>
              )}
              <p className="font-sans">
                Lokasi: {item.lokasi_diajukan?.nama || 'Sesuai absensi sebelumnya'}
              </p>
            </div>
          </div>
        </div>

        {/* Alasan */}
        <div className="rounded-xl border border-neutral-200 bg-white p-3 text-xs dark:border-neutral-800 dark:bg-neutral-900">
          <p className="font-bold uppercase tracking-wider text-[10px] text-neutral-500 mb-1">
            Alasan Karyawan
          </p>
          <p className="text-neutral-800 dark:text-neutral-200 leading-relaxed whitespace-pre-wrap">
            {item.alasan}
          </p>
        </div>

        {/* Lampiran Foto Bukti */}
        {item.bukti_path && (
          <div className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
                <IconPhoto size={15} /> Foto Bukti Pendukung
              </span>
              {buktiUrl && (
                <a
                  href={buktiUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  <IconExternalLink size={13} /> Buka Ukuran Penuh
                </a>
              )}
            </div>
            {isLoadingBukti ? (
              <div className="h-36 w-full animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-800" />
            ) : buktiUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={buktiUrl}
                alt="Foto bukti banding absen"
                className="max-h-56 w-full rounded-lg bg-neutral-100 object-contain dark:bg-neutral-950"
              />
            ) : (
              <p className="text-xs text-neutral-400">Foto bukti tidak dapat dimuat.</p>
            )}
          </div>
        )}

        {/* Form Adjustment untuk Admin/Finance jika Pending */}
        {isPending ? (
          <div className="flex flex-col gap-3 rounded-xl border border-teal-200/70 bg-teal-50/30 p-3.5 dark:border-teal-900/40 dark:bg-teal-950/10">
            <p className="text-xs font-bold text-teal-800 dark:text-teal-300">
              Penyesuaian Jam Final & Keputusan
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(item.jenis_banding === 'koreksi_masuk' || item.jenis_banding === 'lupa_absen') && (
                <TextInput
                  id="review-jam-masuk"
                  label="Jam Masuk Final (WIB)"
                  type="time"
                  value={jamMasuk}
                  onChange={(e) => setJamMasuk(e.target.value)}
                />
              )}
              {(item.jenis_banding === 'lupa_pulang' || item.jenis_banding === 'lupa_absen') && (
                <TextInput
                  id="review-jam-pulang"
                  label={
                    item.jenis_banding === 'lupa_absen' && item.tanggal === todayWib
                      ? 'Jam Pulang Final (Opsional)'
                      : 'Jam Pulang Final (WIB)'
                  }
                  type="time"
                  value={jamPulang}
                  onChange={(e) => setJamPulang(e.target.value)}
                />
              )}
            </div>

            <SelectInput
              id="review-lokasi"
              label="Lokasi Kerja Final"
              value={lokasiId}
              onChange={setLokasiId}
              options={storeFormOptions}
              placeholder="Pilih lokasi toko..."
              clearable={item.jenis_banding !== 'lupa_absen'}
            />

            <div>
              <label
                htmlFor="review-catatan-admin"
                className="mb-1.5 block text-xs font-bold text-neutral-700 dark:text-neutral-300"
              >
                Catatan Admin / Finance <span className="font-normal text-neutral-400">(Opsional)</span>
              </label>
              <TextareaInput
                id="review-catatan-admin"
                value={catatanAdmin}
                onChange={(e) => setCatatanAdmin(e.target.value)}
                placeholder="Tambahkan catatan keputusan (contoh: Disetujui sesuai rekaman CCTV, atau ditolak karena tidak berada di toko)..."
                rows={2}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-neutral-200/70 dark:border-neutral-800">
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={onClose}
                disabled={reviewMutation.isPending}
              >
                Tutup
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                loading={reviewMutation.isPending}
                disabled={reviewMutation.isPending}
                onClick={handleReject}
                leftIcon={<IconX size={15} />}
              >
                Tolak
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={reviewMutation.isPending}
                disabled={reviewMutation.isPending || isPeriodLocked}
                onClick={handleApprove}
                leftIcon={<IconCheck size={15} />}
              >
                Setujui & Terapkan
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs dark:border-neutral-800 dark:bg-neutral-900">
            <p className="font-bold uppercase tracking-wider text-[10px] text-neutral-500 mb-1.5">
              Riwayat Keputusan
            </p>
            <div className="space-y-1 text-neutral-700 dark:text-neutral-300">
              {item.status === 'disetujui' && (
                <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  Jam Disetujui:{' '}
                  {item.jenis_banding === 'lupa_pulang'
                    ? `Pulang ${formatTimeWibHHmm(item.waktu_pulang_disetujui)}`
                    : item.jenis_banding === 'koreksi_masuk'
                      ? `Masuk ${formatTimeWibHHmm(item.waktu_masuk_disetujui)}`
                      : `${formatTimeWibHHmm(item.waktu_masuk_disetujui) || '--:--'} - ${formatTimeWibHHmm(item.waktu_pulang_disetujui) || 'Belum Pulang'}`}
                  {item.lokasi_disetujui?.nama ? ` (${item.lokasi_disetujui.nama})` : ''}
                </p>
              )}
              {item.reviewer?.nama && (
                <p>
                  Ditinjau oleh <span className="font-semibold">{item.reviewer.nama}</span>
                  {item.reviewed_at ? ` pada ${formatDateTimeWIB(item.reviewed_at)}` : ''}
                </p>
              )}
              {item.catatan_admin && (
                <p className="mt-1 rounded-lg bg-white p-2 border border-neutral-200 dark:bg-neutral-950 dark:border-neutral-800">
                  <span className="font-semibold">Catatan:</span> {item.catatan_admin}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
