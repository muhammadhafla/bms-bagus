import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getLocalDateString } from '@/lib/utils';

export interface TransferCartItem {
  inventory_id: string;
  nama_barang: string;
  kode_barcode: string;
  unit: string;
  stok_tersedia: number;
  qty_kirim: number;
  catatan: string;
  rak_lokasi?: string | null;
}

export type TransferBulkQtyMode = 'fixed' | 'percent';

export interface BulkQtyUpdateResult {
  updatedCount: number;
  clampedIds: string[];
  clampedNames: string[];
  skippedZeroStockIds: string[];
  skippedZeroStockNames: string[];
}

export interface BulkMaxQtyResult {
  updatedCount: number;
  skippedZeroStockIds: string[];
  skippedZeroStockNames: string[];
}

interface TransferStore {
  items: TransferCartItem[];
  gudangAsalId: string;
  gudangTujuanId: string;
  kurir: string;
  catatan: string;
  tanggalKirim: string;
  highlightedItemId: string | null;
  sourcePembelianId: string | null;
  sourcePembelianLabel: string | null;

  setGudangAsalId: (id: string) => void;
  setGudangTujuanId: (id: string) => void;
  setKurir: (kurir: string) => void;
  setCatatan: (catatan: string) => void;
  setTanggalKirim: (date: string) => void;
  setHighlightedItemId: (id: string | null) => void;
  prefillFromPembelian: (payload: {
    pembelianId: string;
    pembelianLabel: string;
    gudangAsalId: string;
    gudangTujuanId?: string;
    catatan: string;
    items: TransferCartItem[];
  }) => void;
  clearSourcePembelian: () => void;

  addItem: (item: Omit<TransferCartItem, 'qty_kirim' | 'catatan'> & { qty_kirim?: number; catatan?: string }) => { added: boolean; isIncremented: boolean; message?: string };
  updateQty: (inventory_id: string, qty: number) => void;
  updateCatatan: (inventory_id: string, catatan: string) => void;
  removeItem: (inventory_id: string) => void;
  bulkUpdateQty: (
    inventoryIds: string[],
    value: number,
    mode: TransferBulkQtyMode,
  ) => BulkQtyUpdateResult;
  bulkSetMaxQty: (inventoryIds: string[]) => BulkMaxQtyResult;
  bulkUpdateCatatan: (inventoryIds: string[], catatan: string) => number;
  bulkRemoveItems: (inventoryIds: string[]) => number;
  reset: () => void;
  clearItemsOnly: () => void;

  getTotalItems: () => number;
  getTotalQty: () => number;
}

