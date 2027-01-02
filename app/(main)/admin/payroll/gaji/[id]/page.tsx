'use client';

import { useState, useEffect, useMemo, use } from 'react';
import { useRouter } from 'next/navigation';
import { navigateBackOrDashboard } from '@/lib/navigation/safeBack';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mutasiApi, gajiApi, PayrollMutasi } from '@/lib/api/payroll';
import { kasApi, ActiveShiftItem } from '@/lib/api/kas';
import { gudangApi } from '@/lib/api/warehouse';

import { Card, Button, Modal, TextInput, TextareaInput, SelectInput, ModernPagination, MonthPicker, DataTable, type Column, Badge, PageLoadingSpinner } from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { useAuthStore } from '@/lib/auth';
import { useRealtimeQuery } from '@/lib/hooks/useRealtimeQuery';
import { IconArrowLeft, IconWallet, IconCheck, IconX, IconArrowUpRight, IconArrowDownLeft, IconClock, IconPrinter, IconFileText, IconCalendarEvent, IconChevronLeft, IconChevronRight, IconReceipt, IconHistory, IconPlus, IconLock } from '@tabler/icons-react';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isToday, addMonths, subMonths, isSameDay } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { toast } from 'sonner';

import { downloadOrShareFile } from '@/lib/utils/file-share';
import { queryKeys, invalidateFinanceMutation } from '@/lib/queryKeys';
import SlipGajiPreviewModal from '@/components/payroll/SlipGajiPreviewModal';
import MutasiPreviewModal from '@/components/payroll/MutasiPreviewModal';

function FinanceDetailAccessDenied() {
  return (
    <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-12 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">
        <IconLock className="h-8 w-8" />
      </div>
      <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">Akses Ditolak</h2>
      <p className="max-w-md text-neutral-500 dark:text-neutral-400">
        Halaman detail mutasi gaji hanya dapat diakses oleh Administrator atau Keuangan (Finance).
      </p>
    </div>
  );
}

