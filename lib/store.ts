import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { InventoryItem } from '@/types/inventory';
import { getLocalDateString } from '@/lib/utils';

export interface CartItem extends InventoryItem {
  lineId?: string;
  qty: number;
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

interface PembelianStore {
  items: CartItem[];
  supplierId: string | null;
  tanggal: string;
  nomorNota: string;
  totalSupplier: number;
  editId: string | null;

  loadPembelian: (pembelian: any) => void;
  addItem: (item: InventoryItem, initialQty?: number) => void;
  updateQty: (id: string, qty: number) => void;
  updateHargaBeli: (id: string, harga: number) => void;
  updateHargaJual: (id: string, harga: number) => void;
  removeItem: (id: string) => void;
  setSupplier: (id: string | null) => void;
  setTanggal: (tanggal: string) => void;
  setNomorNota: (nota: string) => void;
  setTotalSupplier: (total: number) => void;
  reset: () => void;

  getTotalSistem: () => number;
  getSelisih: () => number;
}

export const usePembelianStore = create<PembelianStore>()(
  persist(
    (set, get) => ({
      items: [],
      supplierId: null,
      tanggal: getLocalDateString(),
      nomorNota: '',
      totalSupplier: 0,
      editId: null,

      loadPembelian: (pembelian) =>
        set({
          items: (pembelian.items || []).map((item: any) => {
            const id = item.inventory_id || item.id;
            return {
              lineId: createCartLineId(id),
              id,
              barcode: item.barcode || item.kode_barcode || item.inventory?.kode_barcode || '',
              kode_barcode: item.kode_barcode || item.barcode || item.inventory?.kode_barcode || '',
              nama_barang: item.nama_barang,
              qty: item.qty,
              harga_beli: item.harga_beli,
              harga_beli_terakhir:
                item.harga_beli_terakhir ?? item.inventory?.harga_beli_terakhir ?? item.harga_beli ?? 0,
              harga_jual: item.harga_jual,
              diskon: item.diskon || 0,
              harga_final: item.harga_final ?? item.harga_beli ?? 0,
              subtotal: (item.harga_final ?? item.harga_beli ?? 0) * item.qty,
            };
          }),
          supplierId: pembelian.supplier_id,
          tanggal: pembelian.tanggal,
          nomorNota: pembelian.nomor_nota || '',
          totalSupplier: pembelian.total_supplier || 0,
          editId: pembelian.id,
        }),

      addItem: (item, initialQty = 1) =>
        set((state) => {
          const existingIndex = state.items.findIndex(
            (i) =>
              i.id === item.id &&
              i.harga_beli === item.harga_beli &&
              (i.diskon || 0) === (item.diskon || 0),
          );

          if (existingIndex >= 0) {
            return {
              items: state.items.map((item, i) =>
                i === existingIndex
                  ? {
                      ...item,
                      qty: item.qty + initialQty,
                      subtotal: (item.qty + initialQty) * item.harga_final,
                    }
                  : item,
              ),
            };
          }

          const harga_final =
            (item as any).harga_final ?? Math.max(0, (item.harga_beli || 0) - (item.diskon || 0));
          const newItem: CartItem = {
            ...item,
            lineId: createCartLineId(item.id),
            harga_beli_terakhir: item.harga_beli_terakhir ?? item.harga_beli ?? 0,
            qty: initialQty,
            harga_final,
            subtotal: harga_final * initialQty,
          };

          return { items: [...state.items, newItem] };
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
              const harga_final = Math.max(0, harga - (item.diskon || 0));
              return { ...item, harga_beli: harga, harga_final, subtotal: item.qty * harga_final };
            }),
          };
        }),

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
      setTanggal: (tanggal) => set({ tanggal }),
      setNomorNota: (nota) => set({ nomorNota: nota }),
      setTotalSupplier: (total) => set({ totalSupplier: total }),

      reset: () =>
        set({
          items: [],
          supplierId: null,
          tanggal: getLocalDateString(),
          nomorNota: '',
          totalSupplier: 0,
          editId: null,
        }),

      getTotalSistem: () => {
        return get().items.reduce((sum, item) => sum + item.subtotal, 0);
      },

      getSelisih: () => {
        return get().totalSupplier - get().getTotalSistem();
      },
    }),
    {
      name: 'pembelian-draft-storage',
    },
  ),
);

export interface PrintItem extends InventoryItem {
  qty: number;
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
          const existingIndex = state.items.findIndex((i) => i.id === item.id);

          if (existingIndex >= 0) {
            return {
              items: state.items.map((item, i) =>
                i === existingIndex ? { ...item, qty: item.qty + initialQty } : item,
              ),
            };
          }

          const newItem: PrintItem = {
            ...item,
            qty: initialQty,
          };

          return { items: [...state.items, newItem] };
        }),

      updateQty: (id, qty) =>
        set((state) => {
          if (qty <= 0) {
            return { items: state.items.filter((item) => item.id !== id) };
          }
          return {
            items: state.items.map((item) => (item.id === id ? { ...item, qty } : item)),
          };
        }),

      removeItem: (id) =>
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
        })),

      reset: () =>
        set({
          items: [],
        }),
    }),
    {
      name: 'bulk-print-draft-storage',
    },
  ),
);