export const useTransferStore = create<TransferStore>()(
  persist(
    (set, get) => ({
      items: [],
      gudangAsalId: '',
      gudangTujuanId: '',
      kurir: '',
      catatan: '',
      tanggalKirim: getLocalDateString(),
      highlightedItemId: null,
      sourcePembelianId: null,
      sourcePembelianLabel: null,

      setGudangAsalId: (id: string) => set({ gudangAsalId: id }),
      setGudangTujuanId: (id: string) => set({ gudangTujuanId: id }),
      setKurir: (kurir: string) => set({ kurir }),
      setCatatan: (catatan: string) => set({ catatan }),
      setTanggalKirim: (tanggalKirim: string) => set({ tanggalKirim }),
      setHighlightedItemId: (id: string | null) => set({ highlightedItemId: id }),
      prefillFromPembelian: (payload) =>
        set({
          items: payload.items,
          gudangAsalId: payload.gudangAsalId,
          gudangTujuanId:
            payload.gudangTujuanId && payload.gudangTujuanId !== payload.gudangAsalId
              ? payload.gudangTujuanId
              : '',
          kurir: '',
          catatan: payload.catatan,
          tanggalKirim: getLocalDateString(),
          highlightedItemId: null,
          sourcePembelianId: payload.pembelianId,
          sourcePembelianLabel: payload.pembelianLabel,
        }),
      clearSourcePembelian: () =>
        set({
          sourcePembelianId: null,
          sourcePembelianLabel: null,
        }),

      addItem: (newItem) => {
        const state = get();
        const existingIndex = state.items.findIndex(
          (i) => i.inventory_id === newItem.inventory_id,
        );

        if (existingIndex >= 0) {
          const existingItem = state.items[existingIndex];
          const newQty = existingItem.qty_kirim + (newItem.qty_kirim || 1);

          if (newQty > existingItem.stok_tersedia) {
            set({ highlightedItemId: existingItem.inventory_id });
            return {
              added: false,
              isIncremented: false,
              message: `Stok tidak mencukupi (Maks: ${existingItem.stok_tersedia} ${existingItem.unit || 'pcs'})`,
            };
          }

          const updatedItems = [...state.items];
          updatedItems[existingIndex] = {
            ...existingItem,
            qty_kirim: newQty,
          };

          set({
            items: updatedItems,
            highlightedItemId: existingItem.inventory_id,
          });

          return { added: true, isIncremented: true };
        }

        if (newItem.stok_tersedia <= 0) {
          return {
            added: false,
            isIncremented: false,
            message: `Stok barang di gudang pengirim kosong`,
          };
        }

        const initialQty = Math.min(newItem.qty_kirim || 1, newItem.stok_tersedia);
        const itemToAdd: TransferCartItem = {
          inventory_id: newItem.inventory_id,
          nama_barang: newItem.nama_barang,
          kode_barcode: newItem.kode_barcode,
          unit: newItem.unit || 'pcs',
          stok_tersedia: newItem.stok_tersedia,
          qty_kirim: initialQty,
          catatan: newItem.catatan || '',
          rak_lokasi: newItem.rak_lokasi || null,
        };

        set({
          items: [...state.items, itemToAdd],
          highlightedItemId: newItem.inventory_id,
        });

        return { added: true, isIncremented: false };
      },

      updateQty: (inventory_id: string, qty: number) => {
        set((state) => {
          if (qty <= 0) {
            return { items: state.items.filter((item) => item.inventory_id !== inventory_id) };
          }
          return {
            items: state.items.map((item) => {
              if (item.inventory_id !== inventory_id) return item;
              const validatedQty = Math.min(qty, item.stok_tersedia);
              return { ...item, qty_kirim: validatedQty };
            }),
          };
        });
      },

      updateCatatan: (inventory_id: string, catatan: string) => {
        set((state) => ({
          items: state.items.map((item) =>
            item.inventory_id === inventory_id ? { ...item, catatan } : item,
          ),
        }));
      },

      removeItem: (inventory_id: string) => {
        set((state) => ({
          items: state.items.filter((item) => item.inventory_id !== inventory_id),
        }));
      },

      bulkUpdateQty: (inventoryIds: string[], value: number, mode: TransferBulkQtyMode) => {
        const emptyResult: BulkQtyUpdateResult = {
          updatedCount: 0,
          clampedIds: [],
          clampedNames: [],
          skippedZeroStockIds: [],
          skippedZeroStockNames: [],
        };
        if (inventoryIds.length === 0 || !Number.isFinite(value) || value <= 0) {
          return emptyResult;
        }

        const targetSet = new Set(inventoryIds);
        const clampedIds: string[] = [];
        const clampedNames: string[] = [];
        const skippedZeroStockIds: string[] = [];
        const skippedZeroStockNames: string[] = [];
        let updatedCount = 0;

        set((state) => ({
          items: state.items.map((item) => {
            if (!targetSet.has(item.inventory_id)) return item;

            if (item.stok_tersedia <= 0) {
              skippedZeroStockIds.push(item.inventory_id);
              skippedZeroStockNames.push(item.nama_barang);
              return item;
            }

            const rawTarget =
              mode === 'fixed'
                ? Math.max(1, Math.round(value))
                : Math.max(1, Math.round((item.qty_kirim * value) / 100));
            const nextQty = Math.min(rawTarget, item.stok_tersedia);

            if (rawTarget > item.stok_tersedia) {
              clampedIds.push(item.inventory_id);
              clampedNames.push(item.nama_barang);
            }

            updatedCount += 1;
            return { ...item, qty_kirim: nextQty };
          }),
        }));

        return {
          updatedCount,
          clampedIds,
          clampedNames,
          skippedZeroStockIds,
          skippedZeroStockNames,
        };
      },

      bulkSetMaxQty: (inventoryIds: string[]) => {
        if (inventoryIds.length === 0) {
          return {
            updatedCount: 0,
            skippedZeroStockIds: [],
            skippedZeroStockNames: [],
          };
        }

        const targetSet = new Set(inventoryIds);
        const skippedZeroStockIds: string[] = [];
        const skippedZeroStockNames: string[] = [];
        let updatedCount = 0;

        set((state) => ({
          items: state.items.map((item) => {
            if (!targetSet.has(item.inventory_id)) return item;

            if (item.stok_tersedia <= 0) {
              skippedZeroStockIds.push(item.inventory_id);
              skippedZeroStockNames.push(item.nama_barang);
              return item;
            }

            updatedCount += 1;
            return { ...item, qty_kirim: item.stok_tersedia };
          }),
        }));

        return {
          updatedCount,
          skippedZeroStockIds,
          skippedZeroStockNames,
        };
      },

      bulkUpdateCatatan: (inventoryIds: string[], catatan: string) => {
        if (inventoryIds.length === 0) return 0;

        const targetSet = new Set(inventoryIds);
        const cleaned = catatan.trim();
        let updatedCount = 0;

        set((state) => ({
          items: state.items.map((item) => {
            if (!targetSet.has(item.inventory_id)) return item;
            updatedCount += 1;
            return { ...item, catatan: cleaned };
          }),
        }));

        return updatedCount;
      },

      bulkRemoveItems: (inventoryIds: string[]) => {
        if (inventoryIds.length === 0) return 0;

        const targetSet = new Set(inventoryIds);
        let removedCount = 0;

        set((state) => {
          const nextItems = state.items.filter((item) => {
            if (targetSet.has(item.inventory_id)) {
              removedCount += 1;
              return false;
            }
            return true;
          });
          const nextHighlight =
            state.highlightedItemId && targetSet.has(state.highlightedItemId)
              ? null
              : state.highlightedItemId;
          return {
            items: nextItems,
            highlightedItemId: nextHighlight,
          };
        });

        return removedCount;
      },

      reset: () => {
        set({
          items: [],
          kurir: '',
          catatan: '',
          tanggalKirim: getLocalDateString(),
          highlightedItemId: null,
          sourcePembelianId: null,
          sourcePembelianLabel: null,
        });
      },

      clearItemsOnly: () => {
        set({
          items: [],
          highlightedItemId: null,
        });
      },

      getTotalItems: () => get().items.length,
      getTotalQty: () => get().items.reduce((acc, it) => acc + (it.qty_kirim || 0), 0),
    }),
    {
      name: 'transfer-stok-draft-storage',
    },
  ),
);