export default function EmployeeMutasiDetail({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const userId = resolvedParams.id;
  const initialized = useAuthStore((state) => state.initialized);

  if (!initialized) {
    return <PageLoadingSpinner message="Memeriksa hak akses..." />;
  }

  return (
    <RoleGuard
      mode="page"
      roles={['admin', 'finance']}
      loadingFallback={<PageLoadingSpinner message="Memeriksa hak akses..." />}
      fallback={<FinanceDetailAccessDenied />}
    >
      <EmployeeMutasiDetailContent userId={userId} />
    </RoleGuard>
  );
}

function EmployeeMutasiDetailContent({ userId }: { userId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  
  const [page, setPage] = useState(1);
  const limit = 20;

  const { data: employeeProfile } = useQuery({
    queryKey: ['admin_payroll_employee_profile', userId],
    queryFn: () => mutasiApi.getEmployeeProfile(userId),
  });

  const { data: saldoData } = useQuery({
    queryKey: ['admin_payroll_saldo', userId],
    queryFn: () => mutasiApi.getSaldoByUserId(userId),
  });

  const { data: mutasiData, isLoading } = useQuery({
    queryKey: ['admin_payroll_mutasi', userId, { page }],
    queryFn: () => mutasiApi.getByUserId(userId, { page, limit }),
  });

  useRealtimeQuery({
    table: 'payroll_mutasi',
    filter: `user_id=eq.${userId}`,
    queryKeys: [
      queryKeys.payroll.adminBalances,
      queryKeys.payroll.adminSaldo,
      queryKeys.payroll.adminMutasi,
      queryKeys.payroll.adminMutasiMonth,
    ],
  });

  const list = mutasiData?.data || [];
  const totalItems = mutasiData?.total || 0;
  const totalPages = Math.ceil(totalItems / limit) || 1;
  const saldo = saldoData || 0;
  const profile = employeeProfile || (list.length > 0 ? list[0].profiles : null);

  // Gudang / Kasir query
  const { data: gudangRes } = useQuery({
    queryKey: ['warehouse-list'],
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
  });
  const gudangList = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);

  // Approve/Reject Modal State
  const [selectedMutasi, setSelectedMutasi] = useState<PayrollMutasi | null>(null);
  const [approveMetode, setApproveMetode] = useState<'TRANSFER' | 'CASH_KASIR'>('TRANSFER');
  const [approveGudangId, setApproveGudangId] = useState('');
  const [approveShiftId, setApproveShiftId] = useState('');

  // Cairkan Gaji Modal State
  const [isCairkanOpen, setIsCairkanOpen] = useState(false);
  const [cairkanNominal, setCairkanNominal] = useState('');
  const [cairkanKeterangan, setCairkanKeterangan] = useState('Pencairan Gaji');
  const [cairkanMetode, setCairkanMetode] = useState<'TRANSFER' | 'CASH_KASIR'>('TRANSFER');
  const [cairkanGudangId, setCairkanGudangId] = useState('');
  const [cairkanShiftId, setCairkanShiftId] = useState('');

  useEffect(() => {
    if (gudangList.length > 0) {
      const def = gudangList.find((g) => g.is_default) || gudangList[0];
      if (!cairkanGudangId && def?.id) setCairkanGudangId(def.id);
      if (!approveGudangId && def?.id) setApproveGudangId(def.id);
    }
  }, [gudangList, cairkanGudangId, approveGudangId]);

  // Active shifts query for approve modal
  const { data: approveShiftsRes } = useQuery({
    queryKey: ['active-shifts', approveGudangId],
    queryFn: () => kasApi.getActiveShifts(approveGudangId),
    enabled: approveMetode === 'CASH_KASIR' && !!approveGudangId,
  });
  const approveShifts = useMemo(() => approveShiftsRes?.data || [], [approveShiftsRes?.data]);

  // Active shifts query for cairkan modal
  const { data: cairkanShiftsRes } = useQuery({
    queryKey: ['active-shifts', cairkanGudangId],
    queryFn: () => kasApi.getActiveShifts(cairkanGudangId),
    enabled: cairkanMetode === 'CASH_KASIR' && !!cairkanGudangId,
  });
  const cairkanShifts = useMemo(() => cairkanShiftsRes?.data || [], [cairkanShiftsRes?.data]);

  useEffect(() => {
    if (approveShifts.length > 0) {
      if (!approveShiftId || !approveShifts.some(s => s.id === approveShiftId)) {
        setApproveShiftId(approveShifts[0].id);
      }
    } else {
      setApproveShiftId('');
    }
  }, [approveShifts, approveShiftId]);

  useEffect(() => {
    if (cairkanShifts.length > 0) {
      if (!cairkanShiftId || !cairkanShifts.some(s => s.id === cairkanShiftId)) {
        setCairkanShiftId(cairkanShifts[0].id);
      }
    } else {
      setCairkanShiftId('');
    }
  }, [cairkanShifts, cairkanShiftId]);
  
  const approveMutation = useMutation({
    mutationFn: (id: string) => {
      if (approveMetode === 'CASH_KASIR' && !approveShiftId) {
        throw new Error('Pilih shift kasir aktif terlebih dahulu.');
      }
      return mutasiApi.approvePenarikan(id, {
        disburseViaCashier: approveMetode === 'CASH_KASIR',
        gudangId: approveMetode === 'CASH_KASIR' ? approveGudangId : null,
        shiftId: approveMetode === 'CASH_KASIR' ? approveShiftId : null,
      });
    },
    onSuccess: () => {
      toast.success(approveMetode === 'CASH_KASIR' 
        ? 'Berhasil menyetujui & memotong saldo laci kasir' 
        : 'Berhasil menyetujui penarikan'
      );
      setSelectedMutasi(null);
      setApproveMetode('TRANSFER');
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminBalances });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasi });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminSaldo });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasiMonth });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminKasbon });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminPendingKasbonCount });
      invalidateFinanceMutation(queryClient);
    },
    onError: (err: any) => toast.error(err.message || 'Gagal menyetujui')
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => mutasiApi.rejectPenarikan(id),
    onSuccess: () => {
      toast.success('Berhasil menolak penarikan');
      setSelectedMutasi(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminBalances });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasi });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasiMonth });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminKasbon });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminPendingKasbonCount });
    },
    onError: (err: any) => toast.error(err.message || 'Gagal menolak')
  });

  const cairkanMutation = useMutation({
    mutationFn: () => {
      if (cairkanMetode === 'CASH_KASIR' && !cairkanShiftId) {
        throw new Error('Pilih shift kasir aktif terlebih dahulu.');
      }
      return mutasiApi.insertMutasi({
        user_id: userId,
        jenis: 'debit',
        kategori: 'pencairan',
        nominal: Number(cairkanNominal.replace(/\D/g, '')),
        keterangan: cairkanKeterangan,
        disburseViaCashier: cairkanMetode === 'CASH_KASIR',
        gudangId: cairkanMetode === 'CASH_KASIR' ? cairkanGudangId : null,
        shiftId: cairkanMetode === 'CASH_KASIR' ? cairkanShiftId : null,
      });
    },
    onSuccess: () => {
      toast.success(cairkanMetode === 'CASH_KASIR'
        ? 'Pencairan tunai kasir berhasil dicatat & saldo kasir terpotong'
        : 'Pencairan berhasil dicatat'
      );
      setIsCairkanOpen(false);
      setCairkanNominal('');
      setCairkanKeterangan('Pencairan Gaji');
      setCairkanMetode('TRANSFER');
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminBalances });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasi });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminSaldo });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasiMonth });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminKasbon });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminPendingKasbonCount });
      invalidateFinanceMutation(queryClient);
    },
    onError: (err: any) => toast.error(err.message || 'Gagal mencatat pencairan')
  });

  const handleCairkan = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(cairkanNominal.replace(/\D/g, ''));
    if (num <= 0) return toast.error('Nominal harus lebih dari 0');
    if (cairkanMetode === 'CASH_KASIR' && !cairkanShiftId) {
      return toast.error('Pilih shift kasir aktif terlebih dahulu');
    }
    cairkanMutation.mutate();
  };

  // Bonus Manual Modal State
  const [isBonusOpen, setIsBonusOpen] = useState(false);
  const [bonusNominal, setBonusNominal] = useState('');
  const [bonusKeterangan, setBonusKeterangan] = useState('Bonus Insentif');
  const [bonusJenis, setBonusJenis] = useState<'kredit' | 'debit'>('kredit');

  const bonusMutation = useMutation({
    mutationFn: () => mutasiApi.insertMutasi({
      user_id: userId,
      jenis: bonusJenis,
      kategori: 'lainnya',
      nominal: Number(bonusNominal.replace(/\D/g, '')),
      keterangan: bonusKeterangan,
      status: 'disetujui'
    }),
    onSuccess: () => {
      toast.success('Mutasi manual berhasil dicatat');
      setIsBonusOpen(false);
      setBonusNominal('');
      setBonusKeterangan('Bonus Insentif');
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminBalances });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasi });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminSaldo });
      queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasiMonth });
    },
    onError: (err: any) => toast.error(err.message || 'Gagal mencatat mutasi')
  });

  const handleBonus = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(bonusNominal.replace(/\D/g, ''));
    if (num <= 0) return toast.error('Nominal harus lebih dari 0');
    bonusMutation.mutate();
  };

  // Slip Gaji Modal
  const [isSlipOpen, setIsSlipOpen] = useState(false);
  const [slipPeriode, setSlipPeriode] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [isDownloadingSlip, setIsDownloadingSlip] = useState(false);
  const [selectedSlip, setSelectedSlip] = useState<any>(null);
  const [isSlipPreviewOpen, setIsSlipPreviewOpen] = useState(false);
  
  const [isMutasiPreviewOpen, setIsMutasiPreviewOpen] = useState(false);

  const [isDownloadingMutasi, setIsDownloadingMutasi] = useState(false);

  // Calendar Modal State
  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  const monthStart = startOfMonth(calendarMonth);
  const monthEnd = endOfMonth(calendarMonth);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const calendarDays = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

  const startDateStr = format(monthStart, 'yyyy-MM-dd');
  const endDateStr = format(monthEnd, 'yyyy-MM-dd');

  const { data: mutasiMonthData, isLoading: isLoadingMutasiMonth } = useQuery({
    queryKey: ['admin_payroll_mutasi_month', userId, startDateStr, endDateStr],
    queryFn: () => mutasiApi.getByUserIdByRange(userId, startDateStr, endDateStr),
    enabled: isCalendarModalOpen || isMutasiPreviewOpen,
  });

  const selectedDateEvents = useMemo(() => {
    if (!selectedDate || !mutasiMonthData) return [];
    return mutasiMonthData.filter(m => isSameDay(new Date(m.tanggal), selectedDate));
  }, [selectedDate, mutasiMonthData]);


  const handleDownloadSlip = async () => {
    setIsDownloadingSlip(true);
    const toastId = toast.loading('Mengambil data slip gaji...');
    try {
      const res = await gajiApi.getOrGenerateSlip(userId, slipPeriode);
      if (res.error) throw res.error;
      
      const slipData = res.data;
      if (!slipData?.id) {
        throw new Error('Data slip gaji tidak ditemukan untuk karyawan ini pada periode tersebut.');
      }

      setSelectedSlip(slipData);
      setIsSlipPreviewOpen(true);
      toast.dismiss(toastId);
      setIsSlipOpen(false); // Tutup modal pilih periode
    } catch (err: any) {
      toast.error(err.message || 'Terjadi kesalahan', { id: toastId });
    } finally {
      setIsDownloadingSlip(false);
    }
  };

  const columns: Column<PayrollMutasi>[] = [
    { 
      key: 'tanggal',
      header: 'Tanggal', 
      render: (row) => format(new Date(row.tanggal), 'd MMM yyyy, HH:mm', { locale: localeId }) 
    },
    { 
      key: 'kategori', 
      header: 'Kategori', 
      render: (row) => (
        <span className="capitalize text-neutral-600 dark:text-neutral-400">
          {row.kategori}
        </span>
      )
    },
    { 
      key: 'jenis', 
      header: 'Jenis', 
      render: (row) => (
        <Badge variant={row.jenis === 'kredit' ? 'success' : 'danger'}>
          {row.jenis === 'kredit' ? 'Masuk' : 'Keluar'}
        </Badge>
      )
    },
    { key: 'keterangan', header: 'Keterangan', render: (row) => row.keterangan || '-' },
    { 
      key: 'nominal', 
      header: 'Nominal', 
      render: (row) => (
        <span className={`font-bold ${
          row.status === 'pending' 
            ? 'text-amber-600 dark:text-amber-500' 
            : row.jenis === 'kredit' 
              ? 'text-emerald-600 dark:text-emerald-400' 
              : 'text-neutral-900 dark:text-white'
        }`}>
          {row.jenis === 'kredit' ? '' : '-'}Rp {row.nominal.toLocaleString('id-ID')}
        </span>
      )
    },
    { 
      key: 'status', 
      header: 'Status', 
      render: (row) => {
        let variant: 'warning' | 'success' | 'danger' | 'default' = 'default';
        if (row.status === 'pending') variant = 'warning';
        if (row.status === 'disetujui') variant = 'success';
        if (row.status === 'ditolak') variant = 'danger';
        
        return (
          <Badge variant={variant}>
            {row.status.charAt(0).toUpperCase() + row.status.slice(1)}
          </Badge>
        );
      }
    },
    { 
      key: 'aksi',
      header: 'Aksi', 
      render: (row) => {
        if (row.status === 'pending') {
          return (
             <Button 
                size="sm" 
                variant="primary" 
                className="bg-amber-500 hover:bg-amber-600 border-none px-3 py-1 text-xs"
                onClick={() => setSelectedMutasi(row)}
              >
                Proses
              </Button>
          );
        }
        return null;
      }
    }
  ];

  return (
    <div className="flex w-full flex-col gap-4 px-2 pt-2 pb-6 md:gap-6 md:px-4 md:pt-4 md:pb-20 lg:px-8 lg:pt-8">
      
      {/* Header */}
      <div className="flex items-center gap-3">
        <button 
          onClick={() => navigateBackOrDashboard(router, '/dashboard')}
          className="p-1 md:p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0"
        >
          <IconArrowLeft className="h-5 w-5 text-neutral-600 dark:text-neutral-400" />
        </button>
        <div className="flex items-center gap-2 md:gap-3">
          {profile && (
            <div className="h-9 w-9 md:h-11 md:w-11 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400 flex items-center justify-center font-bold text-base md:text-lg shrink-0">
              {profile.nama?.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="text-lg md:text-xl font-bold text-neutral-900 dark:text-white leading-tight capitalize">
              {profile ? profile.nama : 'Detail Mutasi Karyawan'}
            </h1>
            <p className="text-sm text-neutral-500 mt-0.5 hidden md:block">Kelola pencairan dan kasbon karyawan ini.</p>
          </div>
        </div>
      </div>

      {/* Saldo Card */}
      <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 md:p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-5 shadow-sm">
        <div className="flex flex-row items-center gap-4">
          <div className={`p-3.5 rounded-2xl ${
            saldo > 0 ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
            : saldo < 0 ? 'bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400'
            : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
          }`}>
            <IconWallet className="h-9 w-9 md:h-10 md:w-10" />
          </div>
          <div>
            <p className="text-xs md:text-sm font-medium text-neutral-500 uppercase tracking-wider mb-0.5 md:mb-1">
              {saldo < 0 ? 'Total Pinjaman/Kasbon' : 'Total Saldo Saat Ini'}
            </p>
            <h2 className={`text-2xl md:text-3xl font-black ${
              saldo > 0 ? 'text-emerald-600 dark:text-emerald-400' 
              : saldo < 0 ? 'text-rose-600 dark:text-rose-400'
              : 'text-neutral-900 dark:text-white'
            }`}>
              {saldo < 0 ? '-' : ''}Rp {Math.abs(saldo).toLocaleString('id-ID')}
            </h2>
          </div>
        </div>
        
        <div className="flex flex-col w-full md:w-auto gap-2 mt-2 md:mt-0">
          <Button 
            variant="primary" 
            className="w-full md:w-auto shadow-sm py-2.5"
            onClick={() => {
               // Pre-fill with positive saldo if any
               setCairkanNominal(saldo > 0 ? saldo.toString() : '');
               setIsCairkanOpen(true);
            }}
          >
            Cairkan / Beri Kasbon
          </Button>
          <Button 
            variant="secondary"
            leftIcon={<IconPlus size={16} />}
            className="w-full md:w-auto text-sm shadow-sm border border-neutral-300 dark:border-neutral-700 bg-white hover:bg-neutral-50 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200"
            onClick={() => setIsBonusOpen(true)}
          >
            Tambah Mutasi Manual
          </Button>
        </div>
      </div>

      {/* Transaction List */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Riwayat Mutasi</h2>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar w-full sm:w-auto">
            <Button 
              variant="secondary" 
              size="sm" 
              className="rounded-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 whitespace-nowrap shadow-sm text-xs sm:text-sm px-2.5 sm:px-3"
              leftIcon={<IconCalendarEvent size={16} />}
              onClick={() => setIsCalendarModalOpen(true)}
            >
              <span className="hidden min-[360px]:inline">Kalender</span>
            </Button>
            <Button 
              variant="secondary" 
              size="sm" 
              className="rounded-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 whitespace-nowrap shadow-sm text-xs sm:text-sm px-2.5 sm:px-3"
              leftIcon={<IconReceipt size={16} />}
              onClick={() => setIsSlipOpen(true)}
            >
              <span className="hidden min-[360px]:inline sm:hidden">Slip</span>
              <span className="hidden sm:inline">Slip Gaji</span>
            </Button>
            <Button 
              variant="secondary" 
              size="sm" 
              className="rounded-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 whitespace-nowrap shadow-sm text-xs sm:text-sm px-2.5 sm:px-3"
              leftIcon={<IconHistory size={16} />}
              onClick={() => setIsMutasiPreviewOpen(true)}
            >
              <span className="hidden min-[360px]:inline sm:hidden">Mutasi</span>
              <span className="hidden sm:inline">Lihat Mutasi</span>
            </Button>
          </div>
        </div>
        
        {/* Desktop Table Layout */}
        <div className="hidden lg:flex overflow-hidden flex-col rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-neutral-500">Memuat data...</div>
          ) : !list || list.length === 0 ? (
            <div className="p-8 text-center text-sm text-neutral-500">Belum ada riwayat mutasi.</div>
          ) : (
            <div className="flex flex-1 flex-col">
              <DataTable 
                columns={columns}
                data={list}
                keyField="id"
                className="border-none flex-1"
              />
              {totalPages > 1 && (
                <ModernPagination
                  page={page}
                  totalPages={totalPages}
                  total={totalItems}
                  limit={limit}
                  onPageChange={setPage}
                />
              )}
            </div>
          )}
        </div>

        {/* Mobile Card Layout */}
        <div className="flex lg:hidden bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-3xl p-2 sm:p-5 shadow-sm flex-col">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-neutral-500">Memuat data...</div>
          ) : !list || list.length === 0 ? (
            <div className="p-8 text-center text-sm text-neutral-500">Belum ada riwayat mutasi.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {list.map((item: PayrollMutasi, index: number) => (
                <div 
                  key={item.id} 
                  className={`p-3 md:p-4 flex flex-row items-center justify-between gap-3 transition-all rounded-2xl hover:bg-neutral-50 dark:hover:bg-neutral-800/50 ${
                    item.status === 'pending' ? 'bg-amber-50/50 dark:bg-amber-900/10' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                      item.status === 'pending' 
                        ? 'bg-amber-100 text-amber-600 dark:bg-amber-900/30' 
                        : item.jenis === 'kredit' 
                          ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30' 
                          : 'bg-rose-100 text-rose-600 dark:bg-rose-900/30'
                    }`}>
                      {item.status === 'pending' ? (
                        <IconClock className="h-5 w-5" />
                      ) : item.jenis === 'kredit' ? (
                        <IconArrowDownLeft className="h-5 w-5" />
                      ) : (
                        <IconArrowUpRight className="h-5 w-5" />
                      )}
                    </div>
                    
                    <div className="min-w-0 flex-1 truncate">
                      <p className="font-bold text-sm text-neutral-900 dark:text-white truncate group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
                        {item.keterangan || 'Tanpa Keterangan'}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <p className="text-[11px] text-neutral-500">
                          {format(new Date(item.tanggal), 'd MMM yyyy, HH:mm', { locale: localeId })}
                        </p>
                        <span className="text-neutral-300 dark:text-neutral-700 text-[10px]">•</span>
                        <Badge variant="default" className="text-[9px] px-1.5 py-0 min-h-0 h-4 capitalize tracking-wide font-medium bg-neutral-100 border-none text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                          {item.kategori}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-4 shrink-0">
                    <div className="text-right">
                      <p className={`text-sm md:text-base font-black ${
                        item.status === 'pending' 
                          ? 'text-amber-600 dark:text-amber-500' 
                          : item.jenis === 'kredit' 
                            ? 'text-emerald-600 dark:text-emerald-400' 
                            : 'text-rose-600 dark:text-rose-400'
                      }`}>
                        {item.jenis === 'kredit' ? '' : '-'}Rp {item.nominal.toLocaleString('id-ID')}
                      </p>
                      {item.status !== 'disetujui' && (
                        <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-0.5">
                          {item.status}
                        </p>
                      )}
                    </div>
                    
                    {item.status === 'pending' && (
                      <Button 
                        size="sm" 
                        variant="primary" 
                        className="shrink-0 bg-amber-500 hover:bg-amber-600 border-none px-3 py-1 min-h-0 text-xs mt-1 sm:mt-0"
                        onClick={() => setSelectedMutasi(item)}
                      >
                        Proses
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              
              {totalPages > 1 && (
                <div className="mt-2 pt-4 border-t border-neutral-100 dark:border-neutral-800">
                  <ModernPagination page={page} totalPages={totalPages} total={totalItems} limit={limit} onPageChange={setPage} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal Persetujuan Kasbon */}
      <Modal
        isOpen={!!selectedMutasi}
        onClose={() => {
          setSelectedMutasi(null);
          setApproveMetode('TRANSFER');
        }}
        title="Persetujuan Penarikan / Kasbon"
      >
        {selectedMutasi && (
          <div className="mt-4 flex flex-col gap-4">
            <div className="bg-neutral-50 dark:bg-neutral-800 p-4 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <p className="text-sm text-neutral-500 mb-1">Nominal Pengajuan</p>
              <p className="text-2xl font-black text-neutral-900 dark:text-white mb-4">
                Rp {selectedMutasi.nominal.toLocaleString('id-ID')}
              </p>
              <p className="text-sm text-neutral-500 mb-1">Keterangan</p>
              <p className="text-sm font-medium text-neutral-900 dark:text-white mb-4">
                {selectedMutasi.keterangan || '-'}
              </p>

              {/* Saldo Prediction */}
              <div className="border-t border-neutral-200 dark:border-neutral-700 pt-4 mt-2">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-neutral-500">Saldo Saat Ini</span>
                  <span className="text-sm font-bold text-neutral-900 dark:text-white">
                    {saldo < 0 ? '-' : ''}Rp {Math.abs(saldo).toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm text-neutral-500">Penarikan</span>
                  <span className="text-sm font-bold text-rose-600 dark:text-rose-400">
                    - Rp {selectedMutasi.nominal.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between items-center mt-3 pt-3 border-t border-dashed border-neutral-300 dark:border-neutral-600">
                  <span className="text-sm font-bold text-neutral-900 dark:text-white">Prediksi Saldo Baru</span>
                  <span className={`text-lg font-black ${
                    (saldo - selectedMutasi.nominal) < 0 
                      ? 'text-rose-600 dark:text-rose-400' 
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}>
                    {(saldo - selectedMutasi.nominal) < 0 ? '-' : ''}Rp {Math.abs(saldo - selectedMutasi.nominal).toLocaleString('id-ID')}
                  </span>
                </div>
                {(saldo - selectedMutasi.nominal) < 0 && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-2 text-right">
                    ⚠️ Karyawan akan berhutang pada perusahaan
                  </p>
                )}
              </div>
            </div>
            
            <PayoutMethodSelector
              label="Metode Pembayaran ke Karyawan:"
              transferSubtitle=""
              cashLabel="💵 Tunai Laci Kasir"
              cashSubtitle=""
              extraCashNote="Saldo laci kasir terpilih akan otomatis terpotong di POS dan tidak akan tercatat dobel saat tutup shift."
              metode={approveMetode}
              onMetodeChange={setApproveMetode}
              gudangId={approveGudangId}
              onGudangChange={(val) => {
                setApproveGudangId(val);
                setApproveShiftId('');
              }}
              gudangList={gudangList}
              shiftId={approveShiftId}
              onShiftChange={setApproveShiftId}
              shifts={approveShifts}
            />

            <p className="text-sm text-neutral-500 text-center mt-2">
              Pilih tindakan untuk pengajuan dana ini. Jika disetujui, saldo karyawan akan otomatis terpotong.
            </p>

            <div className="mt-2 flex gap-2">
              <Button
                variant="danger"
                size="sm"
                type="button"
                className="flex-1 whitespace-nowrap"
                leftIcon={<IconX size={16} />}
                onClick={() => rejectMutation.mutate(selectedMutasi.id)}
                disabled={rejectMutation.isPending || approveMutation.isPending}
              >
                Tolak
              </Button>
              <Button
                variant="success-solid"
                size="sm"
                type="button"
                className="flex-1 whitespace-nowrap"
                leftIcon={<IconCheck size={16} />}
                onClick={() => approveMutation.mutate(selectedMutasi.id)}
                disabled={
                  rejectMutation.isPending ||
                  approveMutation.isPending ||
                  (approveMetode === 'CASH_KASIR' && !approveShiftId)
                }
              >
                Setujui
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Cairkan Dana */}
      <CairkanDanaModal
        isOpen={isCairkanOpen}
        onClose={() => {
          setIsCairkanOpen(false);
          setCairkanKeterangan('Pencairan Gaji');
          setCairkanMetode('TRANSFER');
        }}
        onSubmit={handleCairkan}
        metode={cairkanMetode}
        onMetodeChange={setCairkanMetode}
        gudangId={cairkanGudangId}
        onGudangChange={(val) => {
          setCairkanGudangId(val);
          setCairkanShiftId('');
        }}
        gudangList={gudangList}
        shiftId={cairkanShiftId}
        onShiftChange={setCairkanShiftId}
        shifts={cairkanShifts}
        nominal={cairkanNominal}
        onNominalChange={setCairkanNominal}
        keterangan={cairkanKeterangan}
        onKeteranganChange={setCairkanKeterangan}
        isPending={cairkanMutation.isPending}
      />

      {/* Modal Cetak Slip Gaji */}
      <SlipGajiPeriodeModal
        isOpen={isSlipOpen}
        onClose={() => setIsSlipOpen(false)}
        profileNama={profile?.nama}
        periode={slipPeriode}
        onPeriodeChange={setSlipPeriode}
        onDownload={handleDownloadSlip}
        isDownloading={isDownloadingSlip}
      />

      {/* Modal Kalender Mutasi */}
      <CalendarMutasiModal
        isOpen={isCalendarModalOpen}
        onClose={() => {
          setIsCalendarModalOpen(false);
          setSelectedDate(null);
        }}
        profileNama={profile?.nama}
        calendarMonth={calendarMonth}
        setCalendarMonth={setCalendarMonth}
        calendarDays={calendarDays}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
        mutasiMonthData={mutasiMonthData}
        selectedDateEvents={selectedDateEvents}
        isLoading={isLoadingMutasiMonth}
      />

      {/* Modal Tambah Bonus / Mutasi Manual */}
      <Modal
        isOpen={isBonusOpen}
        onClose={() => setIsBonusOpen(false)}
        title="Tambah Mutasi Manual"
      >
        <form onSubmit={handleBonus} className="flex flex-col gap-4 mt-4">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800/50 text-sm">
            Fitur ini untuk memberikan bonus manual atau memotong saldo secara khusus di luar sistem absensi.
          </div>
          
          <SelectInput
            label="Jenis Mutasi"
            value={bonusJenis}
            onChange={(v) => setBonusJenis(v as 'kredit' | 'debit')}
            options={[
              { label: 'Bonus / Insentif (Menambah Saldo Gaji)', value: 'kredit' },
              { label: 'Potongan Manual (Mengurangi Saldo Gaji)', value: 'debit' }
            ]}
            required
          />

          <TextInput
            label="Nominal (Rp)"
            value={bonusNominal}
            onChange={(e) => {
              const num = e.target.value.replace(/\D/g, '');
              setBonusNominal(num ? Number(num).toLocaleString('id-ID') : '');
            }}
            placeholder="0"
            required
            className="text-lg font-bold"
          />
          
          <TextInput
            label="Keterangan"
            value={bonusKeterangan}
            onChange={(e) => setBonusKeterangan(e.target.value)}
            placeholder={bonusJenis === 'kredit' ? 'Contoh: Bonus Target Penjualan' : 'Contoh: Denda Barang Hilang'}
            required
          />
          
          <div className="mt-4 flex justify-end gap-2">
            <Button
              variant="subtle"
              size="sm"
              type="button"
              onClick={() => setIsBonusOpen(false)}
              className="whitespace-nowrap"
            >
              Batal
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              disabled={bonusMutation.isPending}
              className="whitespace-nowrap"
            >
              {bonusMutation.isPending ? 'Menyimpan...' : 'Simpan Mutasi'}
            </Button>
          </div>
        </form>
      </Modal>

      <SlipGajiPreviewModal 
        isOpen={isSlipPreviewOpen} 
        onClose={() => setIsSlipPreviewOpen(false)} 
        slip={selectedSlip} 
      />

      <MutasiPreviewModal
        isOpen={isMutasiPreviewOpen}
        onClose={() => setIsMutasiPreviewOpen(false)}
        mutasiData={mutasiMonthData}
        startDateStr={startDateStr}
        endDateStr={endDateStr}
        saldo={saldo}
        userId={userId}
        namaKaryawan={profile?.nama || 'Karyawan'}
        calendarMonth={calendarMonth}
        onChangeMonth={setCalendarMonth}
        isLoading={isLoadingMutasiMonth}
      />
    </div>
  );
}

interface PayoutMethodSelectorProps {
  label: string;
  transferSubtitle: string;
  cashLabel: string;
  cashSubtitle: string;
  extraCashNote: string;
  metode: 'TRANSFER' | 'CASH_KASIR';
  onMetodeChange: (metode: 'TRANSFER' | 'CASH_KASIR') => void;
  gudangId: string;
  onGudangChange: (gudangId: string) => void;
  gudangList: Array<{ id: string; nama: string; kode_gudang: string }>;
  shiftId: string;
  onShiftChange: (shiftId: string) => void;
  shifts: Array<{ id: string; kasir_name: string; start_time: string }>;
}

function PayoutMethodSelector({
  label,
  transferSubtitle,
  cashLabel,
  cashSubtitle,
  extraCashNote,
  metode,
  onMetodeChange,
  gudangId,
  onGudangChange,
  gudangList,
  shiftId,
  onShiftChange,
  shifts,
}: PayoutMethodSelectorProps) {
  return (
    <div className="flex flex-col gap-2 p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
      <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">{label}</label>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onMetodeChange('TRANSFER')}
          className={`p-2.5 text-xs font-medium rounded-lg border text-left transition-all ${
            metode === 'TRANSFER'
              ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'
          }`}
        >
          🏦 {transferSubtitle ? 'Transfer / Non-Kasir' : 'Transfer / Rekening'}
          {transferSubtitle && (
            <span className="block text-[10px] text-neutral-500 mt-0.5">{transferSubtitle}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onMetodeChange('CASH_KASIR')}
          className={`p-2.5 text-xs font-medium rounded-lg border text-left transition-all ${
            metode === 'CASH_KASIR'
              ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700'
          }`}
        >
          {cashLabel}
          {cashSubtitle && (
            <span className="block text-[10px] text-neutral-500 mt-0.5">{cashSubtitle}</span>
          )}
        </button>
      </div>

      {metode === 'CASH_KASIR' && (
        <div className="mt-2 space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-700">
          <SelectInput
            label="Pilih Lokasi Kasir Toko"
            value={gudangId}
            onChange={onGudangChange}
            options={gudangList.map((g) => ({
              label: `${g.nama} (${g.kode_gudang})`,
              value: g.id,
            }))}
            required
          />

          {shifts.length > 0 ? (
            <SelectInput
              label="Pilih Kasir / Shift Aktif"
              value={shiftId}
              onChange={onShiftChange}
              options={shifts.map((s) => ({
                label: `${s.kasir_name} (Buka: ${format(new Date(s.start_time), 'HH:mm', { locale: localeId })})`,
                value: s.id,
              }))}
              required
            />
          ) : (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
              ⚠️ Tidak ada kasir yang sedang buka shift di cabang ini. Silakan minta kasir buka shift di POS terlebih dahulu atau gunakan metode Transfer.
            </div>
          )}

          <p className="text-[11px] text-amber-700 dark:text-amber-400">ℹ️ {extraCashNote}</p>
        </div>
      )}
    </div>
  );
}

interface CalendarMutasiEvent {
  id: string;
  tanggal: string;
  jenis: string;
  kategori?: string | null;
  keterangan?: string | null;
  nominal: number;
}

interface CalendarMutasiModalProps {
  isOpen: boolean;
  onClose: () => void;
  profileNama?: string | null;
  calendarMonth: Date;
  setCalendarMonth: (d: Date) => void;
  calendarDays: Date[];
  selectedDate: Date | null;
  setSelectedDate: (d: Date) => void;
  mutasiMonthData?: CalendarMutasiEvent[];
  selectedDateEvents: CalendarMutasiEvent[];
  isLoading: boolean;
}

function CalendarMutasiModal({
  isOpen,
  onClose,
  profileNama,
  calendarMonth,
  setCalendarMonth,
  calendarDays,
  selectedDate,
  setSelectedDate,
  mutasiMonthData,
  selectedDateEvents,
  isLoading,
}: CalendarMutasiModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Kalender Mutasi${profileNama ? ` — ${profileNama}` : ''}`}
      isBottomSheetOnMobile={true}
    >
      <div className="flex flex-col mt-2">
        <div className="flex items-center justify-between mb-4">
          <button
            onClick={() => setCalendarMonth(subMonths(calendarMonth, 1))}
            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <IconChevronLeft className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
          </button>
          <h3 className="font-bold text-neutral-900 dark:text-white capitalize">
            {format(calendarMonth, 'MMMM yyyy', { locale: localeId })}
          </h3>
          <button
            onClick={() => setCalendarMonth(addMonths(calendarMonth, 1))}
            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <IconChevronRight className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 mb-2">
          {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day) => (
            <div
              key={day}
              className="text-center text-[10px] font-bold text-neutral-400 dark:text-neutral-500"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {calendarDays.map((day, idx) => {
            const isCurrentMonth = isSameMonth(day, calendarMonth);
            const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
            const isTodayDate = isToday(day);
            const dayEvents =
              mutasiMonthData?.filter((m) => isSameDay(new Date(m.tanggal), day)) || [];

            return (
              <button
                key={idx}
                onClick={() => setSelectedDate(day)}
                className={`
                  aspect-square p-1 flex flex-col items-center justify-start rounded-lg border transition-all
                  ${!isCurrentMonth ? 'opacity-30 border-transparent' : 'border-transparent hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}
                  ${isSelected ? 'ring-2 ring-brand-500 bg-brand-50/50 dark:bg-brand-900/20' : ''}
                  ${isTodayDate && !isSelected ? 'bg-neutral-100 dark:bg-neutral-800' : ''}
                `}
              >
                <span
                  className={`text-xs ${isTodayDate ? 'font-bold text-brand-600 dark:text-brand-400' : 'font-medium text-neutral-700 dark:text-neutral-300'}`}
                >
                  {format(day, 'd')}
                </span>

                <div className="mt-auto flex flex-wrap gap-0.5 justify-center pb-1 px-0.5">
                  {dayEvents.map((m) => (
                    <div
                      key={m.id}
                      className={`w-1.5 h-1.5 rounded-full ${m.jenis === 'kredit' ? 'bg-emerald-500' : 'bg-orange-500'}`}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {isLoading && (
          <div className="mt-4 flex justify-center">
            <div className="h-5 w-5 rounded-full border-2 border-neutral-200 border-t-brand-500 animate-spin"></div>
          </div>
        )}

        <div className="flex justify-center gap-4 mt-4 pt-4 border-t border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-medium">
              Penerimaan/Gaji
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-orange-500" />
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-medium">
              Penarikan/Kasbon
            </span>
          </div>
        </div>

        {selectedDate && (
          <div className="mt-4 bg-neutral-50 dark:bg-neutral-900/50 rounded-xl p-4 border border-neutral-100 dark:border-neutral-800 animate-in fade-in slide-in-from-top-2">
            <h4 className="font-bold text-sm text-neutral-900 dark:text-white mb-3 capitalize">
              {format(selectedDate, 'EEEE, d MMMM yyyy', { locale: localeId })}
            </h4>

            {selectedDateEvents.length > 0 ? (
              <div className="flex flex-col gap-2">
                {selectedDateEvents.map((m) => (
                  <div
                    key={m.id}
                    className="flex justify-between items-center bg-white dark:bg-neutral-800 p-3 rounded-lg border border-neutral-100 dark:border-neutral-700 shadow-sm"
                  >
                    <div>
                      <p className="font-semibold text-xs text-neutral-900 dark:text-white">
                        {m.keterangan ||
                          (m.kategori === 'gaji' ? 'Penerimaan Gaji' : 'Penarikan Dana')}
                      </p>
                      <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                        Jam {format(new Date(m.tanggal), 'HH:mm')}
                      </p>
                    </div>
                    <span
                      className={`font-bold text-sm ${m.jenis === 'kredit' ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-500'}`}
                    >
                      {m.jenis === 'kredit' ? '+' : '-'} Rp {m.nominal.toLocaleString('id-ID')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-4">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Tidak ada transaksi mutasi pada tanggal ini.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

interface CairkanDanaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  metode: 'TRANSFER' | 'CASH_KASIR';
  onMetodeChange: (metode: 'TRANSFER' | 'CASH_KASIR') => void;
  gudangId: string;
  onGudangChange: (gudangId: string) => void;
  gudangList: Array<{ id: string; nama: string; kode_gudang: string }>;
  shiftId: string;
  onShiftChange: (shiftId: string) => void;
  shifts: Array<{ id: string; kasir_name: string; start_time: string }>;
  nominal: string;
  onNominalChange: (val: string) => void;
  keterangan: string;
  onKeteranganChange: (val: string) => void;
  isPending: boolean;
}

function CairkanDanaModal({
  isOpen,
  onClose,
  onSubmit,
  metode,
  onMetodeChange,
  gudangId,
  onGudangChange,
  gudangList,
  shiftId,
  onShiftChange,
  shifts,
  nominal,
  onNominalChange,
  keterangan,
  onKeteranganChange,
  isPending,
}: CairkanDanaModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Pencairan Dana / Beri Kasbon">
      <form onSubmit={onSubmit} className="flex flex-col gap-4 mt-4">
        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50 text-sm">
          Gunakan fitur ini saat Anda memberikan dana (transfer/cash) ke karyawan. Transaksi ini akan memotong saldo karyawan (menjadi Kasbon jika saldo kurang).
        </div>

        <PayoutMethodSelector
          label="Metode Pencairan Dana:"
          transferSubtitle="Kas kantor / transfer bank"
          cashLabel="💵 Tunai Laci Kasir POS"
          cashSubtitle="Potong kasir & bebas dobel"
          extraCashNote="Saldo laci kasir terpilih akan otomatis terpotong di POS dan tidak akan tercatat dobel saat tutup shift."
          metode={metode}
          onMetodeChange={onMetodeChange}
          gudangId={gudangId}
          onGudangChange={onGudangChange}
          gudangList={gudangList}
          shiftId={shiftId}
          onShiftChange={onShiftChange}
          shifts={shifts}
        />

        <TextInput
          label="Nominal (Rp)"
          value={nominal}
          onChange={(e) => {
            const num = e.target.value.replace(/\D/g, '');
            onNominalChange(num ? Number(num).toLocaleString('id-ID') : '');
          }}
          placeholder="0"
          required
          className="text-lg font-bold"
        />

        <TextInput
          label="Keterangan"
          value={keterangan}
          onChange={(e) => onKeteranganChange(e.target.value)}
          required
        />

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="subtle" size="sm" type="button" onClick={onClose} className="whitespace-nowrap">
            Batal
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            disabled={isPending || (metode === 'CASH_KASIR' && !shiftId)}
            className="whitespace-nowrap"
          >
            {isPending ? 'Mencatat...' : 'Catat Pencairan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface SlipGajiPeriodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  profileNama?: string | null;
  periode: string;
  onPeriodeChange: (val: string) => void;
  onDownload: () => void;
  isDownloading: boolean;
}

function SlipGajiPeriodeModal({
  isOpen,
  onClose,
  profileNama,
  periode,
  onPeriodeChange,
  onDownload,
  isDownloading,
}: SlipGajiPeriodeModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Cetak Slip Gaji" isBottomSheetOnMobile={true}>
      <div className="mt-2 flex flex-col gap-4">
        <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 p-3 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 text-xs sm:text-sm flex items-start gap-2.5">
          <IconFileText className="w-5 h-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
          <div>
            <p className="font-semibold text-neutral-900 dark:text-white">Unduh Slip Gaji Karyawan</p>
            <p className="text-neutral-600 dark:text-neutral-300 text-xs mt-0.5">
              Pilih periode bulan untuk mengunduh slip gaji{' '}
              {profileNama ? (
                <span className="font-semibold text-neutral-900 dark:text-white">{profileNama}</span>
              ) : (
                'karyawan ini'
              )}
              .
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <MonthPicker variant="inline" value={periode} onChange={onPeriodeChange} />
        </div>

        <div className="flex justify-end gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
          <Button variant="subtle" size="sm" type="button" onClick={onClose} className="whitespace-nowrap">
            Batal
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="button"
            onClick={onDownload}
            disabled={isDownloading}
            leftIcon={<IconPrinter size={16} />}
            className="whitespace-nowrap"
          >
            {isDownloading ? 'Memuat...' : 'Lihat Slip Gaji'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
