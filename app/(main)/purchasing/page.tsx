'use client';
import { toast } from 'sonner';
import { useState, useCallback, useEffect, useRef, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePembelianStore, useBulkPrintStore } from '@/lib/store';
import {
  inventoryApi,
  PembelianItem,
  purchaseApi,
  purchasesApi,
  kategoriApi,
  supplierApi,
  Supplier,
} from '@/lib/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys, invalidatePurchasingMutation } from '@/lib/queryKeys';
import { InventoryItem } from '@/types/inventory';
import {
  formatCurrency,
  normalizeBarcode,
  generateIdempotencyKey,
  generateAutoBarcode,
  debounce,
} from '@/lib/utils';
import {
  IconShoppingCart,
  IconCamera,
  IconFileImport,
  IconX,
  IconCheck,
  IconDeviceFloppy,
  IconRefresh,
  IconSearch,
  IconPlus,
  IconPrinter,
  IconChevronUp,
  IconArrowRight,
  IconScan,
  IconArrowLeft,
  IconTrendingUp,
  IconAlertTriangle,
} from '@tabler/icons-react';
import { PriceInput } from '@/components/ui/PriceInput';
import DateInput from '@/components/ui/DateInput';
import SelectInput from '@/components/ui/SelectInput';
import { Button, AmbientLayout, Badge, Banner, Modal, TextInput, PageLoadingSpinner } from '@/components/ui';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Portal } from '@/components/ui/Portal';
import { RoleGuard } from '@/components/role';
import { useAuthStore } from '@/lib/auth';
import { useHotkeys } from 'react-hotkeys-hook';
import { NewItemDialog } from './NewItemDialog';
import { ItemCart } from './ItemCart';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import dynamic from 'next/dynamic';

const ImportCSVWizard = dynamic(() => import('@/components/purchasing/ImportCSVWizard'), {
  loading: () => <div className="skeleton-shimmer h-64 rounded-2xl" />,
  ssr: false,
});

import { useSuppliers } from '@/lib/hooks/useSuppliers';

import { useTableNavigation } from '@/components/inventory/useTableNavigation';
import { usePembelianShortcuts } from '@/components/purchasing/usePembelianShortcuts';
import { SharedBarcodeSearch } from '@/components/inventory/SharedBarcodeSearch';
import { CheckoutPanel } from '@/components/purchasing/CheckoutPanel';
import { PurchasingBulkActionBar } from '@/components/purchasing/PurchasingBulkActionBar';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';

