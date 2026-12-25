import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { InventoryItem } from '@/types/inventory';
import { getLocalDateString } from '@/lib/utils';
import type { InquiryPrefillPayload } from '@/types/inquiry';
import {
  DiscountMode,
  calculateItemDiscount,
  calculateGlobalDiscount,
  resolveInitialDiscountMode,
  computeSelisihPembelian,
  sanitizePercent,
} from '@/lib/utils/pembelian-discount';

export interface CartItem extends InventoryItem {
  lineId?: string;
  pembelian_item_id?: string;
  qty: number;
  diskon: number;
  diskon_persen?: number;
  diskon_mode?: DiscountMode;
  harga_final: number;
  subtotal: number;
}

let cartLineCounter = 0;
function createCartLineId(itemId: string): string {
  cartLineCounter += 1;
  return `${itemId}:${Date.now()}:${cartLineCounter}`;
}

function isTargetCartItem(items: CartItem[], item: CartItem, targetId: string): boolean {
  const hasLineIdMatch = items.some((entry) => entry.lineId === targetId);
  return hasLineIdMatch ? item.lineId === targetId : item.id === targetId;
}

let isRevisionStoreActive = false;

const pembelianDraftStorage = createJSONStorage(() => ({
  getItem: (name: string) => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(name);
  },
  setItem: (name: string, value: string) => {
    if (typeof window === 'undefined' || isRevisionStoreActive) return;
    window.localStorage.setItem(name, value);
  },
  removeItem: (name: string) => {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(name);
  },
}));

interface PembelianStore {
  items: CartItem[];
  supplierId: string | null;
  gudangId: string | null;
  tanggal: string;
  originalTanggal: string | null;
  tanggalIsManual: boolean;
  nomorNota: string;
  totalSupplier: number;
  diskonGlobalMode: DiscountMode;
  diskonGlobalValue: number;
  editId: string | null;
  sourceInquiry: {
    inquiryId: string;
    inquiryItemIds: string[];
    nomorInquiry: string;
  } | null;

  loadPembelian: (pembelian: any) => void;
  loadFromInquiry: (payload: InquiryPrefillPayload) => void;
  clearSourceInquiry: () => void;
  addItem: (
    item: InventoryItem & {
      lineId?: string;
      pembelian_item_id?: string;
      diskon_persen?: number;
      diskon_mode?: DiscountMode;
      harga_final?: number;
    },
    initialQty?: number,
  ) => void;
  updateQty: (id: string, qty: number) => void;
  updateHargaBeli: (id: string, harga: number) => void;
  updateDiskon: (id: string, value: number, mode?: DiscountMode) => void;
  bulkUpdateDiskon: (
    lineIds: string[],
    value: number,
    mode: DiscountMode,
  ) => { appliedCount: number; skippedIds: string[]; skippedNames: string[] };
  bulkRemoveItems: (lineIds: string[]) => void;
  updateHargaJual: (id: string, harga: number) => void;
  removeItem: (id: string) => void;
  setSupplier: (id: string | null) => void;
  setGudangId: (id: string | null) => void;
  setTanggal: (tanggal: string, options?: { manual?: boolean }) => void;
  syncTanggalHariIni: () => void;
  setNomorNota: (nota: string) => void;
  setTotalSupplier: (total: number) => void;
  setDiskonGlobal: (value: number, mode?: DiscountMode) => void;
  reset: () => void;

  getTotalBruto: () => number;
  getSubtotalSebelumDiskon: () => number;
  getTotalDiskonItem: () => number;
  getDiskonGlobalNominal: () => number;
  getTotalSistem: () => number;
  getSelisih: () => number;
}

