'use client';

import { DataTable, Badge, ModernPagination, Button, type Column } from '@/components/ui';
import {
  IconAlertTriangle,
  IconCalendarEvent,
  IconCheck,
  IconChevronRight,
  IconClock,
  IconMapPin,
  IconPhoto,
  IconX,
} from '@tabler/icons-react';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import {
  type BandingAbsen,
  type StatusBanding,
  JENIS_BANDING_LABEL,
  formatTimeWibHHmm,
} from '@/lib/api/payroll';

interface BandingAbsenTableProps {
  list: BandingAbsen[];
  isLoadingList: boolean;
  isErrorList?: boolean;
  onRetry?: () => void;
  page: number;
  totalPages: number;
  totalItems: number;
  limit: number;
  setPage: (page: number) => void;
  onSelectItem: (item: BandingAbsen) => void;
}

function getBandingStatusBadge(status: StatusBanding) {
  switch (status) {
    case 'disetujui':
      return (
        <Badge variant="success">
          <IconCheck size={12} className="mr-1" /> Disetujui
        </Badge>
      );
    case 'ditolak':
      return (
        <Badge variant="danger">
          <IconX size={12} className="mr-1" /> Ditolak
        </Badge>
      );
    case 'dibatalkan':
      return <Badge variant="default">Dibatalkan</Badge>;
    case 'pending':
    default:
      return (
        <Badge variant="warning">
          <IconClock size={12} className="mr-1" /> Pending
        </Badge>
      );
  }
}

function formatRingkasanJam(item: BandingAbsen) {
  const usulanMasuk = formatTimeWibHHmm(item.waktu_masuk_diajukan);
  const usulanPulang = formatTimeWibHHmm(item.waktu_pulang_diajukan);
  const setujuMasuk = formatTimeWibHHmm(item.waktu_masuk_disetujui);
  const setujuPulang = formatTimeWibHHmm(item.waktu_pulang_disetujui);

  const usulanText =
    item.jenis_banding === 'lupa_pulang'
      ? `Pulang ${usulanPulang || '--:--'}`
      : item.jenis_banding === 'koreksi_masuk'
        ? `Masuk ${usulanMasuk || '--:--'}`
        : `${usulanMasuk || '--:--'} - ${usulanPulang || 'Belum Pulang'}`;

  const sebelumText = item.status_hadir_sebelum
    ? `${item.status_hadir_sebelum.toUpperCase()} (${formatTimeWibHHmm(item.waktu_masuk_sebelum) || '--:--'} - ${formatTimeWibHHmm(item.waktu_pulang_sebelum) || '--:--'})`
    : 'Belum ada data';

  const disetujuiText =
    item.status === 'disetujui'
      ? item.jenis_banding === 'lupa_pulang'
        ? `Pulang ${setujuPulang || '--:--'}`
        : item.jenis_banding === 'koreksi_masuk'
          ? `Masuk ${setujuMasuk || '--:--'}`
          : `${setujuMasuk || '--:--'} - ${setujuPulang || '--:--'}`
      : null;

  return { sebelumText, usulanText, disetujuiText };
}

