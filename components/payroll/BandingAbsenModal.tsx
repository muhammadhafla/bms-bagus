'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Modal,
  Button,
  TextInput,
  SelectInput,
  TextareaInput,
  Badge,
} from '@/components/ui';
import {
  IconAlertTriangle,
  IconCamera,
  IconInfoCircle,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import {
  bandingAbsenApi,
  type BandingAbsen,
  type JenisBanding,
  type Kehadiran,
  JENIS_BANDING_LABEL,
  getTodayWibString,
  addDaysToDateStr,
  formatTimeWibHHmm,
} from '@/lib/api/payroll';
import { supabase } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryKeys';
import { formatDateWIB } from '@/lib/utils';

interface BandingAbsenModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string | null;
  prefillTanggal?: string | null;
  prefillJenis?: JenisBanding | null;
  history: Kehadiran[];
  existingBandings: BandingAbsen[];
  stores: { id: string; nama: string }[];
  profile?: { jam_masuk?: string; jam_pulang?: string } | null;
  onSuccess?: () => void;
}

export function BandingAbsenModal({
  isOpen,
  onClose,
  userId,
  prefillTanggal,
  prefillJenis,
  history,
  existingBandings,
  stores,
  profile,
  onSuccess,
}: BandingAbsenModalProps) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const todayWib = getTodayWibString();
  const minDateWib = addDaysToDateStr(todayWib, -7);

  const [tanggal, setTanggal] = useState<string>(prefillTanggal || todayWib);
  const [jenisBanding, setJenisBanding] = useState<JenisBanding>(prefillJenis || 'lupa_pulang');
  const [jamMasuk, setJamMasuk] = useState<string>('');
  const [jamPulang, setJamPulang] = useState<string>('');
  const [lokasiId, setLokasiId] = useState<string>('');
  const [alasan, setAlasan] = useState<string>('');
  const [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [buktiPreviewUrl, setBuktiPreviewUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sinkronisasi state saat modal dibuka dengan prefill baru
  useEffect(() => {
    if (!isOpen) return;
    const initDate = prefillTanggal || todayWib;
    setTanggal(initDate);
    setAlasan('');
    setBuktiFile(null);
    setBuktiPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (stores.length === 1) {
      setLokasiId(stores[0].id);
    } else {
      setLokasiId('');
    }
    const defaultMasuk = profile?.jam_masuk ? profile.jam_masuk.slice(0, 5) : '08:00';
    const defaultPulang = profile?.jam_pulang ? profile.jam_pulang.slice(0, 5) : '17:00';
    setJamMasuk(defaultMasuk);
    setJamPulang(initDate === todayWib && (!prefillJenis || prefillJenis === 'lupa_absen') ? '' : defaultPulang);
    if (prefillJenis) {
      setJenisBanding(prefillJenis);
    }
  }, [isOpen, prefillTanggal, prefillJenis, todayWib, stores, profile]);

  useEffect(() => {
    return () => {
      if (buktiPreviewUrl) {
        URL.revokeObjectURL(buktiPreviewUrl);
      }
    };
  }, [buktiPreviewUrl]);

  // Cek catatan kehadiran di tanggal terpilih (dari history dulu, lalu query langsung bila tidak ada di 7 baris terakhir)
  const historyMatch = useMemo(
    () => history.find((item) => item.tanggal === tanggal) || null,
    [history, tanggal],
  );

  const { data: fetchedRecord, isFetching: isFetchingRecord } = useQuery({
    queryKey: ['payroll', 'kehadiran_by_date', userId, tanggal],
    queryFn: async () => {
      if (!userId || !tanggal) return null;
      const { data, error } = await supabase
        .from('kehadiran')
        .select(
          `
          *,
          lokasi_masuk:lokasi_kerja!kehadiran_lokasi_masuk_id_fkey(id, nama),
          lokasi_pulang:lokasi_kerja!kehadiran_lokasi_pulang_id_fkey(id, nama)
        `,
        )
        .eq('user_id', userId)
        .eq('tanggal', tanggal)
        .maybeSingle();
      if (error) return null;
      return data as Kehadiran | null;
    },
    enabled: isOpen && !!userId && !!tanggal && !historyMatch,
    staleTime: 30 * 1000,
  });

  const recordPadaTanggal = historyMatch || fetchedRecord || null;

  // Tentukan jenis banding yang valid untuk status kehadiran tanggal tersebut
  const availableJenis = useMemo<JenisBanding[]>(() => {
    if (!recordPadaTanggal || recordPadaTanggal.status_hadir === 'alpha') {
      return ['lupa_absen'];
    }
    if (recordPadaTanggal.status_hadir === 'hadir') {
      if (!recordPadaTanggal.waktu_pulang) {
        return tanggal < todayWib ? ['lupa_pulang', 'koreksi_masuk'] : ['koreksi_masuk', 'lupa_pulang'];
      }
      return ['koreksi_masuk'];
    }
    return [];
  }, [recordPadaTanggal, tanggal, todayWib]);

  // Pastikan jenisBanding selalu valid ketika tanggal/record berubah
  useEffect(() => {
    if (!isOpen || availableJenis.length === 0) return;
    if (prefillJenis && prefillTanggal === tanggal && availableJenis.includes(prefillJenis)) {
      setJenisBanding(prefillJenis);
      return;
    }
    if (!availableJenis.includes(jenisBanding)) {
      setJenisBanding(availableJenis[0]);
    }
  }, [isOpen, availableJenis, jenisBanding, prefillJenis, prefillTanggal, tanggal]);

  // Pre-fill lokasi & jam sesuai record eksisting bila masuk mode koreksi/lupa_pulang
  useEffect(() => {
    if (!isOpen) return;
    if (recordPadaTanggal?.lokasi_masuk_id && !lokasiId) {
      setLokasiId(recordPadaTanggal.lokasi_masuk_id);
    }
    if (jenisBanding === 'lupa_pulang' && !jamPulang) {
      setJamPulang(profile?.jam_pulang ? profile.jam_pulang.slice(0, 5) : '17:00');
    }
    if (jenisBanding === 'koreksi_masuk' && !jamMasuk) {
      setJamMasuk(profile?.jam_masuk ? profile.jam_masuk.slice(0, 5) : '08:00');
    }
  }, [isOpen, recordPadaTanggal, jenisBanding, lokasiId, jamPulang, jamMasuk, profile]);

  const pendingOnDate = useMemo(
    () => existingBandings.find((b) => b.tanggal === tanggal && b.status === 'pending') || null,
    [existingBandings, tanggal],
  );

  const storeOptions = useMemo(
    () => stores.map((s) => ({ value: s.id, label: s.nama })),
    [stores],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Format foto harus JPG, PNG, atau WebP.');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ukuran foto maksimal 5 MB.');
      e.target.value = '';
      return;
    }
    setBuktiFile(file);
    setBuktiPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleClearFile = () => {
    setBuktiFile(null);
    setBuktiPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (availableJenis.length === 0) {
      toast.error('Tanggal ini tidak memenuhi syarat pengajuan banding.');
      return;
    }
    if (pendingOnDate) {
      toast.error('Anda masih memiliki pengajuan banding berstatus pending untuk tanggal ini.');
      return;
    }
    if (!alasan.trim()) {
      toast.error('Alasan pengajuan banding wajib diisi.');
      return;
    }
    if (jenisBanding === 'lupa_pulang' && !jamPulang) {
      toast.error('Jam pulang usulan wajib diisi.');
      return;
    }
    if (jenisBanding === 'koreksi_masuk' && !jamMasuk) {
      toast.error('Jam masuk usulan wajib diisi.');
      return;
    }
    if (jenisBanding === 'lupa_absen') {
      if (!lokasiId) {
        toast.error('Lokasi kerja wajib dipilih.');
        return;
      }
      if (!jamMasuk) {
        toast.error('Jam masuk usulan wajib diisi.');
        return;
      }
      if (tanggal < todayWib && !jamPulang) {
        toast.error('Jam pulang usulan wajib diisi untuk tanggal sebelum hari ini.');
        return;
      }
    }

    setIsSubmitting(true);
    let uploadedPath: string | null = null;
    try {
      if (buktiFile) {
        const uploadRes = await bandingAbsenApi.uploadBukti(buktiFile);
        if (uploadRes.error || !uploadRes.path) {
          toast.error(uploadRes.error?.message || 'Gagal mengunggah foto bukti.');
          return;
        }
        uploadedPath = uploadRes.path;
      }

      const res = await bandingAbsenApi.ajukan({
        tanggal,
        jenis_banding: jenisBanding,
        jam_masuk: jenisBanding === 'lupa_pulang' ? null : jamMasuk || null,
        jam_pulang: jenisBanding === 'koreksi_masuk' ? null : jamPulang || null,
        lokasi_id: lokasiId || null,
        alasan: alasan.trim(),
        bukti_path: uploadedPath,
      });

      if (res.error) {
        if (uploadedPath) {
          void bandingAbsenApi.removeBukti(uploadedPath);
        }
        toast.error(res.error.message || 'Gagal mengirim pengajuan banding.');
        return;
      }

      toast.success('Pengajuan banding absen berhasil dikirim untuk ditinjau Admin.');
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.all });
      onSuccess?.();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Ajukan Banding Absen"
      size="md"
      isBottomSheetOnMobile
      repositionInputs
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-2">
        {/* Tanggal */}
        <TextInput
          id="banding-tanggal"
          label="Tanggal Kehadiran (Maks. 7 Hari Terakhir)"
          type="date"
          min={minDateWib}
          max={todayWib}
          value={tanggal}
          onChange={(e) => setTanggal(e.target.value)}
          required
        />

        {/* Ringkasan Record Eksisting pada Tanggal Dipilih */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-neutral-700 dark:text-neutral-300">
              Catatan {tanggal ? formatDateWIB(tanggal + 'T12:00:00Z', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '-'}
            </span>
            {isFetchingRecord ? (
              <span className="text-neutral-400">Memeriksa...</span>
            ) : recordPadaTanggal ? (
              <Badge
                variant={
                  recordPadaTanggal.status_hadir === 'hadir'
                    ? 'success'
                    : recordPadaTanggal.status_hadir === 'alpha'
                      ? 'danger'
                      : 'warning'
                }
              >
                {recordPadaTanggal.status_hadir.toUpperCase()}
              </Badge>
            ) : (
              <Badge variant="default">Belum Ada Data</Badge>
            )}
          </div>
          {recordPadaTanggal && recordPadaTanggal.status_hadir === 'hadir' && (
            <p className="mt-1.5 font-mono text-neutral-600 dark:text-neutral-400">
              Tercatat: Masuk {formatTimeWibHHmm(recordPadaTanggal.waktu_masuk) || '--:--'} · Pulang{' '}
              {formatTimeWibHHmm(recordPadaTanggal.waktu_pulang) || 'Belum Absen'}
              {recordPadaTanggal.menit_telat > 0 ? ` · Telat ${recordPadaTanggal.menit_telat}m` : ''}
            </p>
          )}
        </div>

        {/* Warning jika sudah ada banding pending pada tanggal tersebut */}
        {pendingOnDate && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
          >
            <IconAlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-bold">Sudah Ada Pengajuan Pending</p>
              <p className="mt-0.5">
                Anda masih memiliki pengajuan {JENIS_BANDING_LABEL[pendingOnDate.jenis_banding]} yang sedang menunggu tinjauan untuk tanggal ini. Batalkan terlebih dahulu jika ingin mengubahnya.
              </p>
            </div>
          </div>
        )}

        {/* Warning jika status izin/sakit/off */}
        {!isFetchingRecord && availableJenis.length === 0 && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <IconAlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
            <p>
              Kehadiran pada tanggal ini berstatus <span className="font-bold capitalize">{recordPadaTanggal?.status_hadir}</span>, sehingga pengajuan banding tidak tersedia.
            </p>
          </div>
        )}

        {/* Jenis Banding */}
        {availableJenis.length > 0 && (
          <SelectInput
            id="banding-jenis"
            label="Jenis Banding"
            value={jenisBanding}
            onChange={(val) => setJenisBanding(val as JenisBanding)}
            options={availableJenis.map((j) => ({
              value: j,
              label: JENIS_BANDING_LABEL[j],
            }))}
            required
          />
        )}

        {/* Info Dampak EWA untuk Lupa Pulang */}
        {availableJenis.length > 0 && jenisBanding === 'lupa_pulang' && (
          <div className="flex items-start gap-2 rounded-xl border border-blue-200/80 bg-blue-50/80 p-3 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300">
            <IconInfoCircle size={16} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <p>
              Gaji harian EWA untuk tanggal ini akan otomatis dihitung ke saldo Anda setelah banding disetujui Admin/Finance.
            </p>
          </div>
        )}

        {/* Input Jam Dinamis */}
        {availableJenis.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(jenisBanding === 'koreksi_masuk' || jenisBanding === 'lupa_absen') && (
              <TextInput
                id="banding-jam-masuk"
                label="Jam Masuk Usulan (WIB)"
                type="time"
                value={jamMasuk}
                onChange={(e) => setJamMasuk(e.target.value)}
                required
              />
            )}

            {(jenisBanding === 'lupa_pulang' || jenisBanding === 'lupa_absen') && (
              <TextInput
                id="banding-jam-pulang"
                label={
                  jenisBanding === 'lupa_absen' && tanggal === todayWib
                    ? 'Jam Pulang (Opsional)'
                    : 'Jam Pulang Usulan (WIB)'
                }
                type="time"
                value={jamPulang}
                onChange={(e) => setJamPulang(e.target.value)}
                helperText={
                  jenisBanding === 'lupa_absen' && tanggal === todayWib
                    ? 'Kosongkan jika Anda masih bekerja & akan absen pulang via GPS.'
                    : undefined
                }
                required={jenisBanding === 'lupa_pulang' || tanggal < todayWib}
              />
            )}
          </div>
        )}

        {/* Lokasi Kerja */}
        {availableJenis.length > 0 && (
          <SelectInput
            id="banding-lokasi"
            label={jenisBanding === 'lupa_absen' ? 'Lokasi Toko / Cabang' : 'Lokasi Toko (Opsional)'}
            value={lokasiId}
            onChange={setLokasiId}
            options={storeOptions}
            placeholder="Pilih lokasi kerja..."
            clearable={jenisBanding !== 'lupa_absen'}
            required={jenisBanding === 'lupa_absen'}
          />
        )}

        {/* Alasan Wajib */}
        {availableJenis.length > 0 && (
          <div>
            <label
              htmlFor="banding-alasan"
              className="mb-1.5 block text-xs font-bold text-neutral-700 dark:text-neutral-300"
            >
              Alasan Pengajuan <span className="text-rose-500">*</span>
            </label>
            <TextareaInput
              id="banding-alasan"
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              placeholder="Jelaskan kronologi (contoh: HP lowbat saat pulang, GPS error di area toko, atau lupa tap pulang)..."
              rows={3}
              required
            />
          </div>
        )}

        {/* Bukti Foto Opsional */}
        {availableJenis.length > 0 && (
          <div>
            <label
              htmlFor="banding-bukti-input"
              className="mb-1.5 block text-xs font-bold text-neutral-700 dark:text-neutral-300"
            >
              Foto Bukti Pendukung <span className="font-normal text-neutral-400">(Opsional, maks. 5 MB)</span>
            </label>
            <input
              ref={fileInputRef}
              id="banding-bukti-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="sr-only"
            />
            {buktiPreviewUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-900">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={buktiPreviewUrl}
                  alt="Preview bukti banding absen"
                  className="max-h-44 w-full rounded-lg object-contain"
                />
                <div className="mt-2 flex items-center justify-between gap-2 px-1">
                  <span className="truncate text-xs text-neutral-600 dark:text-neutral-400">
                    {buktiFile?.name}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearFile}
                    aria-label="Hapus foto bukti"
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <IconTrash size={14} />
                    Hapus
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 px-4 py-3 text-xs font-semibold text-neutral-600 transition-colors hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700 dark:border-neutral-700 dark:bg-neutral-900/50 dark:text-neutral-300 dark:hover:border-blue-500"
              >
                <IconCamera size={16} />
                <span>Unggah Screenshot GPS / Foto Bukti</span>
                <IconUpload size={14} className="opacity-60" />
              </button>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Tutup
          </Button>
          {availableJenis.length > 0 && (
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={isSubmitting}
              disabled={isSubmitting || !!pendingOnDate || isFetchingRecord}
            >
              Kirim Pengajuan
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
