import { Modal, Button, Badge } from '@/components/ui';
import { IconShare, IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { downloadOrShareFile } from '@/lib/utils/file-share';
import { format, addMonths, subMonths } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { PayrollMutasi } from '@/lib/api/payroll';

interface MutasiPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  mutasiData: PayrollMutasi[] | undefined;
  startDateStr: string;
  endDateStr: string;
  saldo: number;
  userId: string;
  namaKaryawan: string;
  calendarMonth?: Date;
  onChangeMonth?: (month: Date) => void;
  isLoading?: boolean;
}

const formatCurrency = (amount: number | string | undefined | null) => {
  const num = Number(amount);
  if (isNaN(num)) return 'Rp 0';
  if (num < 0) return `-Rp ${Math.abs(num).toLocaleString('id-ID')}`;
  return `Rp ${num.toLocaleString('id-ID')}`;
};

export default function MutasiPreviewModal({ 
  isOpen, 
  onClose, 
  mutasiData,
  startDateStr,
  endDateStr,
  saldo,
  userId,
  namaKaryawan,
  calendarMonth,
  onChangeMonth,
  isLoading = false,
}: MutasiPreviewModalProps) {
  
  const handleShareOrDownload = async () => {
    const url = `/api/export/payroll/mutasi/${userId}?startDate=${startDateStr}&endDate=${endDateStr}`;
    const filename = `Mutasi_${namaKaryawan.replace(/\s+/g, '_')}_${startDateStr}_${endDateStr}.pdf`;
    await downloadOrShareFile(url, filename, 'Riwayat Mutasi');
  };

  const periodText = `${format(new Date(startDateStr), 'dd MMM yyyy', { locale: localeId })} - ${format(new Date(endDateStr), 'dd MMM yyyy', { locale: localeId })}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Preview Mutasi"
      size="2xl"
      isBottomSheetOnMobile={true}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button
            variant="subtle"
            size="sm"
            onClick={onClose}
            type="button"
            className="whitespace-nowrap"
          >
            Tutup
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="button"
            onClick={handleShareOrDownload}
            leftIcon={<IconShare size={16} />}
            className="whitespace-nowrap"
          >
            Unduh PDF
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-2">
        {/* Info Header */}
        <div className="flex flex-col sm:flex-row justify-between gap-4 bg-neutral-50 dark:bg-neutral-900/50 p-4 rounded-xl border border-neutral-100 dark:border-neutral-800">
          <div>
            <p className="text-xs text-neutral-500 mb-1">Nama Karyawan</p>
            <p className="font-bold text-neutral-900 dark:text-white">{namaKaryawan}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500 mb-1">Periode Mutasi</p>
            <div className="flex items-center gap-2">
              {calendarMonth && onChangeMonth && (
                <button
                  type="button"
                  aria-label="Bulan sebelumnya"
                  onClick={() => onChangeMonth(subMonths(calendarMonth, 1))}
                  className="rounded-lg p-1 text-neutral-600 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <IconChevronLeft className="h-4 w-4" />
                </button>
              )}
              <p className="font-bold text-neutral-900 dark:text-white">{periodText}</p>
              {calendarMonth && onChangeMonth && (
                <button
                  type="button"
                  aria-label="Bulan berikutnya"
                  onClick={() => onChangeMonth(addMonths(calendarMonth, 1))}
                  className="rounded-lg p-1 text-neutral-600 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <IconChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* List Mutasi */}
        <div className="flex min-h-[220px] max-h-[60vh] flex-col gap-2 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-2" aria-busy="true" aria-label="Memuat data mutasi">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg border border-neutral-100 p-3 dark:border-neutral-800"
                >
                  <div className="space-y-1.5">
                    <div className="skeleton-shimmer h-4 w-40 rounded" />
                    <div className="skeleton-shimmer h-3 w-28 rounded" />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="skeleton-shimmer h-5 w-14 rounded-full" />
                    <div className="skeleton-shimmer h-4 w-20 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : (!mutasiData || mutasiData.length === 0) ? (
            <div className="flex flex-1 items-center justify-center py-8 text-center text-neutral-500">
              Tidak ada data mutasi pada periode ini.
            </div>
          ) : (
            mutasiData.map((mutasi) => (
              <div 
                key={mutasi.id}
                className="flex items-center justify-between p-3 rounded-lg border border-neutral-100 dark:border-neutral-800"
              >
                <div className="flex flex-col">
                  <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                    {mutasi.keterangan || mutasi.kategori}
                  </span>
                  <span className="text-xs text-neutral-500">
                    {format(new Date(mutasi.tanggal), 'dd MMM yyyy, HH:mm', { locale: localeId })}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={mutasi.jenis === 'kredit' ? 'success' : 'warning'}>
                    {mutasi.jenis.toUpperCase()}
                  </Badge>
                  <span className={`font-bold text-sm ${mutasi.jenis === 'kredit' ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-500'}`}>
                    {mutasi.jenis === 'kredit' ? '+' : '-'} {formatCurrency(mutasi.nominal)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Saldo Akhir */}
        <div className="mt-2 flex flex-col sm:flex-row justify-between sm:items-center gap-2 p-4 rounded-xl border bg-brand-50 dark:bg-brand-950/30 border-brand-200 dark:border-brand-900/50">
          <span className="text-sm sm:text-base font-bold text-brand-700 dark:text-brand-400">
            TOTAL SALDO / TANGGUNGAN
          </span>
          <span className="text-lg sm:text-xl font-black text-brand-700 dark:text-brand-400">
            {formatCurrency(saldo)}
          </span>
        </div>
      </div>
    </Modal>
  );
}
