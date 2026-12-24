'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  IconTrashX,
  IconPlus,
  IconX,
  IconCheck,
  IconAlertCircle,
  IconList,
  IconClock,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Card,
  CardTitle,
  CardContent,
  Button,
  Badge,
  DataTable,
  type Column,
  Modal,
  TextInput,
  SelectInput,
  Tabs,
  ModernPagination,
  useConfirm,
  RowChevronHint,
} from '@/components/ui';
import { pengeluaranGudangApi, gudangApi, warehouseStockApi } from '@/lib/api/warehouse';
import { PengeluaranGudang, TipePengeluaranGudang, Gudang, StatusPengeluaranGudang } from '@/types/warehouse';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import { queryKeys, invalidateWarehouseMutation } from '@/lib/queryKeys';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/lib/auth';

interface OutboundCartItem {
  inventory_id: string;
  nama_barang: string;
  kode_barcode: string;
  stok_tersedia: number;
  harga_beli_terakhir: number;
  qty: number | string;
  alasan: string;
}

export default function WarehouseOutboundPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-neutral-500">Memuat data pengeluaran gudang...</div>}>
      <WarehouseOutboundContent />
    </Suspense>
  );
}

function WarehouseOutboundContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { user, profile, hasRole, isAdmin } = useAuthStore(
    useShallow((state) => ({
      user: state.user,
      profile: state.profile,
      hasRole: state.hasRole,
      isAdmin: state.isAdmin,
    })),
  );
  const isSupervisorOrAdmin = isAdmin() || hasRole('kepala_cabang');

  const [activeTab, setActiveTab] = useState<'ALL' | 'DRAFT' | 'APPROVED' | 'REJECTED'>('ALL');
  const [selectedGudangId, setSelectedGudangId] = useState<string>('');
  const [selectedTipe, setSelectedTipe] = useState<string>('');
  const [page, setPage] = useState(1);
  const limit = 15;

  // Modal State
  const actionParam = searchParams.get('action');
  const [prevActionParam, setPrevActionParam] = useState(actionParam);
  const [isModalOpen, setIsModalOpen] = useState(() => actionParam === 'new');
  if (actionParam !== prevActionParam) {
    setPrevActionParam(actionParam);
    if (actionParam === 'new') {
      setIsModalOpen(true);
    }
  }
  const [selectedFormGudangId, setFormGudangId] = useState(profile?.default_gudang_id || '');
  const [formTipe, setFormTipe] = useState<TipePengeluaranGudang>('RUSAK');
  const [formCatatan, setFormCatatan] = useState('');
  const [cartItems, setCartItems] = useState<OutboundCartItem[]>([]);
  const [searchItem, setSearchItem] = useState('');
  const [rawItemSearchResults, setRawItemSearchResults] = useState<any[]>([]);

  // Detail & Action Modal State
  const [selectedDoc, setSelectedDoc] = useState<PengeluaranGudang | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);

  // Fetch Gudangs
  const { data: gudangRes } = useQuery({
    queryKey: ['warehouse-list'],
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
  });
  const gudangList: Gudang[] = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);

  const defaultFormGudangId = useMemo(() => {
    if (gudangList.length === 0) return '';
    const userDef = profile?.default_gudang_id
      ? gudangList.find((g) => g.id === profile.default_gudang_id)
      : null;
    const def = userDef || gudangList.find((g) => g.is_default) || gudangList[0];
    return def?.id || '';
  }, [gudangList, profile]);
  const formGudangId = selectedFormGudangId || defaultFormGudangId;

  // Fetch Outbounds
  const statusParam = activeTab === 'ALL' ? undefined : activeTab;
  const { data: outboundRes, isLoading } = useQuery({
    queryKey: ['warehouse-outbounds', selectedGudangId, selectedTipe, statusParam, page],
    queryFn: () =>
      pengeluaranGudangApi.getAll({
        gudangId: selectedGudangId || undefined,
        tipe: (selectedTipe as TipePengeluaranGudang) || undefined,
        status: statusParam,
        page,
        limit,
      }),
  });

  const outbounds = outboundRes?.data?.data || [];
  const totalCount = outboundRes?.data?.count || 0;
  const totalPages = Math.ceil(totalCount / limit) || 1;

  // Search Items in Selected Warehouse
  useEffect(() => {
    if (!searchItem.trim() || !formGudangId) {
      return;
    }
    let cancelled = false;

    warehouseStockApi
      .getStocksByGudang(formGudangId, { search: searchItem, limit: 8 })
      .then((res) => {
        if (cancelled) return;
        setRawItemSearchResults(res.data?.data || []);
      });

    return () => {
      cancelled = true;
    };
  }, [searchItem, formGudangId]);

  const itemSearchResults = useMemo(
    () => (!searchItem.trim() || !formGudangId ? [] : rawItemSearchResults),
    [searchItem, formGudangId, rawItemSearchResults],
  );

  // Cart Handlers
  const handleAddItemToCart = (item: any) => {
    const existing = cartItems.find((ci) => ci.inventory_id === item.inventory_id);
    if (existing) {
      toast.info('Barang sudah ada di daftar pengeluaran');
      return;
    }
    setCartItems((prev) => [
      ...prev,
      {
        inventory_id: item.inventory_id,
        nama_barang: item.nama_barang,
        kode_barcode: item.kode_barcode,
        stok_tersedia: item.stok_gudang,
        harga_beli_terakhir: item.harga_beli_terakhir || 0,
        qty: 1,
        alasan: '',
      },
    ]);
    setSearchItem('');
    setRawItemSearchResults([]);
  };

  const handleRemoveCartItem = (inventoryId: string) => {
    setCartItems((prev) => prev.filter((it) => it.inventory_id !== inventoryId));
  };

  const handleUpdateQty = (inventoryId: string, qty: number | string) => {
    setCartItems((prev) =>
      prev.map((it) => (it.inventory_id === inventoryId ? { ...it, qty } : it)),
    );
  };

  // Submit Mutation (Create Draft or Direct Execute)
  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!formGudangId) throw new Error('Pilih lokasi gudang');
      if (cartItems.length === 0) throw new Error('Daftar barang keluar tidak boleh kosong');

      for (const item of cartItems) {
        const itemQty = Math.max(1, Number(item.qty) || 1);
        if (itemQty > item.stok_tersedia) {
          throw new Error(
            `Stok untuk ${item.nama_barang} tidak mencukupi (Tersedia: ${item.stok_tersedia}, Dikeluarkan: ${itemQty})`,
          );
        }
      }

      const res = await pengeluaranGudangApi.create(
        {
          gudang_id: formGudangId,
          tipe: formTipe,
          catatan: formCatatan || null,
          autoApprove: isSupervisorOrAdmin,
          items: cartItems.map((it) => ({
            inventory_id: it.inventory_id,
            qty: Math.max(1, Number(it.qty) || 1),
            harga_pokok: it.harga_beli_terakhir,
            alasan: it.alasan || null,
          })),
        },
        user?.id,
      );

      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.success(
        isSupervisorOrAdmin
          ? 'Pengeluaran barang disetujui & stok fisik telah dipotong'
          : 'Draft pengajuan pengeluaran berhasil diajukan untuk ditinjau Supervisor',
      );
      invalidateWarehouseMutation(queryClient);
      setIsModalOpen(false);
      setCartItems([]);
      setFormCatatan('');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal mencatat pengeluaran barang');
    },
  });

  // Approval Mutation (Supervisor/Admin)
  const approveMutation = useMutation({
    mutationFn: async (docId: string) => {
      const res = await pengeluaranGudangApi.approve(docId, user?.id || '');
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.success('Pengajuan pengeluaran telah disetujui, stok fisik dipotong & jurnal beban tercatat');
      invalidateWarehouseMutation(queryClient);
      setSelectedDoc(null);
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal menyetujui pengeluaran');
    },
  });

  // Reject Mutation (Supervisor/Admin)
  const rejectMutation = useMutation({
    mutationFn: async ({ docId, note }: { docId: string; note: string }) => {
      const res = await pengeluaranGudangApi.reject(docId, note, user?.id || '');
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.info('Pengajuan pengeluaran barang ditolak');
      queryClient.invalidateQueries({ queryKey: queryKeys.warehouseOps.outbounds });
      setSelectedDoc(null);
      setShowRejectInput(false);
      setRejectNote('');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal menolak pengajuan');
    },
  });

  const tipeBadges: Record<TipePengeluaranGudang, 'danger' | 'warning' | 'info' | 'default'> = {
    RUSAK: 'danger',
    KADALUARSA: 'warning',
    PEMAKAIAN_SENDIRI: 'info',
    SAMPEL_PROMOSI: 'info',
    SELISIH_HILANG: 'danger',
    LAINNYA: 'default',
  };

  const statusBadges: Record<StatusPengeluaranGudang, { label: string; variant: 'warning' | 'success' | 'danger' }> = {
    DRAFT: { label: 'Menunggu Persetujuan', variant: 'warning' },
    APPROVED: { label: 'Disetujui', variant: 'success' },
    REJECTED: { label: 'Ditolak', variant: 'danger' },
  };

  const columns: Column<PengeluaranGudang>[] = [
    {
      key: 'nomor_dokumen',
      header: 'No. Dokumen',
      render: (row) => (
        <span className="font-semibold text-brand-600 dark:text-brand-400">
          {row.nomor_dokumen}
        </span>
      ),
    },
    {
      key: 'gudang',
      header: 'Lokasi Gudang',
      render: (row) => (
        <span className="font-medium text-neutral-800 dark:text-neutral-200 text-xs">
          {row.gudang?.nama} ({row.gudang?.kode_gudang})
        </span>
      ),
    },
    {
      key: 'tipe',
      header: 'Kategori Pengeluaran',
      render: (row) => (
        <Badge variant={tipeBadges[row.tipe] || 'default'} size="sm">
          {row.tipe.replace('_', ' ')}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const conf = statusBadges[row.status] || { label: row.status, variant: 'warning' };
        return (
          <Badge variant={conf.variant} size="sm">
            {conf.label}
          </Badge>
        );
      },
    },
    {
      key: 'tanggal',
      header: 'Tanggal',
      render: (row) => <span className="text-xs text-neutral-600">{row.tanggal}</span>,
    },
    {
      key: 'items',
      header: 'Jumlah / Nilai HPP',
      render: (row) => (
        <div className="text-xs">
          <span className="font-semibold text-neutral-900 dark:text-white block">
            {row.total_qty} pcs ({row.total_items} item)
          </span>
          {row.total_nominal ? (
            <span className="text-neutral-500 font-mono">
              {formatCurrency(row.total_nominal)}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (row) =>
        row.status === 'DRAFT' && isSupervisorOrAdmin ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedDoc(row);
              setShowRejectInput(false);
              setRejectNote('');
            }}
          >
            Tinjau &amp; Approve
          </Button>
        ) : (
          <RowChevronHint label="Detail" />
        ),
    },
  ];

  return (
    <AmbientLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white flex items-center gap-2">
              <IconTrashX className="h-7 w-7 text-rose-600 dark:text-rose-400" />
              Pengeluaran Khusus & Waste Gudang
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Pencatatan pemusnahan barang rusak, kadaluarsa, sampel, atau pemakaian internal dengan alur verifikasi
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              leftIcon={<IconPlus className="h-4 w-4" />}
              onClick={() => setIsModalOpen(true)}
            >
              {isSupervisorOrAdmin ? 'Catat Pengeluaran Baru' : 'Ajukan Pengeluaran (Draft)'}
            </Button>
          </div>
        </div>

        {/* Tabs Filter Status */}
        <Tabs
          activeId={activeTab}
          onChange={(tab) => {
            setActiveTab(tab as any);
            setPage(1);
          }}
          items={[
            { id: 'ALL', label: 'Semua Dokumen', icon: <IconList className="h-4 w-4" /> },
            { id: 'DRAFT', label: 'Menunggu Persetujuan', icon: <IconClock className="h-4 w-4" /> },
            { id: 'APPROVED', label: 'Disetujui (Selesai)', icon: <IconCheck className="h-4 w-4" /> },
            { id: 'REJECTED', label: 'Ditolak', icon: <IconX className="h-4 w-4" /> },
          ]}
        />

        {/* Filters */}
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="filter-gudang" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Filter Lokasi Gudang:
                </label>
                <SelectInput
                  id="filter-gudang"
                  value={selectedGudangId}
                  onChange={(val) => {
                    setSelectedGudangId(val);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Semua Gudang' },
                    ...gudangList.map((g) => ({
                      value: g.id,
                      label: `${g.nama} (${g.kode_gudang})`,
                    })),
                  ]}
                />
              </div>

              <div>
                <label htmlFor="filter-tipe" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Filter Tipe:
                </label>
                <SelectInput
                  id="filter-tipe"
                  value={selectedTipe}
                  onChange={(val) => {
                    setSelectedTipe(val);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'Semua Kategori' },
                    { value: 'RUSAK', label: 'Barang Rusak / Pecah' },
                    { value: 'KADALUARSA', label: 'Barang Kadaluarsa (Expired)' },
                    { value: 'PEMAKAIAN_SENDIRI', label: 'Pemakaian Sendiri / Operasional' },
                    { value: 'SAMPEL_PROMOSI', label: 'Sampel / Tester Promosi' },
                    { value: 'SELISIH_HILANG', label: 'Selisih Hilang / Susut' },
                    { value: 'LAINNYA', label: 'Lainnya' },
                  ]}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Outbound Table */}
        <Card padding="none" className="overflow-hidden">
          <div className="flex flex-row items-center justify-between p-4 sm:p-5 border-b border-neutral-100 dark:border-neutral-800">
            <div>
              <CardTitle className="text-base font-semibold">Riwayat Pengeluaran Non-Penjualan</CardTitle>
              <p className="text-xs text-neutral-500 mt-0.5">
                Total {totalCount} dokumen pengeluaran tercatat
              </p>
            </div>
          </div>
          <DataTable
            columns={columns}
            data={outbounds}
            keyField="id"
            loading={isLoading}
            className="rounded-none border-0"
            onRowClick={(row) => {
              setSelectedDoc(row);
              setShowRejectInput(false);
              setRejectNote('');
            }}
            emptyState={
              <div className="p-8 text-center text-xs text-neutral-400">
                Belum ada data pengeluaran pada filter ini.
              </div>
            }
          />

          {totalPages > 1 && (
            <ModernPagination
              page={page}
              totalPages={totalPages}
              total={totalCount}
              limit={limit}
              onPageChange={setPage}
              className="rounded-none border-x-0 border-b-0"
            />
          )}
        </Card>

        {/* MODAL: Input Pengeluaran Baru */}
        {isModalOpen && (
          <Modal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            title={isSupervisorOrAdmin ? 'Catat Pengeluaran Barang (Langsung Eksekusi)' : 'Ajukan Pengeluaran Barang (Draft)'}
            size="lg"
          >
            <div className="space-y-4">
              {!isSupervisorOrAdmin && (
                <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800">
                  <IconAlertCircle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
                  <div>
                    <strong className="font-bold">Alur Pengajuan Staf:</strong> Pengajuan ini akan berstatus <strong>DRAFT</strong> dan tidak memotong stok sampai disetujui oleh Supervisor/Admin.
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="input-gudang-sumber" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Gudang Sumber:
                  </label>
                  <SelectInput
                    id="input-gudang-sumber"
                    value={formGudangId}
                    onChange={(val) => {
                      if (val === formGudangId) return;
                      if (cartItems.length > 0) {
                        void confirm({
                          title: 'Ganti Gudang Sumber?',
                          message: (
                            <>
                              Mengganti gudang sumber akan mengosongkan{' '}
                              <strong>{cartItems.length} barang</strong> di keranjang outbound.
                            </>
                          ),
                          confirmLabel: 'Ya, Ganti & Kosongkan',
                          danger: true,
                          onConfirm: () => {
                            setFormGudangId(val);
                            setCartItems([]);
                          },
                        });
                        return;
                      }
                      setFormGudangId(val);
                      setCartItems([]);
                    }}
                    options={gudangList.map((g) => ({
                      value: g.id,
                      label: `${g.nama} (${g.kode_gudang})`,
                    }))}
                  />
                </div>

                <div>
                  <label htmlFor="input-kategori-pengeluaran" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Alasan / Kategori Pengeluaran:
                  </label>
                  <SelectInput
                    id="input-kategori-pengeluaran"
                    value={formTipe}
                    onChange={(val) => setFormTipe(val as TipePengeluaranGudang)}
                    options={[
                      { value: 'RUSAK', label: 'Barang Rusak / Pecah' },
                      { value: 'KADALUARSA', label: 'Barang Kadaluarsa (Expired)' },
                      { value: 'PEMAKAIAN_SENDIRI', label: 'Pemakaian Sendiri / Toko' },
                      { value: 'SAMPEL_PROMOSI', label: 'Sampel / Tester Promosi' },
                      { value: 'SELISIH_HILANG', label: 'Selisih Hilang / Susut' },
                      { value: 'LAINNYA', label: 'Lainnya' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="input-catatan" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Catatan Tambahan:
                </label>
                <TextInput
                  id="input-catatan"
                  value={formCatatan}
                  onChange={(e) => setFormCatatan(e.target.value)}
                  placeholder="Contoh: Pecah saat penataan rak / Kadaluarsa batch Juli"
                />
              </div>

              {/* Item Search */}
              <div className="relative pt-2">
                <label htmlFor="input-cari-barang" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Cari Barang di Gudang Terpilih:
                </label>
                <TextInput
                  id="input-cari-barang"
                  value={searchItem}
                  onChange={(e) => setSearchItem(e.target.value)}
                  placeholder="Scan barcode atau ketik nama barang..."
                />

                {itemSearchResults.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full rounded-lg border border-neutral-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900 max-h-52 overflow-y-auto">
                    {itemSearchResults.map((res) => (
                      <button
                        key={res.inventory_id}
                        type="button"
                        onClick={() => handleAddItemToCart(res)}
                        className="flex w-full items-center justify-between border-b border-neutral-100 px-3 py-2 text-left text-xs transition-colors last:border-0 hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:outline-none active:bg-neutral-200 dark:border-neutral-800 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800 dark:active:bg-neutral-700"
                      >
                        <div>
                          <p className="font-semibold text-neutral-900 dark:text-white">
                            {res.nama_barang}
                          </p>
                          <p className="text-[11px] text-neutral-500 font-mono">
                            {res.kode_barcode}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-neutral-900 dark:text-white">
                            Stok: {res.stok_gudang}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Cart Table */}
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
                <div className="bg-neutral-50 dark:bg-neutral-900 px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300">
                  Daftar Barang Dikeluarkan ({cartItems.length} item)
                </div>

                {cartItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-400">
                    Belum ada barang dipilih.
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
                    {cartItems.map((item) => (
                      <div
                        key={item.inventory_id}
                        className="p-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-neutral-900 dark:text-white truncate">
                            {item.nama_barang}
                          </p>
                          <p className="text-[11px] text-neutral-500 font-mono">
                            Stok Tersedia: {item.stok_tersedia}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <label htmlFor={`qty-${item.inventory_id}`} className="text-[11px] text-neutral-500">Qty:</label>
                          <input
                            id={`qty-${item.inventory_id}`}
                            type="number"
                            min="1"
                            max={item.stok_tersedia}
                            value={item.qty ?? ''}
                            onFocus={(e) => e.target.select()}
                            onKeyDown={(e) => {
                              if (['e', 'E', '+', '-'].includes(e.key)) {
                                e.preventDefault();
                              }
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '') {
                                handleUpdateQty(item.inventory_id, '');
                                return;
                              }
                              const parsed = parseInt(val, 10);
                              const num = isNaN(parsed)
                                ? 1
                                : Math.max(1, Math.min(item.stok_tersedia, parsed));
                              handleUpdateQty(item.inventory_id, num);
                              if (e.target.value !== String(num)) {
                                e.target.value = String(num);
                              }
                            }}
                            onBlur={(e) => {
                              if (
                                item.qty === '' ||
                                item.qty === null ||
                                item.qty === undefined ||
                                Number(item.qty) < 1
                              ) {
                                handleUpdateQty(item.inventory_id, 1);
                                e.target.value = '1';
                              } else {
                                const num = Math.max(
                                  1,
                                  Math.min(item.stok_tersedia, Number(item.qty) || 1),
                                );
                                handleUpdateQty(item.inventory_id, num);
                                e.target.value = String(num);
                              }
                            }}
                            className="w-16 rounded border border-neutral-300 bg-white px-2 py-1 text-center font-bold text-neutral-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                          />
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Hapus barang dari daftar"
                            leftIcon={<IconX className="h-4 w-4 text-rose-500" />}
                            onClick={() => handleRemoveCartItem(item.inventory_id)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <Button
                  size="sm"
                  variant="subtle"
                  className="whitespace-nowrap"
                  onClick={() => setIsModalOpen(false)}
                >
                  Batal
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  className="whitespace-nowrap"
                  loading={submitMutation.isPending}
                  onClick={() => {
                    if (isSupervisorOrAdmin) {
                      if (cartItems.length === 0) {
                        submitMutation.mutate();
                        return;
                      }
                      const totalQty = cartItems.reduce(
                        (sum, item) => sum + (Number(item.qty) || 0),
                        0,
                      );
                      const gudangNama =
                        gudangList.find((g) => g.id === formGudangId)?.nama || 'gudang terpilih';
                      void confirm({
                        title: 'Setujui & Potong Stok Sekarang?',
                        message: (
                          <>
                            Sebanyak <strong>{cartItems.length} jenis barang</strong> (total qty{' '}
                            <strong>{totalQty}</strong>) akan langsung dipotong dari{' '}
                            <strong>{gudangNama}</strong> dan dicatat ke jurnal beban buku besar.
                          </>
                        ),
                        confirmLabel: 'Ya, Potong Stok',
                        danger: true,
                        onConfirm: async () => {
                          await submitMutation.mutateAsync();
                        },
                      });
                    } else {
                      submitMutation.mutate();
                    }
                  }}
                >
                  {isSupervisorOrAdmin ? 'Setujui & Potong' : 'Ajukan Draft'}
                </Button>
              </div>
            </div>
          </Modal>
        )}

        {/* MODAL: Detail Dokumen & Supervisor Approval */}
        {selectedDoc && (
          <Modal
            isOpen={!!selectedDoc}
            onClose={() => setSelectedDoc(null)}
            title={`Dokumen Pengeluaran: ${selectedDoc.nomor_dokumen}`}
            size="lg"
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900">
                <div>
                  <span className="text-neutral-500 block">Gudang:</span>
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {selectedDoc.gudang?.nama} ({selectedDoc.gudang?.kode_gudang})
                  </span>
                </div>
                <div>
                  <span className="text-neutral-500 block">Kategori:</span>
                  <Badge variant={tipeBadges[selectedDoc.tipe] || 'default'} size="sm">
                    {selectedDoc.tipe.replace('_', ' ')}
                  </Badge>
                </div>
                <div>
                  <span className="text-neutral-500 block">Status:</span>
                  <Badge variant={statusBadges[selectedDoc.status]?.variant || 'default'} size="sm">
                    {statusBadges[selectedDoc.status]?.label || selectedDoc.status}
                  </Badge>
                </div>
                <div>
                  <span className="text-neutral-500 block">Tanggal Pengajuan:</span>
                  <span className="text-neutral-800 dark:text-neutral-200">{selectedDoc.tanggal}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block">Dibuat Oleh:</span>
                  <span className="text-neutral-800 dark:text-neutral-200 font-semibold">
                    {selectedDoc.created_by_profile?.nama || 'Pengguna'}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-500 block">Diverifikasi Oleh:</span>
                  <span className="text-neutral-800 dark:text-neutral-200">
                    {selectedDoc.approved_by_profile?.nama 
                      ? `${selectedDoc.approved_by_profile.nama} (${selectedDoc.approved_at ? formatDateWIB(selectedDoc.approved_at) : ''})` 
                      : '-'}
                  </span>
                </div>
              </div>

              {selectedDoc.catatan && (
                <p className="text-neutral-600 dark:text-neutral-400 italic">
                  Catatan Pengajuan: {selectedDoc.catatan}
                </p>
              )}

              {selectedDoc.rejected_note && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-300">
                  <strong>Catatan Penolakan:</strong> {selectedDoc.rejected_note}
                </div>
              )}

              <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
                <table className="w-full">
                  <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                    <tr>
                      <th className="px-3 py-2 text-left">Barang</th>
                      <th className="px-3 py-2 text-center">Qty</th>
                      <th className="px-3 py-2 text-right">HPP Satuan</th>
                      <th className="px-3 py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {(selectedDoc.items || []).map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2">
                          <span className="font-semibold text-neutral-900 dark:text-white block">
                            {item.inventory?.nama_barang}
                          </span>
                          <span className="text-[11px] text-neutral-500 font-mono">
                            {item.inventory?.kode_barcode}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center font-bold">{item.qty} pcs</td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatCurrency(item.harga_pokok || 0)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">
                          {formatCurrency(item.qty * (item.harga_pokok || 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Reject Note Input */}
              {showRejectInput && (
                <div className="space-y-2 p-3 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/20">
                  <label htmlFor="input-reject-note" className="block text-xs font-bold text-rose-800 dark:text-rose-300">
                    Alasan Penolakan Pengeluaran:
                  </label>
                  <TextInput
                    id="input-reject-note"
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Contoh: Barang masih layak pakai / Qty tidak sesuai"
                  />
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="subtle"
                      className="whitespace-nowrap"
                      onClick={() => setShowRejectInput(false)}
                    >
                      Batal
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      className="whitespace-nowrap"
                      loading={rejectMutation.isPending}
                      onClick={() =>
                        rejectMutation.mutate({ docId: selectedDoc.id, note: rejectNote })
                      }
                    >
                      Konfirmasi Tolak
                    </Button>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col-reverse gap-2 pt-3 border-t border-neutral-200 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
                <Button
                  size="sm"
                  variant="subtle"
                  className="w-full whitespace-nowrap sm:w-auto"
                  onClick={() => setSelectedDoc(null)}
                >
                  Tutup
                </Button>

                {selectedDoc.status === 'DRAFT' && isSupervisorOrAdmin && !showRejectInput && (
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                    <Button
                      size="sm"
                      variant="danger"
                      className="whitespace-nowrap"
                      onClick={() => setShowRejectInput(true)}
                    >
                      Tolak
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      className="whitespace-nowrap"
                      leftIcon={<IconCheck size={16} />}
                      loading={approveMutation.isPending}
                      onClick={() => {
                        void confirm({
                          title: 'Setujui & Potong Stok?',
                          message: (
                            <>
                              Dokumen outbound ini akan disetujui, memotong stok gudang secara
                              permanen, dan mencatat beban di buku besar. Lanjutkan?
                            </>
                          ),
                          confirmLabel: 'Ya, Potong Stok',
                          danger: true,
                          onConfirm: async () => {
                            await approveMutation.mutateAsync(selectedDoc.id);
                          },
                        });
                      }}
                    >
                      Setujui &amp; Potong
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </Modal>
        )}
      </div>
    </AmbientLayout>
  );
}