export function BandingAbsenTable({
  list,
  isLoadingList,
  isErrorList,
  onRetry,
  page,
  totalPages,
  totalItems,
  limit,
  setPage,
  onSelectItem,
}: BandingAbsenTableProps) {
  const columns: Column<BandingAbsen>[] = [
    {
      key: 'tanggal',
      header: 'Tanggal',
      render: (row) => (
        <span className="font-medium text-neutral-900 dark:text-white whitespace-nowrap">
          {format(new Date(row.tanggal), 'dd MMM yyyy', { locale: idLocale })}
        </span>
      ),
    },
    {
      key: 'nama',
      header: 'Karyawan',
      render: (row) => (
        <div className="flex flex-col">
          <span className="font-medium text-neutral-900 dark:text-white">
            {row.profiles?.nama || 'Unknown'}
          </span>
          {(row.lokasi_disetujui?.nama || row.lokasi_diajukan?.nama) && (
            <span className="inline-flex items-center gap-1 text-[11px] text-teal-700 dark:text-teal-400">
              <IconMapPin size={11} />
              {row.lokasi_disetujui?.nama || row.lokasi_diajukan?.nama}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'jenis',
      header: 'Jenis Banding',
      render: (row) => (
        <span className="inline-flex items-center rounded-lg bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
          {JENIS_BANDING_LABEL[row.jenis_banding]}
        </span>
      ),
    },
    {
      key: 'perbandingan',
      header: 'Sebelum -> Usulan',
      render: (row) => {
        const { sebelumText, usulanText, disetujuiText } = formatRingkasanJam(row);
        return (
          <div className="flex flex-col gap-0.5 text-xs">
            <span className="text-[11px] text-neutral-500 font-mono">Sblm: {sebelumText}</span>
            <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
              Usul: {usulanText}
            </span>
            {disetujuiText && (
              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                Final: {disetujuiText}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'alasan',
      header: 'Alasan & Bukti',
      render: (row) => (
        <div className="flex flex-col gap-1 max-w-[260px]">
          <p className="line-clamp-2 text-xs text-neutral-700 dark:text-neutral-300">
            {row.alasan}
          </p>
          {row.bukti_path && (
            <span className="inline-flex w-fit items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400">
              <IconPhoto size={12} /> Ada lampiran foto
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => getBandingStatusBadge(row.status),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (row) => (
        <Button
          type="button"
          size="sm"
          variant={row.status === 'pending' ? 'primary' : 'subtle'}
          onClick={(e) => {
            e.stopPropagation();
            onSelectItem(row);
          }}
          className="whitespace-nowrap"
        >
          {row.status === 'pending' ? 'Tinjau' : 'Detail'}
        </Button>
      ),
    },
  ];

  return (
    <>
      {/* Desktop Table View */}
      <div className="hidden lg:flex overflow-hidden flex-col min-h-[460px] rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        {isLoadingList ? (
          <div className="flex flex-col gap-2 p-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 w-full animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
            ))}
          </div>
        ) : isErrorList ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-rose-500">
            <IconAlertTriangle className="mb-2 h-10 w-10 opacity-70 text-rose-500" />
            <p className="font-semibold text-neutral-800 dark:text-neutral-200">Gagal memuat data banding absen</p>
            <p className="text-xs text-neutral-500 mt-1 mb-4">Terjadi kesalahan koneksi atau jaringan.</p>
            {onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Coba Lagi
              </Button>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
            <DataTable
              columns={columns}
              data={list}
              keyField="id"
              className="border-none flex-1"
              onRowClick={onSelectItem}
              emptyState={
                <div className="flex flex-col items-center justify-center p-8 text-center text-neutral-500 dark:text-neutral-400">
                  <IconCalendarEvent className="mb-2 h-10 w-10 opacity-20" />
                  <p>Tidak ada pengajuan banding absen yang ditemukan.</p>
                </div>
              }
            />

            <ModernPagination
              page={page}
              totalPages={totalPages}
              total={totalItems}
              limit={limit}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>

      {/* Mobile Card Layout */}
      <div className="block space-y-3 lg:hidden">
        {isLoadingList ? (
          <div className="flex flex-col gap-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-28 w-full animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
            ))}
          </div>
        ) : isErrorList ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900 text-rose-500">
            <IconAlertTriangle className="mb-2 h-10 w-10 opacity-70 text-rose-500" />
            <p className="font-semibold text-neutral-800 dark:text-neutral-200">Gagal memuat data banding absen</p>
            {onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry} className="mt-3">
                Coba Lagi
              </Button>
            )}
          </div>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900 text-neutral-500 dark:text-neutral-400">
            <IconCalendarEvent className="mb-2 h-10 w-10 opacity-20" />
            <p>Tidak ada pengajuan banding absen yang ditemukan.</p>
          </div>
        ) : (
          <>
            {list.map((item) => {
              const { usulanText } = formatRingkasanJam(item);
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectItem(item)}
                  className="group flex cursor-pointer flex-col gap-2 rounded-2xl border border-neutral-200/60 bg-white/70 p-3.5 shadow-sm backdrop-blur-xl transition-all hover:bg-neutral-50/90 active:scale-[0.98] dark:border-neutral-800/60 dark:bg-neutral-900/60 dark:hover:bg-neutral-800/80"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                        {item.profiles?.nama || 'Unknown'}
                      </h3>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {format(new Date(item.tanggal), 'dd MMM yyyy', { locale: idLocale })} · {JENIS_BANDING_LABEL[item.jenis_banding]}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {getBandingStatusBadge(item.status)}
                      <IconChevronRight size={16} className="text-neutral-400" />
                    </div>
                  </div>

                  <p className="font-mono text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    Usulan: {usulanText}
                  </p>
                  <p className="line-clamp-2 text-xs text-neutral-600 dark:text-neutral-400">
                    {item.alasan}
                  </p>
                </div>
              );
            })}

            {totalPages > 1 && (
              <ModernPagination
                page={page}
                totalPages={totalPages}
                total={totalItems}
                limit={limit}
                onPageChange={setPage}
                className="sticky bottom-0 z-20 -mx-4 mt-4 rounded-none border-x-0 border-b-0 shadow-[0_-10px_30px_-15px_rgba(0,0,0,0.1)]"
              />
            )}
          </>
        )}
      </div>
    </>
  );
}
