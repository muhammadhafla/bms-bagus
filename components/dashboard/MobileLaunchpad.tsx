'use client';

import {
  IconPackage,
  IconTruck,
  IconClipboardCheck,
  IconTags,
  IconChartBar,
  IconPrinter,
  IconReport,
  IconClock,
  IconWallet,
  IconReceipt,
  IconBuildingWarehouse,
  IconUserCheck,
  IconShieldLock,
  IconBrandWhatsapp,
  IconCamera,
} from '@tabler/icons-react';
import Link from 'next/link';
import Image from 'next/image';
import { DashboardStats, LowStockItem, RecentTransaction } from '@/lib/api';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/lib/auth';
import { useState } from 'react';
import { TransactionModal } from './TransactionModal';
import { formatTimeWIB, formatDateWIB } from '@/lib/utils';
import { useConfirm } from '@/components/ui';
import { HRAlerts } from '@/components/dashboard/HRAlerts';
import { queryKeys } from '@/lib/queryKeys';
import { inventoryApi } from '@/lib/api/inventory';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { posAuthApi } from '@/lib/api/pos-auth';
import { toast } from 'sonner';
import { MobileLaunchpadHeroCard } from './mobile-launchpad/MobileLaunchpadHeroCard';
import {
  ActiveShiftModal,
  LowStockActionModal,
} from './mobile-launchpad/MobileLaunchpadModals';

export interface ActiveShift {
  userId: string;
  userName: string;
  gudangId?: string | null;
  gudangName?: string | null;
  pemasukan: number;
  pengeluaran: number;
  saldo: number;
  lastActivity: string;
  shiftClosed: boolean;
}

interface MobileLaunchpadProps {
  stats?: DashboardStats | null;
  kasBalance: number;
  activeShifts?: ActiveShift[];
  lowStock?: LowStockItem[];
  recentTransactions?: RecentTransaction[];
  isAdminUser: boolean;
  isLoading: boolean;
  onRefresh: () => void;
}