export const usePembelianStore = create<PembelianStore>()(
  persist(
    (set, get) => ({
      items: [],
      supplierId: null,
      gudangId: null,
      tanggal: getLocalDateString(),
      originalTanggal: null,
      tanggalIsManual: false,
      nomorNota: '',
      totalSupplier: 0,
      diskonGlobalMode: 'rp',
      diskonGlobalValue: 0,
      editId: null,
      sourceInquiry: null,

      loadFromInquiry: (payload) => {
        isRevisionStoreActive = false;
        set({
          items: payload.items.map((item) => {
            const hargaBeli = Math.max(0, Number(item.harga_beli || 0));
            const qty = Math.max(1, Math.round(Number(item.qty || 1)));
            return {
              id: item.inventory_id,
              lineId: createCartLineId(item.inventory_id),
              kode_barcode: item.kode_barcode || '',
              barcode: item.kode_barcode || '',
              nama_barang: item.nama_barang,
              unit: item.unit || 'pcs',
              harga_beli: hargaBeli,
              harga_beli_terakhir: hargaBeli,
              harga_jual: Math.max(0, Number(item.harga_jual || 0)),
              stok: 0,
              qty,
              diskon: 0,
              diskon_persen: 0,
              diskon_mode: 'rp' as DiscountMode,
              harga_final: hargaBeli,
              subtotal: qty * hargaBeli,
            } as unknown as CartItem;
          }),
          supplierId: payload.supplierId,
          gudangId: payload.gudangId,
          tanggal: getLocalDateString(),
          originalTanggal: null,
          tanggalIsManual: false,
          nomorNota: '',
          totalSupplier: 0,
          diskonGlobalMode: 'rp',
          diskonGlobalValue: 0,
          editId: null,
          sourceInquiry: {
            inquiryId: payload.inquiryId,
            inquiryItemIds: payload.inquiryItemIds,
            nomorInquiry: payload.nomorInquiry,
          },
        });
      },

      clearSourceInquiry: () => set({ sourceInquiry: null }),

      loadPembelian: (pembelian) => {
        const globalMode = resolveInitialDiscountMode(
          pembelian.diskon_nominal,
          pembelian.diskon_persen,
        );
        const globalValue =
          globalMode === 'persen'
            ? Number(pembelian.diskon_persen || 0)
            : Number(pembelian.diskon_nominal || 0);

        isRevisionStoreActive = true;
        set({
          items: (pembelian.items || []).map((item: any) => {
            const id = item.inventory_id || item.id;
            const hargaBeli = Number(item.harga_beli ?? 0);
            const itemMode = resolveInitialDiscountMode(item.diskon, item.diskon_persen);
            const inputVal =
              itemMode === 'persen'
                ? Number(item.diskon_persen || 0)
                : Number(item.diskon || 0);
            const calc = calculateItemDiscount(hargaBeli, itemMode, inputVal);
            const hargaFinal = item.harga_final != null ? Number(item.harga_final) : calc.hargaFinal;

            return {
              lineId: createCartLineId(id),
              pembelian_item_id: item.pembelian_id ? item.id : undefined,
              id,
              barcode: item.barcode || item.kode_barcode || item.inventory?.kode_barcode || '',
              kode_barcode: item.kode_barcode || item.barcode || item.inventory?.kode_barcode || '',
              nama_barang: item.nama_barang,
              qty: item.qty,
              harga_beli: hargaBeli,
              harga_beli_terakhir:
                item.harga_beli_terakhir ?? item.inventory?.harga_beli_terakhir ?? hargaBeli,
              harga_jual: item.harga_jual,
              diskon: item.diskon != null ? Number(item.diskon) : calc.diskonNominal,
              diskon_persen:
                item.diskon_persen != null ? Number(item.diskon_persen) : calc.diskonPersen,
              diskon_mode: itemMode,
              harga_final: hargaFinal,
              subtotal: hargaFinal * item.qty,
            };
          }),
          supplierId: pembelian.supplier_id,
          gudangId: pembelian.gudang_id ?? null,
          tanggal: pembelian.tanggal,
          originalTanggal: pembelian.tanggal,
          tanggalIsManual: false,
          nomorNota: pembelian.nomor_nota || '',
          totalSupplier: pembelian.total_supplier || 0,
          diskonGlobalMode: globalMode,
          diskonGlobalValue: globalValue,
          editId: pembelian.id,
        });
      },

      addItem: (item, initialQty = 1) =>
        set((state) => {
          const mode: DiscountMode =
            item.diskon_mode ?? resolveInitialDiscountMode(item.diskon, item.diskon_persen);
          const rawDiskonVal =
            mode === 'persen' ? Number(item.diskon_persen || 0) : Number(item.diskon || 0);
          const calc = calculateItemDiscount(item.harga_beli || 0, mode, rawDiskonVal);

          const existingIndex = state.items.findIndex(
            (i) =>
              i.id === item.id &&
              i.harga_beli === item.harga_beli &&
              (i.diskon || 0) === calc.diskonNominal &&
              (i.diskon_persen || 0) === calc.diskonPersen &&
              (i.diskon_mode ?? 'rp') === mode,
          );

          if (existingIndex >= 0) {
            return {
              items: state.items.map((entry, i) =>
                i === existingIndex
                  ? {
                      ...entry,
                      qty: entry.qty + initialQty,
                      subtotal: (entry.qty + initialQty) * entry.harga_final,
                    }
                  : entry,
              ),
            };
          }

          const harga_final = item.harga_final ?? calc.hargaFinal;
          const newItem: CartItem = {
            ...item,
            lineId: createCartLineId(item.id),
            harga_beli_terakhir: item.harga_beli_terakhir ?? item.harga_beli ?? 0,
            diskon: calc.diskonNominal,
            diskon_persen: calc.diskonPersen,
            diskon_mode: mode,
            qty: initialQty,
            harga_final,
            subtotal: harga_final * initialQty,
          };

          const nextDatePatch =
            state.items.length === 0 && !state.editId && !state.tanggalIsManual
              ? { tanggal: getLocalDateString() }
              : {};

          return { items: [...state.items, newItem], ...nextDatePatch };
        }),

      updateQty: (id, qty) =>
        set((state) => {
          if (qty <= 0) {
            return {
              items: state.items.filter((item) => !isTargetCartItem(state.items, item, id)),
            };
          }
          return {
            items: state.items.map((item) =>
              isTargetCartItem(state.items, item, id)
                ? { ...item, qty, subtotal: qty * item.harga_final }
                : item,
            ),
          };
        }),

      updateHargaBeli: (id, harga) =>
        set((state) => {
          return {
            items: state.items.map((item) => {
              if (!isTargetCartItem(state.items, item, id)) return item;
              const mode: DiscountMode =
                item.diskon_mode ?? resolveInitialDiscountMode(item.diskon, item.diskon_persen);
              const inputVal =
                mode === 'persen' ? Number(item.diskon_persen || 0) : Number(item.diskon || 0);
              const calc = calculateItemDiscount(harga, mode, inputVal);
              return {
                ...item,
                harga_beli: harga,
                diskon: calc.diskonNominal,
                diskon_persen: calc.diskonPersen,
                diskon_mode: mode,
                harga_final: calc.hargaFinal,
                subtotal: item.qty * calc.hargaFinal,
              };
            }),
          };
        }),

      updateDiskon: (id, value, mode) =>
        set((state) => ({
          items: state.items.map((item) => {
            if (!isTargetCartItem(state.items, item, id)) return item;
            const nextMode: DiscountMode =
              mode ??
              item.diskon_mode ??
              resolveInitialDiscountMode(item.diskon, item.diskon_persen);
            const calc = calculateItemDiscount(item.harga_beli || 0, nextMode, value);
            return {
              ...item,
              diskon_mode: nextMode,
              diskon: calc.diskonNominal,
              diskon_persen: calc.diskonPersen,
              harga_final: calc.hargaFinal,
              subtotal: item.qty * calc.hargaFinal,
            };
          }),
        })),

      bulkUpdateDiskon: (lineIds, value, mode) => {
        const targetSet = new Set(lineIds);
        const skippedIds: string[] = [];
        const skippedNames: string[] = [];
        let appliedCount = 0;

        set((state) => ({
          items: state.items.map((item) => {
            const rowKey = item.lineId ?? item.id;
            if (!targetSet.has(rowKey)) return item;

            if (mode === 'rp') {
              const safeVal = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
              if ((item.harga_beli || 0) < safeVal) {
                skippedIds.push(rowKey);
                skippedNames.push(item.nama_barang);
                return item;
              }
            }

            const calc = calculateItemDiscount(item.harga_beli || 0, mode, value);
            appliedCount += 1;
            return {
              ...item,
              diskon_mode: mode,
              diskon: calc.diskonNominal,
              diskon_persen: calc.diskonPersen,
              harga_final: calc.hargaFinal,
              subtotal: item.qty * calc.hargaFinal,
            };
          }),
        }));

        return { appliedCount, skippedIds, skippedNames };
      },

      bulkRemoveItems: (lineIds) => {
        const targetSet = new Set(lineIds);
        set((state) => ({
          items: state.items.filter((item) => !targetSet.has(item.lineId ?? item.id)),
        }));
      },

      updateHargaJual: (id, harga) =>
        set((state) => {
          return {
            items: state.items.map((item) => {
              if (!isTargetCartItem(state.items, item, id)) return item;
              return { ...item, harga_jual: harga };
            }),
          };
        }),

      removeItem: (id) =>
        set((state) => ({
          items: state.items.filter((item) => !isTargetCartItem(state.items, item, id)),
        })),

      setSupplier: (id) => set({ supplierId: id }),
      setGudangId: (id) => set({ gudangId: id }),
      setTanggal: (tanggal, options) =>
        set((state) => {
          if (state.editId !== null) return state;
          const isManual = options?.manual ?? true;
          return {
            tanggal,
            tanggalIsManual: isManual ? true : state.tanggalIsManual,
          };
        }),
      syncTanggalHariIni: () =>
        set((state) => {
          if (state.editId !== null) return state;
          if (state.items.length > 0 && state.tanggalIsManual) return state;
          const today = getLocalDateString();
          const nextIsManual = state.items.length === 0 ? false : state.tanggalIsManual;
          if (state.tanggal === today && state.tanggalIsManual === nextIsManual) {
            return state;
          }
          return {
            tanggal: today,
            tanggalIsManual: nextIsManual,
          };
        }),
      setNomorNota: (nota) => set({ nomorNota: nota }),
      setTotalSupplier: (total) => set({ totalSupplier: total }),
      setDiskonGlobal: (value, mode) =>
        set((state) => {
          const nextMode = mode ?? state.diskonGlobalMode ?? 'rp';
          const nextValue =
            nextMode === 'persen'
              ? sanitizePercent(value)
              : Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
          return {
            diskonGlobalMode: nextMode,
            diskonGlobalValue: nextValue,
          };
        }),

      reset: () => {
        isRevisionStoreActive = false;
        set({
          items: [],
          supplierId: null,
          gudangId: null,
          tanggal: getLocalDateString(),
          originalTanggal: null,
          tanggalIsManual: false,
          nomorNota: '',
          totalSupplier: 0,
          diskonGlobalMode: 'rp',
          diskonGlobalValue: 0,
          editId: null,
          sourceInquiry: null,
        });
      },

      getTotalBruto: () => {
        return get().items.reduce((sum, item) => sum + (item.harga_beli || 0) * item.qty, 0);
      },

      getSubtotalSebelumDiskon: () => {
        return get().items.reduce((sum, item) => sum + item.subtotal, 0);
      },

      getTotalDiskonItem: () => {
        return get().items.reduce((sum, item) => sum + (item.diskon || 0) * item.qty, 0);
      },

      getDiskonGlobalNominal: () => {
        const subtotal = get().getSubtotalSebelumDiskon();
        const mode = get().diskonGlobalMode ?? 'rp';
        const val = get().diskonGlobalValue ?? 0;
        return calculateGlobalDiscount(subtotal, mode, val).diskonNominal;
      },

      getTotalSistem: () => {
        const subtotal = get().getSubtotalSebelumDiskon();
        const diskonGlobal = get().getDiskonGlobalNominal();
        return Math.max(0, subtotal - diskonGlobal);
      },

      getSelisih: () => {
        return computeSelisihPembelian(get().totalSupplier, get().getTotalSistem());
      },
    }),
    {
      name: 'pembelian-draft-storage',
      version: 1,
      storage: pembelianDraftStorage,
      partialize: (state) => ({
        items: state.items,
        supplierId: state.supplierId,
        gudangId: state.gudangId,
        tanggal: state.tanggal,
        tanggalIsManual: state.tanggalIsManual,
        nomorNota: state.nomorNota,
        totalSupplier: state.totalSupplier,
        diskonGlobalMode: state.diskonGlobalMode,
        diskonGlobalValue: state.diskonGlobalValue,
        sourceInquiry: state.sourceInquiry,
      }),
      migrate: (persistedState) => {
        isRevisionStoreActive = false;
        if (!persistedState || typeof persistedState !== 'object') {
          return {
            items: [],
            supplierId: null,
            gudangId: null,
            tanggal: getLocalDateString(),
            originalTanggal: null,
            tanggalIsManual: false,
            nomorNota: '',
            totalSupplier: 0,
            diskonGlobalMode: 'rp' as DiscountMode,
            diskonGlobalValue: 0,
            editId: null,
            sourceInquiry: null,
          };
        }
        const state = persistedState as Partial<PembelianStore>;
        return {
          ...state,
          editId: null,
          originalTanggal: null,
          tanggalIsManual: false,
        };
      },
      merge: (persistedState, currentState) => {
        isRevisionStoreActive = false;
        const incoming =
          persistedState && typeof persistedState === 'object'
            ? (persistedState as Partial<PembelianStore>)
            : {};
        return {
          ...currentState,
          ...incoming,
          editId: null,
          originalTanggal: null,
        };
      },
      onRehydrateStorage: () => (state) => {
        isRevisionStoreActive = false;
        state?.syncTanggalHariIni();
      },
    },
  ),
);