// Then the component:
function PembelianPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editIdParam = searchParams.get('editId');
  const queryClient = useQueryClient();

  const resetBulkPrint = useBulkPrintStore((state) => state.reset);
  const addBulkPrintItem = useBulkPrintStore((state) => state.addItem);

  const {
    items,
    addItem,
    updateQty,
    updateHargaBeli,
    updateDiskon,
    bulkUpdateDiskon,
    bulkRemoveItems,
    updateHargaJual,
    removeItem,
    reset,
    getSubtotalSebelumDiskon,
    getTotalDiskonItem,
    getDiskonGlobalNominal,
    getTotalSistem,
    getSelisih,
    setTotalSupplier,
    setDiskonGlobal,
    diskonGlobalMode,
    diskonGlobalValue,
    setTanggal,
    totalSupplier,
    tanggal,
    nomorNota,
    setNomorNota,
    editId,
    loadPembelian,
  } = usePembelianStore();
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [lastPurchaseItems, setLastPurchaseItems] = useState<typeof items>([]);
  const loadedEditIdRef = useRef<string | null>(null);

  // Load existing purchase if editId is provided
  useEffect(() => {
    if (editIdParam) {
      if (loadedEditIdRef.current === editIdParam) {
        return;
      }
      let cancelled = false;
      setLoading(true);
      purchasesApi.getById(editIdParam).then((res: any) => {
        if (cancelled) return;
        if (res.data) {
          loadedEditIdRef.current = editIdParam;
          loadPembelian(res.data);
          if (res.data.supplier_id) {
            setSelectedSupplierId(res.data.supplier_id);
          }
        } else {
          toast.error('Gagal memuat data transaksi');
        }
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    } else {
      if (loadedEditIdRef.current !== null) {
        loadedEditIdRef.current = null;
        reset();
        setSelectedSupplierId(null);
        setSupplier('');
      }
    }
  }, [editIdParam, loadPembelian, reset]);

  const [showImportWizard, setShowImportWizard] = useState(false);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const { submitting, runWithLock } = useSubmitLock();
  const [showNewItemDialog, setShowNewItemDialog] = useState(false);
  const [newItemBarcode, setNewItemBarcode] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [confirmDiscontinuedItem, setConfirmDiscontinuedItem] = useState<
    (import('@/types/inventory').InventoryItem & { barcode?: string }) | null
  >(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showSaveConfirmDialog, setShowSaveConfirmDialog] = useState(false);
  const [showBulkRemoveConfirm, setShowBulkRemoveConfirm] = useState(false);
  const [selectedLineIds, setSelectedLineIds] = useState<Set<string>>(new Set());
  const lastClickedIndexRef = useRef<number | null>(null);

  const [supplier, setSupplier] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const { data: supplierList = [] } = useSuppliers();
  const selectableSuppliers = useMemo(
    () =>
      (Array.isArray(supplierList) ? supplierList : []).filter(
        (s) => s.is_active !== false || s.id === selectedSupplierId,
      ),
    [supplierList, selectedSupplierId],
  );

  const isAdmin = useAuthStore((state) => state.isAdmin);
  const hasRole = useAuthStore((state) => state.hasRole);
  const canViewHpp = isAdmin() || hasRole('finance');

  // Focus management
  const searchRef = useRef<import('@/components/inventory/SharedBarcodeSearch').SharedBarcodeSearchRef>(null);

  const focusInput = useCallback(() => {
    searchRef.current?.focus();
  }, []);

  // Sinkronkan selectedLineIds jika item dihapus/di-reset
  useEffect(() => {
    const validKeys = new Set(items.map((it) => it.lineId ?? it.id));
    setSelectedLineIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validKeys.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [items]);

  const handleToggleSelectRow = useCallback(
    (lineId: string, index: number, shiftKey: boolean) => {
      setSelectedLineIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastClickedIndexRef.current !== null && items[lastClickedIndexRef.current]) {
          const start = Math.min(lastClickedIndexRef.current, index);
          const end = Math.max(lastClickedIndexRef.current, index);
          const shouldSelect = !prev.has(lineId);
          for (let i = start; i <= end; i++) {
            const key = items[i]?.lineId ?? items[i]?.id;
            if (key) {
              if (shouldSelect) next.add(key);
              else next.delete(key);
            }
          }
        } else {
          if (next.has(lineId)) next.delete(lineId);
          else next.add(lineId);
        }
        return next;
      });
      lastClickedIndexRef.current = index;
    },
    [items],
  );

  const handleToggleSelectAll = useCallback(() => {
    setSelectedLineIds((prev) => {
      const allKeys = items.map((it) => it.lineId ?? it.id);
      if (allKeys.length > 0 && allKeys.every((k) => prev.has(k))) {
        return new Set();
      }
      return new Set(allKeys);
    });
  }, [items]);

  const handleBulkApplyDiscount = useCallback(
    (value: number, mode: DiscountMode) => {
      const targetIds = Array.from(selectedLineIds);
      if (targetIds.length === 0) return;

      const { appliedCount, skippedIds, skippedNames } = bulkUpdateDiskon(targetIds, value, mode);
      setSelectedLineIds(new Set(skippedIds));

      if (skippedIds.length > 0 && appliedCount > 0) {
        toast.warning(
          `Diskon diterapkan ke ${appliedCount} barang. ${skippedIds.length} barang dilewati karena harga beli < diskon (${skippedNames.slice(0, 2).join(', ')}${skippedNames.length > 2 ? ', ...' : ''}).`,
        );
      } else if (skippedIds.length > 0) {
        toast.warning(
          `${skippedIds.length} barang dilewati karena harga beli lebih kecil dari diskon.`,
        );
      } else if (appliedCount > 0) {
        toast.success(`Diskon berhasil diterapkan ke ${appliedCount} barang`);
      }
    },
    [selectedLineIds, bulkUpdateDiskon],
  );

  const handleBulkResetDiscount = useCallback(() => {
    const targetIds = Array.from(selectedLineIds);
    if (targetIds.length === 0) return;
    bulkUpdateDiskon(targetIds, 0, 'rp');
    setSelectedLineIds(new Set());
    toast.success(`Diskon direset untuk ${targetIds.length} barang`);
  }, [selectedLineIds, bulkUpdateDiskon]);

  const executeBulkRemove = useCallback(() => {
    const targetIds = Array.from(selectedLineIds);
    if (targetIds.length === 0) return;
    bulkRemoveItems(targetIds);
    setSelectedLineIds(new Set());
    setShowBulkRemoveConfirm(false);
    toast.info(`${targetIds.length} barang dihapus dari keranjang`);
    focusInput();
  }, [selectedLineIds, bulkRemoveItems, focusInput]);

  const handleRequestBulkRemove = useCallback(() => {
    if (selectedLineIds.size === 0) return;
    if (selectedLineIds.size === 1) {
      executeBulkRemove();
      return;
    }
    setShowBulkRemoveConfirm(true);
  }, [selectedLineIds.size, executeBulkRemove]);

  const itemsNaikCount = useMemo(() => {
    return items.filter((it) => {
      const currReal = it.harga_final ?? it.harga_beli ?? 0;
      return (it.harga_beli_terakhir || 0) > 0 && currReal > (it.harga_beli_terakhir || 0);
    }).length;
  }, [items]);

  const itemsTurunCount = useMemo(() => {
    return items.filter((it) => {
      const currReal = it.harga_final ?? it.harga_beli ?? 0;
      return (it.harga_beli_terakhir || 0) > 0 && currReal < (it.harga_beli_terakhir || 0);
    }).length;
  }, [items]);

  const {
    selectedIndex,
    setSelectedIndex,
    editMode,
    setEditMode,
    editValue,
    setEditValue,
    handleEditSubmit,
    handleEditKeyDown,
  } = useTableNavigation({
    items,
    onRemoveItem: removeItem,
    onUpdateQty: updateQty,
    onUpdateHarga: updateHargaBeli,
    onUpdateDiskon: canViewHpp ? updateDiskon : undefined,
    onUpdateHargaJual: updateHargaJual,
    focusInput,
  });

  const subtotalSebelumDiskon = getSubtotalSebelumDiskon();
  const totalDiskonItem = getTotalDiskonItem();
  const diskonGlobalNominal = getDiskonGlobalNominal();
  const diskonGlobalPersenPayload =
    diskonGlobalMode === 'persen' ? diskonGlobalValue : 0;
  const totalSistem = getTotalSistem();
  const selisih = getSelisih();
  const isValid = totalSupplier === 0 || selisih === 0;

  const executeSimpan = async () => {
    if (items.length === 0) {
      toast.error('Keranjang belanja kosong');
      return;
    }

    await runWithLock(async () => {
      try {
        if (editId) {
          const result = await purchaseApi.updateBatch({
            pembelian_id: editId,
            supplier_id: selectedSupplierId,
            tanggal,
            nomor_nota: nomorNota,
            diskon_nominal: diskonGlobalNominal,
            diskon_persen: diskonGlobalPersenPayload,
            total_supplier: totalSupplier,
            items: items.map((item) => ({
              id: item.id,
              pembelian_item_id: item.pembelian_item_id,
              nama_barang: item.nama_barang,
              qty: item.qty,
              harga_beli: item.harga_beli || 0,
              harga_final: item.harga_final ?? item.harga_beli ?? 0,
              harga_jual: item.harga_jual,
              diskon: item.diskon || 0,
              diskon_persen: item.diskon_persen || 0,
            })),
          });

          if (result.error) {
            throw new Error(result.error.message || 'Gagal merevisi transaksi');
          }

          toast.success('Revisi transaksi berhasil disimpan');
          setLastPurchaseItems([...items]);
          loadedEditIdRef.current = null;
          reset();
          setSelectedLineIds(new Set());
          setSelectedSupplierId(null);
          setSupplier('');

          // Invalidate stale caches across modules
          await invalidatePurchasingMutation(queryClient);

          router.push('/transactions/history?type=pembelian');
        } else {
          const pembelianItems = items.map((item) => ({
            inventory_id: item.id,
            barcode: item.barcode,
            nama_barang: item.nama_barang,
            qty: item.qty,
            harga_beli: item.harga_beli || 0,
            harga_jual: item.harga_jual,
            diskon: item.diskon || 0,
            diskon_persen: item.diskon_persen || 0,
            harga_final: item.harga_final ?? item.harga_beli ?? 0,
            subtotal: item.subtotal,
          }));

          const result = await purchaseApi.submit({
            supplier_id: selectedSupplierId,
            tanggal,
            nomor_nota: nomorNota,
            items: pembelianItems as any[],
            total_supplier: totalSupplier,
            diskon_nominal: diskonGlobalNominal,
            diskon_persen: diskonGlobalPersenPayload,
          });

          if (result.error) {
            throw new Error(result.error.message || 'Gagal menyimpan transaksi');
          }

          toast.success('Transaksi berhasil disimpan');
          setLastPurchaseItems([...items]);
          setShowSuccessDialog(true);
          reset();
          setSelectedLineIds(new Set());
          setSelectedSupplierId(null);
          setSupplier('');

          // Invalidate stale caches across modules
          await invalidatePurchasingMutation(queryClient);
        }
      } catch (err: any) {
        toast.error(err.message || 'Terjadi kesalahan saat menyimpan transaksi');
      }
    });
  };

  const handleRequestSimpan = useCallback(() => {
    if (items.length === 0) {
      toast.error('Keranjang belanja kosong');
      return;
    }
    setShowSaveConfirmDialog(true);
  }, [items.length]);

  const handleConfirmSimpan = async () => {
    setShowSaveConfirmDialog(false);
    setIsBottomSheetOpen(false);
    await executeSimpan();
  };

  const isAnyModalOpen =
    showNewItemDialog ||
    showImportWizard ||
    showSuccessDialog ||
    showResetConfirm ||
    showSaveConfirmDialog ||
    showBulkRemoveConfirm ||
    Boolean(confirmDiscontinuedItem);

  usePembelianShortcuts({
    items,
    setSelectedIndex,
    setEditMode,
    setEditValue,
    removeItem,
    selectedIndex,
    setShowResetConfirm,
    handleSimpan: handleRequestSimpan,
    submitting,
    canViewHpp,
    enabled: !isAnyModalOpen,
  });

  const performAddItem = useCallback(
    (item: import('@/types/inventory').InventoryItem & { barcode?: string }) => {
      addItem({
        id: item.id,
        barcode: item.kode_barcode,
        nama_barang: item.nama_barang,
        harga_jual: item.harga_jual,
        harga_beli: item.harga_beli_terakhir || 0,
        harga_beli_terakhir: item.harga_beli_terakhir || 0,
        // Diskon di inventory adalah diskon jual POS; pembelian baru selalu mulai dengan diskon beli 0
        diskon: 0,
        diskon_persen: 0,
        diskon_mode: 'rp',
        stok: item.stok,
        minimum_stock: item.minimum_stock,
        kategori: item.kategori,
      });
      focusInput();
      setLoading(false);
    },
    [addItem, focusInput],
  );

  const handleAddResolvedItem = useCallback(
    (item: import('@/types/inventory').InventoryItem & { barcode?: string }) => {
      if (item.is_discontinued) {
        setConfirmDiscontinuedItem(item);
        return;
      }
      performAddItem(item);
    },
    [performAddItem],
  );

  const handleConfirmDiscontinued = useCallback(async () => {
    if (!confirmDiscontinuedItem) return;
    try {
      setLoading(true);
      await inventoryApi.update(confirmDiscontinuedItem.id, { is_discontinued: false });
      performAddItem(confirmDiscontinuedItem);
    } catch (e) {
      console.error(e);
      toast.error('Gagal mengaktifkan barang.');
      setLoading(false);
    } finally {
      setConfirmDiscontinuedItem(null);
    }
  }, [confirmDiscontinuedItem, performAddItem]);

  const handleCreateNewItem = useCallback(
    async (data: {
      nama_barang: string;
      barcode: string;
      kategori: string;
      id_kategori?: string;
      harga_beli: number;
      harga_jual: number;
      diskon: number;
    }) => {
      try {
        const result = await inventoryApi.create({
          nama_barang: data.nama_barang,
          kode_barcode: data.barcode,
          id_kategori: data.id_kategori,
          harga_beli_terakhir: data.harga_beli,
          harga_jual: data.harga_jual,
          diskon: data.diskon,
        });
        if (!result.error && result.data) {
          handleAddResolvedItem({
            ...result.data,
            kategori:
              typeof result.data.id_kategori === 'object' && result.data.id_kategori !== null
                ? result.data.id_kategori
                : { id: result.data.id_kategori || '', nama: data.kategori },
          });
          setShowNewItemDialog(false);
          searchRef.current?.clearInput();
        } else if (result.error) {
          toast.error(result.error.message || 'Gagal membuat barang baru');
        }
      } catch (err) {
        console.error('Error creating item:', err);
        toast.error('Gagal membuat barang baru');
      }
    },
    [handleAddResolvedItem],
  );

  return (
    <ErrorBoundary>
      <AmbientLayout>
        <RoleGuard roles={['kepala_gudang', 'kepala_cabang', 'finance']}>
          <div className="flex min-h-[calc(100vh-2rem)] flex-col lg:h-[calc(100vh-2rem)]">
            {/* Header Section */}
            <div className="mb-4 flex-shrink-0 lg:mb-6">
              <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-3 pl-2 lg:gap-4 lg:pl-0">
                  <button
                    onClick={() => router.back()}
                    className="-ml-2 rounded-xl p-2 text-neutral-600 transition-all hover:bg-neutral-100 active:scale-95 lg:hidden dark:text-neutral-400 dark:hover:bg-neutral-800"
                  >
                    <IconArrowLeft className="h-6 w-6" />
                  </button>
                  <IconShoppingCart
                    className="text-brand-500 hidden h-6 w-6 shrink-0 lg:block lg:h-8 lg:w-8"
                    stroke={1.5}
                  />
                  <div>
                    <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                      {editId ? 'Revisi Transaksi' : 'Transaksi Baru'}
                    </h1>
                    <p className="mt-0.5 hidden md:block text-xs font-medium text-neutral-500 lg:mt-2 lg:text-base dark:text-neutral-400">
                      {editId
                        ? 'Ubah detail barang, supplier, dan faktur untuk transaksi pembelian'
                        : 'Catat pembelian barang dari supplier (barang masuk)'}
                    </p>
                  </div>
                </div>

                <div className="hidden items-end gap-3 lg:gap-4 xl:flex">
                  <div className="min-w-[140px] flex-1">
                    <DateInput
                      value={tanggal}
                      onChange={setTanggal}
                      label="Tanggal:"
                      inputSize="md"
                    />
                  </div>
                  <div className="min-w-[140px] flex-1">
                    <TextInput
                      label="Nota:"
                      value={nomorNota}
                      onChange={(e) => setNomorNota(e.target.value)}
                      placeholder="Nomor nota..."
                      inputSize="md"
                    />
                  </div>
                </div>
              </div>

              <div className="relative z-10 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                <div className="flex w-full flex-1 gap-2">
                  <SharedBarcodeSearch
                    ref={searchRef}
                    onItemSelected={handleAddResolvedItem}
                    allowCreateNew={true}
                    onCreateNew={(barcode) => {
                      const isLikelyBarcode = /^[A-Z0-9]{4,}$/i.test(barcode);
                      setNewItemBarcode(isLikelyBarcode ? barcode : '');
                      setNewItemName(isLikelyBarcode ? '' : barcode);
                      setShowNewItemDialog(true);
                    }}
                    disabled={loading || submitting}
                  />
                  <Button
                    variant="secondary"
                    onClick={() => setShowImportWizard(true)}
                    className="flex w-[54px] shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white !p-0 shadow-sm dark:border-neutral-700 dark:bg-neutral-900"
                    title="Import CSV"
                  >
                    <IconFileImport size={22} className="text-neutral-600 dark:text-neutral-400" />
                  </Button>
                </div>

                <div className="animate-fade-in-up hidden xl:block">
                  <SelectInput
                    label="Supplier"
                    value={selectedSupplierId || ''}
                    onChange={(id) => {
                      const s = selectableSuppliers.find((x) => x.id === id);
                      setSelectedSupplierId(id || null);
                      setSupplier(s ? s.nama : '');
                    }}
                    options={selectableSuppliers.map((s) => ({
                      value: s.id,
                      label: s.nama + (s.kontak ? ` (${s.kontak})` : ''),
                    }))}
                    placeholder="-- Pilih Supplier --"
                    className="min-w-[18rem]"
                  />
                </div>

                {canViewHpp && (
                  <div className="hidden min-w-[18rem] flex-col gap-2 xl:flex">
                    <label className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">
                      Total Tagihan:
                    </label>
                    <PriceInput
                      value={totalSupplier || 0}
                      onChange={setTotalSupplier}
                      className="focus:border-brand-500 focus:shadow-brand w-full rounded-xl border border-white/40 bg-white/50 px-4 py-3 shadow-sm backdrop-blur-md transition-all focus:outline-none dark:border-white/10 dark:bg-neutral-900/50"
                      placeholder="0"
                      min={0}
                    />
                  </div>
                )}
              </div>
            </div>

            <PurchasingBulkActionBar
              selectedCount={selectedLineIds.size}
              canViewHpp={canViewHpp}
              onApplyDiscount={handleBulkApplyDiscount}
              onResetDiscount={handleBulkResetDiscount}
              onRemoveSelected={handleRequestBulkRemove}
              onClearSelection={() => setSelectedLineIds(new Set())}
            />

            {/* Main Table Area */}
            <div className="shadow-elevated mb-6 flex min-h-[400px] flex-1 flex-col overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl lg:min-h-0 dark:border-white/10 dark:bg-neutral-900/60">
              <ItemCart
                items={items}
                selectedIndex={selectedIndex}
                editMode={editMode}
                editValue={editValue}
                setSelectedIndex={setSelectedIndex}
                setEditMode={setEditMode}
                setEditValue={setEditValue}
                handleEditSubmit={handleEditSubmit}
                handleEditKeyDown={handleEditKeyDown}
                onUpdateDiskon={updateDiskon}
                selectedLineIds={selectedLineIds}
                onToggleSelectRow={handleToggleSelectRow}
                onToggleSelectAll={handleToggleSelectAll}
                removeItem={removeItem}
                canViewHpp={canViewHpp}
              />
            </div>

            <CheckoutPanel
              subtotalSebelumDiskon={subtotalSebelumDiskon}
              diskonGlobalMode={diskonGlobalMode}
              diskonGlobalValue={diskonGlobalValue}
              diskonGlobalNominal={diskonGlobalNominal}
              onChangeDiskonGlobal={setDiskonGlobal}
              totalSistem={totalSistem}
              totalSupplier={totalSupplier}
              selisih={selisih}
              isValid={isValid}
              setShowResetConfirm={setShowResetConfirm}
              handleSimpan={handleRequestSimpan}
              submitting={submitting}
              itemsCount={items.length}
              itemsNaikCount={itemsNaikCount}
              itemsTurunCount={itemsTurunCount}
              editId={editId}
              isBottomSheetOpen={isBottomSheetOpen}
              setIsBottomSheetOpen={setIsBottomSheetOpen}
              tanggal={tanggal}
              setTanggal={setTanggal}
              nomorNota={nomorNota}
              setNomorNota={setNomorNota}
              selectedSupplierId={selectedSupplierId}
              setSelectedSupplierId={setSelectedSupplierId}
              setSupplierName={setSupplier}
              supplierList={selectableSuppliers}
              setTotalSupplier={setTotalSupplier}
              canViewHpp={canViewHpp}
            />
          </div>

          <NewItemDialog
            open={showNewItemDialog}
            initialBarcode={newItemBarcode}
            initialName={newItemName}
            onClose={() => {
              setShowNewItemDialog(false);
              focusInput();
            }}
            onSubmit={handleCreateNewItem}
          />

          <ImportCSVWizard
            open={showImportWizard}
            onClose={() => {
              setShowImportWizard(false);
              focusInput();
            }}
            onComplete={(
              importedItems: {
                item: import('@/types/inventory').InventoryItem;
                qty: number;
                harga_beli: number;
              }[],
            ) => {
              importedItems.forEach(({ item, qty, harga_beli }) => {
                addItem(
                  {
                    ...item,
                    barcode: item.kode_barcode || item.barcode,
                    harga_beli: harga_beli || item.harga_beli_terakhir || 0,
                    harga_beli_terakhir: item.harga_beli_terakhir || 0,
                    diskon: 0,
                    diskon_persen: 0,
                    diskon_mode: 'rp',
                  },
                  qty,
                );
              });
              setShowImportWizard(false);
              toast.success(`${importedItems.length} macam barang berhasil diimpor`);
              focusInput();
            }}
          />

          {/* Modal Konfirmasi Simpan Pembelian (F9 / Klik Simpan) */}
          <Modal
            isOpen={showSaveConfirmDialog}
            onClose={() => setShowSaveConfirmDialog(false)}
            title={editId ? 'Konfirmasi Simpan Revisi' : 'Konfirmasi Simpan Pembelian'}
            size="md"
            isBottomSheetOnMobile
            nested
          >
            <div className="space-y-4 p-5">
              <p className="text-sm text-neutral-600 dark:text-neutral-300">
                Pastikan ringkasan transaksi pembelian berikut sudah sesuai sebelum disimpan ke sistem:
              </p>

              <div className="space-y-2.5 rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-4 dark:border-neutral-800/80 dark:bg-neutral-900/50">
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-500 dark:text-neutral-400">Supplier</span>
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {supplier || 'Tanpa Supplier (Umum)'}
                  </span>
                </div>
                {nomorNota && (
                  <div className="flex justify-between text-sm">
                    <span className="text-neutral-500 dark:text-neutral-400">Nomor Nota</span>
                    <span className="font-mono font-medium text-neutral-900 dark:text-white">
                      {nomorNota}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-500 dark:text-neutral-400">Tanggal</span>
                  <span className="font-medium text-neutral-900 dark:text-white">{tanggal}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-500 dark:text-neutral-400">Jumlah Macam Barang</span>
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {items.length} macam
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-500 dark:text-neutral-400">Total Qty Fisik</span>
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {items.reduce((acc, it) => acc + (it.qty || 0), 0)} unit
                  </span>
                </div>
                {canViewHpp && (totalDiskonItem > 0 || diskonGlobalNominal > 0) && (
                  <>
                    <div className="flex justify-between border-t border-neutral-200 pt-2 text-sm dark:border-neutral-700/60">
                      <span className="text-neutral-500 dark:text-neutral-400">
                        Subtotal Barang
                      </span>
                      <span className="font-semibold text-neutral-900 tabular-nums dark:text-white">
                        {formatCurrency(subtotalSebelumDiskon)}
                      </span>
                    </div>
                    {totalDiskonItem > 0 && (
                      <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                        <span>Total Hemat Diskon Item</span>
                        <span className="font-semibold tabular-nums">
                          -{formatCurrency(totalDiskonItem)}
                        </span>
                      </div>
                    )}
                    {diskonGlobalNominal > 0 && (
                      <div className="flex justify-between text-sm text-emerald-700 dark:text-emerald-400">
                        <span>
                          Diskon Global
                          {diskonGlobalMode === 'persen' && diskonGlobalValue > 0
                            ? ` (${diskonGlobalValue}%)`
                            : ''}
                        </span>
                        <span className="font-semibold tabular-nums">
                          -{formatCurrency(diskonGlobalNominal)}
                        </span>
                      </div>
                    )}
                  </>
                )}
                <div className="flex items-baseline justify-between border-t border-neutral-200 pt-2 dark:border-neutral-700/60">
                  <span className="text-sm font-bold text-neutral-700 dark:text-neutral-200">
                    Total Transaksi
                  </span>
                  <span className="text-brand-600 dark:text-brand-400 text-lg font-black tabular-nums">
                    {formatCurrency(totalSistem)}
                  </span>
                </div>
              </div>

              {/* Alert jika ada barang yang harganya naik */}
              {itemsNaikCount > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                  <IconTrendingUp className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" size={16} stroke={2.5} />
                  <div>
                    <span className="font-bold">Perhatian Kenaikan Harga: </span>
                    Terdapat <span className="font-black underline">{itemsNaikCount} barang</span> yang harga beli realnya naik dibanding harga beli terakhir di sistem.
                  </div>
                </div>
              )}

              {/* Alert jika ada selisih nota supplier */}
              {totalSupplier > 0 && selisih !== 0 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                  <IconAlertTriangle className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" size={16} />
                  <div>
                    <span className="font-bold">Perbedaan Total Nota: </span>
                    Terdapat selisih {formatCurrency(Math.abs(selisih))} antara Total Tagihan Supplier ({formatCurrency(totalSupplier)}) dan Total Sistem ({formatCurrency(totalSistem)}).
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setShowSaveConfirmDialog(false)}
                  disabled={submitting}
                >
                  Periksa Kembali
                </Button>
                <Button
                  variant="primary"
                  onClick={handleConfirmSimpan}
                  disabled={submitting}
                  leftIcon={submitting ? undefined : <IconCheck size={18} />}
                >
                  {submitting ? 'Menyimpan...' : 'Ya, Simpan Transaksi'}
                </Button>
              </div>
            </div>
          </Modal>

          <Modal
            isOpen={showSuccessDialog}
            onClose={() => setShowSuccessDialog(false)}
            title="Pembelian Berhasil"
            isBottomSheetOnMobile
          >
            <div className="p-6">
              <p className="mb-6 text-neutral-600 dark:text-neutral-400">
                Transaksi pembelian berhasil disimpan. Apakah Anda ingin langsung mencetak label
                barcode untuk barang-barang ini?
              </p>
              <div className="flex justify-end gap-3">
                <Button variant="secondary" onClick={() => setShowSuccessDialog(false)}>
                  Nanti Saja
                </Button>
                <Button
                  variant="primary"
                  leftIcon={<IconPrinter className="h-5 w-5" />}
                  onClick={() => {
                    resetBulkPrint();
                    lastPurchaseItems.forEach((item) => {
                      if (item.qty > 0) {
                        addBulkPrintItem(item, item.qty);
                      }
                    });
                    router.push('/bulk-print');
                  }}
                >
                  Cetak Label Sekarang
                </Button>
              </div>
            </div>
          </Modal>

          <ConfirmDialog
            isOpen={showResetConfirm}
            title="Konfirmasi Reset"
            message="Apakah Anda yakin ingin mengosongkan daftar pembelian? Semua item yang telah dimasukkan akan dihapus."
            confirmLabel="Ya, Reset"
            cancelLabel="Batal"
            onConfirm={() => {
              reset();
              setSelectedLineIds(new Set());
              setTotalSupplier(0);
              focusInput();
              setShowResetConfirm(false);
              setIsBottomSheetOpen(false);
            }}
            onCancel={() => setShowResetConfirm(false)}
            danger={true}
          />

          <ConfirmDialog
            isOpen={showBulkRemoveConfirm}
            title="Hapus Barang Terpilih"
            message={`Apakah Anda yakin ingin menghapus ${selectedLineIds.size} barang terpilih dari keranjang pembelian?`}
            confirmLabel={`Ya, Hapus (${selectedLineIds.size})`}
            cancelLabel="Batal"
            onConfirm={executeBulkRemove}
            onCancel={() => setShowBulkRemoveConfirm(false)}
            danger={true}
          />

          <ConfirmDialog
            isOpen={!!confirmDiscontinuedItem}
            title="Aktifkan Barang"
            message={`Barang "${confirmDiscontinuedItem?.nama_barang}" saat ini berstatus Discontinue. Yakin ingin menambahkannya ke daftar pembelian? (Status barang akan otomatis kembali aktif).`}
            confirmLabel="Ya, Aktifkan & Tambahkan"
            cancelLabel="Batal"
            onConfirm={handleConfirmDiscontinued}
            onCancel={() => {
              setConfirmDiscontinuedItem(null);
              focusInput();
            }}
          />
        </RoleGuard>
      </AmbientLayout>
    </ErrorBoundary>
  );
}

export default function PembelianPage() {
  return (
    <Suspense fallback={<PageLoadingSpinner />}>
      <PembelianPageContent />
    </Suspense>
  );
}