export function MobileLaunchpad({
  stats,
  kasBalance,
  activeShifts = [],
  lowStock,
  recentTransactions,
  isAdminUser,
  isLoading,
  onRefresh,
}: MobileLaunchpadProps) {
  const { profile, user, isKepalaGudang, isKepalaCabang } = useAuthStore(
    useShallow((state) => ({
      profile: state.profile,
      user: state.user,
      isKepalaGudang: state.isKepalaGudang,
      isKepalaCabang: state.isKepalaCabang,
    })),
  );
  const canAccessPosAuth =
    isAdminUser ||
    (typeof isKepalaGudang === 'function' && isKepalaGudang()) ||
    (typeof isKepalaCabang === 'function' && isKepalaCabang());

  const { data: activePosRequests } = useQuery({
    queryKey: ['pos-auth-active'],
    queryFn: async () => {
      const res = await posAuthApi.getActiveRequests();
      return res.data || [];
    },
    enabled: !!canAccessPosAuth,
  });
  const activePosAuthCount = activePosRequests?.length || 0;

  const confirm = useConfirm();
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [selectedTxType, setSelectedTxType] = useState<'penjualan' | 'pembelian' | null>(null);
  const [selectedTx, setSelectedTx] = useState<RecentTransaction | null>(null);
  const [selectedLowStock, setSelectedLowStock] = useState<LowStockItem | null>(null);
  const [isDiscontinuing, setIsDiscontinuing] = useState(false);
  const [isSnoozing, setIsSnoozing] = useState(false);

  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const totalActiveShiftBalance = (activeShifts || []).reduce(
    (acc, s) => acc + (s.saldo || 0),
    0
  );

  const queryClient = useQueryClient();

  const handleSnooze = async (itemId: string, days: number) => {
    setIsSnoozing(true);
    try {
      const res = await inventoryApi.snoozeLowStock(itemId, days);
      if (res.error) throw res.error;
      await queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      onRefresh();
    } catch (error) {
      console.error('Failed to snooze item:', error);
      toast.error('Gagal menunda pengingat stok menipis');
    } finally {
      setIsSnoozing(false);
      setSelectedLowStock(null);
    }
  };


  const handleDiscontinue = (item: LowStockItem) => {
    void confirm({
      title: 'Tandai Barang Discontinue?',
      message: (
        <>
          Barang <strong>{item.nama_barang}</strong> akan dinonaktifkan dari daftar aktif dan kasir.
        </>
      ),
      confirmLabel: 'Ya, Nonaktifkan',
      danger: true,
      onConfirm: async () => {
        setIsDiscontinuing(true);
        try {
          const res = await inventoryApi.toggleDiscontinued(item.id);
          if (res.error) throw res.error;
          await queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
          onRefresh();
        } catch (error) {
          console.error('Failed to discontinue item:', error);
          toast.error('Gagal memperbarui status diskontinyu barang');
        } finally {
          setIsDiscontinuing(false);
          setSelectedLowStock(null);
        }
      },
    });
  };

  const adminMenus = [
    ...(canAccessPosAuth
      ? [
          {
            href: '/admin/pos-auth',
            title: 'Otorisasi',
            icon: IconShieldLock,
            color: 'text-amber-600',
            bg: 'bg-neutral-100 dark:bg-neutral-800',
            badge: activePosAuthCount,
          },
        ]
      : []),
    {
      href: '/admin/wa-bridge',
      title: 'WhatsApp',
      icon: IconBrandWhatsapp,
      color: 'text-emerald-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/admin/ocr-settings',
      title: 'OCR Nota',
      icon: IconCamera,
      color: 'text-brand-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/warehouse/transfers',
      title: 'Mutasi',
      icon: IconTruck,
      color: 'text-blue-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/admin/payroll/kehadiran',
      title: 'Kehadiran',
      icon: IconUserCheck,
      color: 'text-teal-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/warehouse/stocks',
      title: 'Gudang',
      icon: IconBuildingWarehouse,
      color: 'text-emerald-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/inventory/stock-opname',
      title: 'Opname',
      icon: IconClipboardCheck,
      color: 'text-purple-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/payroll',
      title: 'Absensi',
      icon: IconClock,
      color: 'text-orange-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/finance/operasional',
      title: 'Pengeluaran',
      icon: IconReceipt,
      color: 'text-pink-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/admin/payroll/kasbon',
      title: 'Kasbon',
      icon: IconWallet,
      color: 'text-amber-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/admin/payroll/gaji',
      title: 'Gaji',
      icon: IconReport,
      color: 'text-cyan-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/finance/cash-flow',
      title: 'Arus Kas',
      icon: IconReport,
      color: 'text-emerald-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/inventory/promo',
      title: 'Promo',
      icon: IconTags,
      color: 'text-amber-500',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/analytics',
      title: 'Laporan',
      icon: IconChartBar,
      color: 'text-indigo-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/bulk-print',
      title: 'Cetak',
      icon: IconPrinter,
      color: 'text-slate-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
  ];

  const staffMenus = [
    ...(canAccessPosAuth
      ? [
          {
            href: '/admin/pos-auth',
            title: 'Otorisasi',
            icon: IconShieldLock,
            color: 'text-amber-600',
            bg: 'bg-neutral-100 dark:bg-neutral-800',
            badge: activePosAuthCount,
          },
        ]
      : []),
    {
      href: '/payroll',
      title: 'Absensi',
      icon: IconClock,
      color: 'text-orange-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/payroll/gaji',
      title: 'Dompet',
      icon: IconWallet,
      color: 'text-cyan-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/warehouse/stocks',
      title: 'Gudang',
      icon: IconBuildingWarehouse,
      color: 'text-teal-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
    {
      href: '/inventory/stock-opname',
      title: 'Opname',
      icon: IconClipboardCheck,
      color: 'text-purple-600',
      bg: 'bg-neutral-100 dark:bg-neutral-800',
    },
  ];

  const menus = isAdminUser ? adminMenus : staffMenus;

  const firstName = profile?.nama?.split(' ')[0] || 'User';
  const initialChar =
    profile?.nama?.charAt(0)?.toUpperCase() || user?.email?.charAt(0)?.toUpperCase() || 'U';
  const todayStr = formatDateWIB(new Date(), { weekday: 'long', day: 'numeric', month: 'short' });

  const filteredTransactions =
    recentTransactions?.filter((trx) => (isAdminUser ? true : trx.type === 'penjualan')) || [];

  return (
    <div className="flex flex-col pb-6 pt-2">
      {/* Header (Admin = Slidable Content Card, Non-Admin = Text Only) */}
      {isAdminUser ? (
        <MobileLaunchpadHeroCard
          firstName={firstName}
          initialChar={initialChar}
          avatarUrl={profile?.avatar_url}
          todayStr={todayStr}
          isLoading={isLoading}
          stats={stats}
          kasBalance={kasBalance}
          activeShiftCount={(activeShifts || []).length}
          totalActiveShiftBalance={totalActiveShiftBalance}
          onOpenShiftModal={() => setIsShiftModalOpen(true)}
        />
      ) : (
        <div className="mb-6 flex items-center justify-between px-1">
          <div>
            <h1 className="text-xl leading-tight font-bold text-neutral-900 dark:text-white">
              Halo, {firstName} 👋
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">{todayStr}</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/profile">
              {profile?.avatar_url ? (
                <div className="border-brand-100 dark:border-brand-900 relative h-9 w-9 overflow-hidden rounded-full border-2">
                  <Image
                    src={profile.avatar_url}
                    alt="Avatar"
                    fill
                    sizes="36px"
                    className="object-cover"
                  />
                </div>
              ) : (
                <div className="bg-brand-500 flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white">
                  {initialChar}
                </div>
              )}
            </Link>
          </div>
        </div>
      )}

      {/* Grid Launchpad */}
      <div className="mb-6">
        <h2 className="mb-3 text-xs font-bold tracking-widest text-neutral-400 uppercase">Aksi Cepat</h2>
        <div className="grid grid-cols-4 gap-y-4 gap-x-2">
          {menus.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.title}
                href={item.href}
                className="group flex flex-col items-center gap-1.5 transition-transform select-none active:scale-90"
              >
                <div
                  className={`relative flex h-11 w-11 items-center justify-center rounded-lg ${item.bg} transition-all group-hover:brightness-95`}
                >
                  <Icon className={`h-6 w-6 ${item.color}`} stroke={2.5} />
                  {'badge' in item && typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-black text-white shadow-xs animate-pulse">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-center text-[10px] font-bold tracking-tight text-neutral-700 dark:text-neutral-300">
                  {item.title}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* HR & Payroll Alerts (Admin Only) */}
      {isAdminUser && (
        <div className="mb-6">
          <HRAlerts variant="mobile" />
        </div>
      )}

      {/* Low Stock Alert */}
      {!isLoading && lowStock && lowStock.length > 0 && (
        <div className="mb-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold tracking-widest text-neutral-400 uppercase">Stok Perlu Dicek</h2>
            <Link
              href="/inventory?lowStockOnly=true"
              className="text-[10px] font-bold tracking-wider text-brand-600 hover:text-brand-700 uppercase"
            >
              Lihat Semua
            </Link>
          </div>
          <div className="flex flex-col border-y border-neutral-200/60 dark:border-neutral-800">
            {lowStock.slice(0, 4).map((item) => (
              <button
                key={item.id}
                onClick={() => setSelectedLowStock(item)}
                className="flex items-center justify-between py-2.5 border-b border-neutral-100/80 last:border-0 dark:border-neutral-800/50 active:bg-neutral-50 dark:active:bg-neutral-800/50 transition-colors"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400 flex-shrink-0">
                    <IconPackage className="h-4 w-4" />
                  </div>
                  <p className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                    {item.nama_barang}
                  </p>
                </div>
                <div className="ml-3 flex-shrink-0 text-right">
                  <p className="text-sm font-black text-rose-600 dark:text-rose-400">{item.stok}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recent Activity */}
      {!isLoading && filteredTransactions.length > 0 && (
        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold tracking-widest text-neutral-400 uppercase">Aktivitas Terakhir</h2>
            <Link href="/transactions/history" className="text-[10px] font-bold tracking-wider text-brand-600 hover:text-brand-700 uppercase">
              Riwayat
            </Link>
          </div>
          <div className="flex flex-col border-y border-neutral-200/60 dark:border-neutral-800">
            {filteredTransactions.slice(0, 4).map((trx) => (
              <button
                key={trx.id}
                onClick={() => {
                  setSelectedTxId(trx.id);
                  setSelectedTxType(trx.type as 'penjualan' | 'pembelian');
                  setSelectedTx(trx);
                }}
                className="flex w-full items-center justify-between py-2.5 border-b border-neutral-100/80 last:border-0 dark:border-neutral-800/50 active:bg-neutral-50 dark:active:bg-neutral-800/50 transition-colors text-left"
              >
                <div>
                  <p className="text-sm font-bold text-neutral-900 dark:text-white">
                    {trx.id.split('-')[0]}
                  </p>
                  <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    {formatTimeWIB(trx.created_at, { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p
                    className={`text-sm font-black ${trx.type === 'pembelian' ? 'text-rose-600' : 'text-emerald-600'}`}
                  >
                    {trx.type === 'pembelian' ? '-' : '+'} Rp{' '}
                    {(trx.total || 0).toLocaleString('id-ID')}
                  </p>
                  <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    {trx.type === 'pembelian' ? 'Beli' : 'Jual'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}



      <TransactionModal
        isOpen={!!selectedTxId}
        onClose={() => {
          setSelectedTxId(null);
          setSelectedTxType(null);
          setSelectedTx(null);
        }}
        transactionId={selectedTxId}
        transactionType={selectedTxType}
        isBottomSheet={true}
        initialData={selectedTx}
      />

      <LowStockActionModal
        item={selectedLowStock}
        isAdminUser={isAdminUser}
        isSnoozing={isSnoozing}
        isDiscontinuing={isDiscontinuing}
        onClose={() => setSelectedLowStock(null)}
        onSnooze={handleSnooze}
        onDiscontinue={handleDiscontinue}
      />

      <ActiveShiftModal
        isOpen={isShiftModalOpen}
        activeShifts={activeShifts || []}
        totalActiveShiftBalance={totalActiveShiftBalance}
        onClose={() => setIsShiftModalOpen(false)}
      />
    </div>
  );
}