export interface PrintItem extends InventoryItem {
  qty: number;
}

const PURCHASE_ONLY_PRINT_KEYS = [
  'lineId',
  'pembelian_item_id',
  'diskon_persen',
  'diskon_mode',
  'harga_final',
  'subtotal',
] as const;

/** Strips purchase-cart metadata so print items always match by inventory `id`. */
function sanitizePrintItem<T extends InventoryItem>(item: T): T {
  const cleanItem = { ...item } as T & Record<string, unknown>;
  for (const key of PURCHASE_ONLY_PRINT_KEYS) {
    delete cleanItem[key];
  }
  return cleanItem;
}

function isTargetPrintItem(item: PrintItem, targetId: string): boolean {
  return item.id === targetId || (item as PrintItem & { lineId?: string }).lineId === targetId;
}

interface BulkPrintStore {
  items: PrintItem[];

  addItem: (item: InventoryItem, initialQty?: number) => void;
  updateQty: (id: string, qty: number) => void;
  removeItem: (id: string) => void;
  reset: () => void;
}

export const useBulkPrintStore = create<BulkPrintStore>()(
  persist(
    (set) => ({
      items: [],

      addItem: (item, initialQty = 1) =>
        set((state) => {
          const cleanItem = sanitizePrintItem(item);
          const existingIndex = state.items.findIndex((i) => i.id === cleanItem.id);

          if (existingIndex >= 0) {
            return {
              items: state.items.map((entry, i) =>
                i === existingIndex ? { ...entry, qty: entry.qty + initialQty } : entry,
              ),
            };
          }

          const newItem: PrintItem = {
            ...cleanItem,
            qty: initialQty,
          };

          return { items: [...state.items, newItem] };
        }),

      updateQty: (id, qty) =>
        set((state) => {
          if (qty <= 0) {
            return { items: state.items.filter((item) => !isTargetPrintItem(item, id)) };
          }
          return {
            items: state.items.map((item) =>
              isTargetPrintItem(item, id) ? { ...item, qty } : item,
            ),
          };
        }),

      removeItem: (id) =>
        set((state) => ({
          items: state.items.filter((item) => !isTargetPrintItem(item, id)),
        })),

      reset: () =>
        set({
          items: [],
        }),
    }),
    {
      name: 'bulk-print-draft-storage',
      version: 1,
      migrate: (persistedState) => {
        if (!persistedState || typeof persistedState !== 'object') {
          return { items: [] };
        }
        const state = persistedState as { items?: PrintItem[] };
        return {
          ...state,
          items: Array.isArray(state.items)
            ? state.items.map((item) => sanitizePrintItem(item))
            : [],
        };
      },
    },
  ),
);

