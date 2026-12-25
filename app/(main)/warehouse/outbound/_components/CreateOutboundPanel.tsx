'use client';

import React, { useMemo } from 'react';
import { toast } from 'sonner';
import {
  IconAlertCircle,
  IconBuildingWarehouse,
  IconCheck,
  IconMinus,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import {
  Button,
  SelectInput,
  TextInput,
  ResponsivePanel,
  useConfirm,
} from '@/components/ui';
import {
  WarehouseBarcodeSearch,
  type WarehouseSearchResultItem,
} from '@/components/warehouse/WarehouseBarcodeSearch';
import { Gudang, TipePengeluaranGudang } from '@/types/warehouse';
import { formatCurrency } from '@/lib/utils';
import {
  OutboundCartItem,
  getCartItemQtyValidationError,
} from '../_hooks/useWarehouseOutbounds';
import { OUTBOUND_TIPE_LIST } from './OutboundStatusBadge';

export interface CreateOutboundPanelProps {
  isOpen: boolean;
  onForceClose: () => void;
  isSupervisorOrAdmin: boolean;
  isRestrictedBranchUser: boolean;
  userAssignedWarehouse: Gudang | null;
  warehouses: Gudang[];
  formGudangId: string;
  onChangeGudang: (gudangId: string) => void;
  formTipe: TipePengeluaranGudang;
  onChangeTipe: (tipe: TipePengeluaranGudang) => void;
  formCatatan: string;
  onChangeCatatan: (catatan: string) => void;
  cartItems: OutboundCartItem[];
  onAddItem: (
    item: WarehouseSearchResultItem,
  ) => { status: 'success' | 'error'; message: string } | void;
  onRemoveItem: (inventoryId: string) => void;
  onUpdateQty: (inventoryId: string, qty: number | string) => void;
  onUpdateAlasan: (inventoryId: string, alasan: string) => void;
  onClearCart: () => void;
  onSubmit: (options: { autoApprove: boolean }) => Promise<void> | void;
  isSubmitting: boolean;
}

export default function CreateOutboundPanel({
  isOpen,
  onForceClose,
  isSupervisorOrAdmin,
  isRestrictedBranchUser,
  userAssignedWarehouse,
  warehouses,
  formGudangId,
  onChangeGudang,
  formTipe,
  onChangeTipe,
  formCatatan,
  onChangeCatatan,
  cartItems,
  onAddItem,
  onRemoveItem,
  onUpdateQty,
  onUpdateAlasan,
  onClearCart,
  onSubmit,
  isSubmitting,
}: CreateOutboundPanelProps) {
  const confirm = useConfirm();

  const itemValidationErrors = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const item of cartItems) {
      map[item.inventory_id] = getCartItemQtyValidationError(item);
    }
    return map;
  }, [cartItems]);

  const hasInvalidQty = useMemo(
    () => cartItems.some((item) => Boolean(itemValidationErrors[item.inventory_id])),
    [cartItems, itemValidationErrors],
  );

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalNominal = 0;
    for (const item of cartItems) {
      const qtyNum = Number(item.qty);
      if (Number.isFinite(qtyNum) && qtyNum > 0) {
        totalQty += qtyNum;
        totalNominal += qtyNum * (item.harga_beli_terakhir || 0);
      }
    }
    return {
      totalItems: cartItems.length,
      totalQty,
      totalNominal,
    };
  }, [cartItems]);

  const isDirty = cartItems.length > 0 || formCatatan.trim().length > 0;
  const canSubmit = cartItems.length > 0 && !hasInvalidQty && !isSubmitting && Boolean(formGudangId);

  const handleRequestClose = () => {
    if (isSubmitting) return;
    if (!isDirty) {
      onForceClose();
      return;
    }
    void confirm({
      title: 'Buang Draft Pengeluaran?',
      message: (
        <>
          Anda memiliki <strong>{cartItems.length} barang</strong> atau catatan yang belum
          disimpan. Yakin ingin menutup formulir ini?
        </>
      ),
      confirmLabel: 'Ya, Buang & Tutup',
      cancelLabel: 'Lanjut Mengisi',
      danger: true,
      onConfirm: () => {
        onForceClose();
      },
    });
  };

  const handleGudangChange = (nextGudangId: string) => {
    if (nextGudangId === formGudangId) return;
    if (cartItems.length > 0) {
      void confirm({
        title: 'Ganti Gudang Sumber?',
        message: (
          <>
            Mengganti gudang sumber akan mengosongkan{' '}
            <strong>{cartItems.length} barang</strong> di daftar pengeluaran.
          </>
        ),
        confirmLabel: 'Ya, Ganti & Kosongkan',
        danger: true,
        onConfirm: () => {
          onChangeGudang(nextGudangId);
          onClearCart();
        },
      });
      return;
    }
    onChangeGudang(nextGudangId);
  };

  const handleApproveNowClick = () => {
    if (!canSubmit) return;
    const gudangNama =
      warehouses.find((g) => g.id === formGudangId)?.nama || 'gudang terpilih';
    void confirm({
      title: 'Setujui & Potong Stok Sekarang?',
      message: (
        <>
          Sebanyak <strong>{totals.totalItems} jenis barang</strong> (total{' '}
          <strong>{totals.totalQty} unit</strong>, estimasi HPP{' '}
          <strong>{formatCurrency(totals.totalNominal)}</strong>) akan langsung dipotong dari{' '}
          <strong>{gudangNama}</strong> dan dicatat ke jurnal beban buku besar.
        </>
      ),
      confirmLabel: 'Ya, Potong Stok',
      danger: true,
      onConfirm: async () => {
        await onSubmit({ autoApprove: true });
      },
    });
  };

  return (
    <ResponsivePanel
      isOpen={isOpen}
      onClose={handleRequestClose}
      title={isSupervisorOrAdmin ? 'Catat Pengeluaran Barang' : 'Ajukan Pengeluaran (Draft)'}
      size="xl"
      footer={
        <div className="space-y-2.5">
          {/* Live Summary Bar */}
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <div className="text-neutral-600 dark:text-neutral-400 tabular-nums">
              <strong className="text-neutral-900 dark:text-white">{totals.totalItems}</strong>{' '}
              jenis ·{' '}
              <strong className="text-neutral-900 dark:text-white">{totals.totalQty}</strong> unit
            </div>
            <div className="text-right">
              <span className="text-neutral-500 dark:text-neutral-400">Estimasi HPP: </span>
              <span className="font-mono text-sm font-bold text-rose-700 tabular-nums dark:text-rose-400">
                {formatCurrency(totals.totalNominal)}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Nilai HPP final mengikuti harga beli terakhir di master barang saat persetujuan.
          </p>

          {/* Actions */}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              size="sm"
              variant="subtle"
              disabled={isSubmitting}
              onClick={handleRequestClose}
              className="w-full whitespace-nowrap sm:w-auto"
            >
              Batal
            </Button>

            {isSupervisorOrAdmin ? (
              <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canSubmit}
                  loading={isSubmitting}
                  onClick={() => void onSubmit({ autoApprove: false })}
                  className="whitespace-nowrap"
                >
                  Simpan Draft
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  leftIcon={<IconCheck size={16} aria-hidden="true" />}
                  disabled={!canSubmit}
                  loading={isSubmitting}
                  onClick={handleApproveNowClick}
                  className="whitespace-nowrap"
                >
                  Setujui &amp; Potong Stok
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={!canSubmit}
                loading={isSubmitting}
                onClick={() => void onSubmit({ autoApprove: false })}
                className="w-full whitespace-nowrap sm:w-auto"
              >
                Ajukan Draft
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Staff workflow notice */}
        {!isSupervisorOrAdmin && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300">
            <IconAlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <div>
              <strong className="font-bold">Alur Pengajuan Staf:</strong> Dokumen disimpan
              sebagai <strong>Menunggu Persetujuan</strong> dan belum memotong stok hingga
              disetujui Supervisor / Admin.
            </div>
          </div>
        )}

        {/* Gudang Sumber */}
        <div>
          {isRestrictedBranchUser ? (
            <div className="space-y-1">
              <span className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Gudang Sumber
              </span>
              <div className="flex items-center gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60">
                <IconBuildingWarehouse
                  size={18}
                  className="shrink-0 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-bold text-neutral-900 dark:text-white">
                    {userAssignedWarehouse?.nama ||
                      warehouses.find((g) => g.id === formGudangId)?.nama ||
                      'Gudang Tugas'}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Otomatis mengikuti lokasi gudang tugas akun Anda.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <SelectInput
              label="Gudang Sumber"
              required
              usePortal={false}
              value={formGudangId}
              onChange={handleGudangChange}
              options={warehouses.map((g) => ({
                value: g.id,
                label: `${g.nama} (${g.kode_gudang})`,
              }))}
            />
          )}
        </div>

        {/* Category Visual Chip Grid (2x3) */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Kategori Pengeluaran <span className="text-rose-500">*</span>
          </span>
          <div
            role="radiogroup"
            aria-label="Kategori pengeluaran gudang"
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
          >
            {OUTBOUND_TIPE_LIST.map((tipe) => {
              const Icon = tipe.icon;
              const isSelected = formTipe === tipe.value;
              return (
                <button
                  key={tipe.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onChangeTipe(tipe.value)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] ${
                    isSelected
                      ? tipe.chipActiveClass
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Icon size={16} stroke={2} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{tipe.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Document Note */}
        <TextInput
          label="Catatan Dokumen (Opsional)"
          value={formCatatan}
          onChange={(e) => onChangeCatatan(e.target.value)}
          placeholder="Contoh: Pecah saat bongkar muat palet A3"
        />

        {/* Barcode Search (reused) */}
        <div className="space-y-1.5 pt-1">
          <span className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Tambah Barang dari Gudang Terpilih <span className="text-rose-500">*</span>
          </span>
          <WarehouseBarcodeSearch
            gudangAsalId={formGudangId}
            autoFocus={false}
            disabled={!formGudangId || isSubmitting}
            placeholder="Scan barcode atau ketik nama barang..."
            onItemSelected={(item) => onAddItem(item)}
            onOutOfStock={(item) => {
              toast.error(`Stok ${item.nama_barang} di gudang ini kosong (0)`);
            }}
            mobileCameraScan={{
              enabled: true,
              defaultMode: 'single',
              allowModeToggle: true,
              title: 'Scan Barang Outbound',
              subtitle: 'Pindai barcode/QR barang yang akan dikeluarkan',
            }}
          />
        </div>

        {/* Cart List */}
        <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
            <span className="font-bold text-neutral-700 dark:text-neutral-200">
              Daftar Barang Dikeluarkan ({cartItems.length} item)
            </span>
            {cartItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  void confirm({
                    title: 'Kosongkan Daftar Barang?',
                    message: `Hapus semua (${cartItems.length}) barang dari daftar pengeluaran ini?`,
                    confirmLabel: 'Ya, Kosongkan',
                    danger: true,
                    onConfirm: onClearCart,
                  });
                }}
                className="text-[11px] font-semibold text-rose-600 hover:underline focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none rounded dark:text-rose-400"
              >
                Kosongkan
              </button>
            )}
          </div>

          {cartItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
              Belum ada barang dipilih. Cari nama barang atau scan barcode di atas.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {cartItems.map((item) => {
                const qtyErr = itemValidationErrors[item.inventory_id];
                const qtyNum = Number(item.qty);
                const subtotal =
                  Number.isFinite(qtyNum) && qtyNum > 0
                    ? qtyNum * (item.harga_beli_terakhir || 0)
                    : 0;
                const canDecrement = Number.isFinite(qtyNum) && qtyNum > 1;
                const canIncrement =
                  Number.isFinite(qtyNum) && qtyNum < item.stok_tersedia;

                return (
                  <div
                    key={item.inventory_id}
                    className={`space-y-2.5 p-3.5 text-xs ${
                      qtyErr ? 'bg-rose-50/40 dark:bg-rose-950/15' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-neutral-900 dark:text-white">
                          {item.nama_barang}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                          <span className="font-mono">{item.kode_barcode || 'Tanpa barcode'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Stok: <strong className="text-neutral-700 dark:text-neutral-200">{item.stok_tersedia} {item.unit}</strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Est. HPP {formatCurrency(item.harga_beli_terakhir || 0)}/{item.unit}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.inventory_id)}
                        aria-label={`Hapus ${item.nama_barang}`}
                        title="Hapus barang"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none active:scale-95 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                      >
                        <IconTrash size={16} aria-hidden="true" />
                      </button>
                    </div>

                    {/* Stepper + Subtotal */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor={`outbound-qty-${item.inventory_id}`}
                          className="mr-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
                        >
                          Qty:
                        </label>
                        <div className="inline-flex items-center overflow-hidden rounded-lg border border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-800">
                          <button
                            type="button"
                            disabled={!canDecrement}
                            aria-label={`Kurangi jumlah ${item.nama_barang}`}
                            onClick={() =>
                              onUpdateQty(item.inventory_id, Math.max(1, (qtyNum || 1) - 1))
                            }
                            className="flex h-8 w-8 items-center justify-center text-neutral-700 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-200 dark:hover:bg-neutral-700"
                          >
                            <IconMinus size={14} aria-hidden="true" />
                          </button>
                          <input
                            id={`outbound-qty-${item.inventory_id}`}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={item.stok_tersedia}
                            step={1}
                            value={item.qty}
                            aria-invalid={Boolean(qtyErr)}
                            aria-describedby={
                              qtyErr ? `outbound-qty-err-${item.inventory_id}` : undefined
                            }
                            onFocus={(e) => e.target.select()}
                            onKeyDown={(e) => {
                              if (['e', 'E', '+', '-', '.'].includes(e.key)) {
                                e.preventDefault();
                              }
                            }}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                onUpdateQty(item.inventory_id, '');
                                return;
                              }
                              const parsed = Number(raw);
                              onUpdateQty(item.inventory_id, Number.isNaN(parsed) ? raw : parsed);
                            }}
                            className="h-8 w-14 border-x border-neutral-200 bg-transparent text-center text-xs font-bold text-neutral-900 tabular-nums focus:outline-none dark:border-neutral-700 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={!canIncrement}
                            aria-label={`Tambah jumlah ${item.nama_barang}`}
                            onClick={() =>
                              onUpdateQty(
                                item.inventory_id,
                                Math.min(item.stok_tersedia, (qtyNum || 0) + 1),
                              )
                            }
                            className="flex h-8 w-8 items-center justify-center text-neutral-700 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-200 dark:hover:bg-neutral-700"
                          >
                            <IconPlus size={14} aria-hidden="true" />
                          </button>
                        </div>
                        <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                          {item.unit}
                        </span>
                      </div>

                      <div className="text-right font-mono text-xs font-semibold text-neutral-900 tabular-nums dark:text-white">
                        {formatCurrency(subtotal)}
                      </div>
                    </div>

                    {qtyErr && (
                      <p
                        id={`outbound-qty-err-${item.inventory_id}`}
                        role="alert"
                        className="text-[11px] font-medium text-rose-600 dark:text-rose-400"
                      >
                        {qtyErr}
                      </p>
                    )}

                    {/* Per-item alasan */}
                    <div>
                      <label
                        htmlFor={`outbound-alasan-${item.inventory_id}`}
                        className="sr-only"
                      >
                        Alasan untuk {item.nama_barang}
                      </label>
                      <input
                        id={`outbound-alasan-${item.inventory_id}`}
                        type="text"
                        value={item.alasan}
                        onChange={(e) => onUpdateAlasan(item.inventory_id, e.target.value)}
                        placeholder="Alasan khusus item ini (opsional, mis. segel bocor)"
                        className="focus:border-brand-500 focus:ring-brand-500/20 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-[11px] text-neutral-800 transition-colors focus:bg-white focus:ring-2 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:placeholder:text-neutral-500"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ResponsivePanel>
  );
}
