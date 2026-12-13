import { supabase } from './client';
import { safeQuery, generateIdempotencyKey } from './utils';
import { sanitizeSearchQuery } from '@/lib/utils';
import type { Penjualan } from './penjualan';

export interface ReturnItem {
  inventory_id: string;
  barcode: string;
  nama_barang: string;
  qty_original: number;
  qty_returned: number;
  qty_remaining: number;
  harga_beli: number;
  harga_jual: number;
  diskon: number;
  subtotal_original: number;
  return_qty: number;
  return_subtotal: number;
}

export interface AvailableReturnItem {
  pembelian_item_id: string;
  pembelian_id: string;
  inventory_id: string;
  nama_barang: string;
  barcode?: string;
  harga_beli: number;
  diskon?: number;
  qty_original: number;
  qty_returned: number;
  qty_remaining: number;
  tanggal_pembelian: string;
  nomor_nota?: string;
  return_qty?: number;
  selected?: boolean;
  qty?: number;
  stok_fisik?: number;
}

export interface BatchAllocationItem {
  pembelian_item_id: string;
  pembelian_id: string;
  nomor_nota?: string;
  tanggal_pembelian: string;
  harga_beli: number;
  diskon: number;
  qty_original: number;
  qty_returned: number;
  qty_remaining: number;
  allocated_qty: number;
}

export interface SupplierReturnOption {
  supplier_id: string;
  supplier_nama: string;
  total_qty_remaining: number;
  tanggal_terakhir?: string;
  nomor_nota?: string;
  harga_beli?: number;
  diskon?: number;
}

export type AlasanRetur = 'rusak' | 'expired' | 'salah_kirim' | 'konsinyasi' | 'lainnya';
export type MetodeKompensasi = 'potong_nota' | 'refund_kas' | 'tukar_barang';
export type StatusKompensasi =
  | 'BELUM_DIPAKAI'
  | 'SEBAGIAN'
  | 'MENUNGGU_REFUND'
  | 'MENUNGGU_PENGGANTI'
  | 'SELESAI'
  | 'DITOLAK';

export type ReturnRejectionDisposition = 'restock' | 'writeoff';
export type WriteoffTipe = 'RUSAK' | 'KADALUARSA';

export interface RejectReturnItemInput {
  return_item_id: string;
  reject_qty: number;
}

export interface AvailableReturnCredit {
  return_id: string;
  tanggal: string;
  created_at: string;
  gudang_id: string | null;
  gudang_nama: string | null;
  nominal_kompensasi: number;
  nominal_terpakai: number;
  sisa_nominal: number;
  allocated_in_current: number;
  note: string | null;
}

export interface ReturnAllocationInput {
  pembelian_return_id: string;
  nominal: number;
}

export const ALASAN_RETUR_OPTIONS: { value: AlasanRetur; label: string }[] = [
  { value: 'rusak', label: 'Rusak / Cacat' },
  { value: 'expired', label: 'Expired' },
  { value: 'salah_kirim', label: 'Salah Kirim' },
  { value: 'konsinyasi', label: 'Tidak Laku' },
  { value: 'lainnya', label: 'Lainnya' },
];

export const ALASAN_RETUR_LABEL_MAP: Record<AlasanRetur, string> = {
  rusak: 'Rusak / Cacat',
  expired: 'Expired',
  salah_kirim: 'Salah Kirim',
  konsinyasi: 'Tidak Laku',
  lainnya: 'Lainnya',
};

export const METODE_KOMPENSASI_OPTIONS: {
  value: MetodeKompensasi;
  label: string;
  description: string;
}[] = [
  {
    value: 'potong_nota',
    label: 'Potong Nota Berikutnya',
    description: 'Jadi saldo kredit supplier untuk memotong tagihan pembelian berikutnya',
  },
  {
    value: 'refund_kas',
    label: 'Refund Tunai / Transfer',
    description: 'Supplier mengembalikan uang (masuk Buku Besar saat diterima)',
  },
  {
    value: 'tukar_barang',
    label: 'Tukar Barang',
    description: 'Supplier mengganti barang fisik (stok masuk saat barang datang)',
  },
];

export const METODE_KOMPENSASI_LABEL_MAP: Record<MetodeKompensasi, string> = {
  potong_nota: 'Potong Nota Berikutnya',
  refund_kas: 'Refund Tunai / Transfer',
  tukar_barang: 'Tukar Barang',
};

export const STATUS_KOMPENSASI_META: Record<
  StatusKompensasi,
  { label: string; tone: 'info' | 'warning' | 'success' | 'danger' | 'default' }
> = {
  BELUM_DIPAKAI: { label: 'Saldo Tersedia', tone: 'info' },
  SEBAGIAN: { label: 'Terpakai Sebagian', tone: 'info' },
  MENUNGGU_REFUND: { label: 'Menunggu Refund', tone: 'warning' },
  MENUNGGU_PENGGANTI: { label: 'Menunggu Pengganti', tone: 'warning' },
  SELESAI: { label: 'Selesai', tone: 'success' },
  DITOLAK: { label: 'Ditolak Supplier', tone: 'danger' },
};

export function getRejectedReturnItemQty(item: {
  qty_ditolak_restock?: number | null;
  qty_ditolak_writeoff?: number | null;
}): number {
  return Math.max(0, Number(item.qty_ditolak_restock || 0) + Number(item.qty_ditolak_writeoff || 0));
}

export function getActiveReturnItemQty(item: {
  qty?: number | null;
  qty_ditolak_restock?: number | null;
  qty_ditolak_writeoff?: number | null;
  voided_at?: string | null;
}): number {
  if (item.voided_at) return 0;
  return Math.max(0, Number(item.qty || 0) - getRejectedReturnItemQty(item));
}

export function normalizeMetodeKompensasi(raw?: string | null): MetodeKompensasi {
  if (raw === 'refund_kas') return 'refund_kas';
  if (raw === 'tukar_barang') return 'tukar_barang';
  return 'potong_nota';
}

export function getReturnItemSubtotal(batches: BatchAllocationItem[]): number {
  return batches.reduce(
    (sub, b) => sub + b.allocated_qty * (b.harga_beli - (b.diskon || 0)),
    0,
  );
}

export function hasMixedAllocatedBatchPrices(batches: BatchAllocationItem[]): boolean {
  const prices = new Set(
    batches
      .filter((b) => b.allocated_qty > 0)
      .map((b) => b.harga_beli - (b.diskon || 0)),
  );
  return prices.size > 1;
}

export function computeReturnCreditAllocations(
  credits: AvailableReturnCredit[],
  selectedIds: string[],
  maxNotaTotal: number,
): {
  allocations: Array<ReturnAllocationInput & { sisaSetelahPakai: number; sisaSebelum: number }>;
  totalPotongan: number;
  totalDipilihBruto: number;
  totalBayarBersih: number;
} {
  const selectedSet = new Set(selectedIds);
  let remainingNota = Math.max(0, maxNotaTotal);
  let totalPotongan = 0;
  let totalDipilihBruto = 0;
  const allocations: Array<
    ReturnAllocationInput & { sisaSetelahPakai: number; sisaSebelum: number }
  > = [];

  for (const credit of credits) {
    if (!selectedSet.has(credit.return_id)) continue;
    const sisa = Math.max(0, Number(credit.sisa_nominal || 0));
    if (sisa <= 0) continue;
    totalDipilihBruto += sisa;
    const applied = Math.min(sisa, remainingNota);
    if (applied > 0) {
      allocations.push({
        pembelian_return_id: credit.return_id,
        nominal: applied,
        sisaSebelum: sisa,
        sisaSetelahPakai: Math.max(0, sisa - applied),
      });
      totalPotongan += applied;
      remainingNota = Math.max(0, remainingNota - applied);
    }
  }

  return {
    allocations,
    totalPotongan,
    totalDipilihBruto,
    totalBayarBersih: Math.max(0, maxNotaTotal - totalPotongan),
  };
}

export interface AggregatedReturnItem {
  inventory_id: string;
  nama_barang: string;
  barcode?: string;
  harga_beli_satuan: number;
  stok_fisik: number;
  total_qty_remaining: number;
  max_retur_allowed: number;
  return_qty: number;
  alasan: AlasanRetur;
  batches: BatchAllocationItem[];
}

/**
 * Mengalokasikan target return qty ke batch-batch pembelian secara FIFO (nota terlama duluan).
 */
export function calculateAutoFifoBatches(
  batches: BatchAllocationItem[],
  targetQty: number
): BatchAllocationItem[] {
  let remainingNeeded = Math.max(0, targetQty);

  // Batches diasumsikan sudah diurutkan dari tanggal pembelian terlama ke terbaru (atau sebaliknya)
  return batches.map((batch) => {
    if (remainingNeeded <= 0) {
      return { ...batch, allocated_qty: 0 };
    }
    const alloc = Math.min(remainingNeeded, batch.qty_remaining);
    remainingNeeded -= alloc;
    return { ...batch, allocated_qty: alloc };
  });
}

export interface BatchReturnInput {
  supplier_id: string;
  supplier_nama: string;
  tanggal: string;
  note?: string;
  idempotency_key?: string;
  gudang_id?: string | null;
  metode_kompensasi?: MetodeKompensasi;
  refund_received?: boolean;
  items: {
    pembelian_item_id: string;
    inventory_id: string;
    qty: number;
  }[];
}

export interface ReturnedTransaction {
  id: string;
  idempotency_key: string;
  tanggal: string;
  type: 'pembelian' | 'penjualan';
  supplier_id: string | null;
  items: ReturnItem[];
  total: number;
  total_returned: number;
  created_at: string;
}

export const returnApi = {
  async searchPembelian(query: string) {
    const safeQueryString = query.replace(/%/g, '').toLowerCase();
    return safeQuery<ReturnedTransaction[]>(async () => {
      const result = await supabase
        .from('pembelian')
        .select('*')
        .or(`id.ilike.%${safeQueryString}%,supplier_id.ilike.%${safeQueryString}%`)
        .order('created_at', { ascending: false })
        .limit(20);
      return {
        data: result.data as unknown as ReturnedTransaction[] | null,
        error: result.error as Error | null,
      };
    });
  },

  async searchPenjualan(query: string) {
    const safeQueryString = query.replace(/%/g, '').toLowerCase();
    return safeQuery<Penjualan[]>(async () => {
      const result = await supabase
        .from('penjualan')
        .select('*')
        .or(`id.ilike.%${safeQueryString}%`)
        .order('created_at', { ascending: false })
        .limit(20);
      return {
        data: result.data as unknown as Penjualan[] | null,
        error: result.error as Error | null,
      };
    });
  },

  async getPembelianItems(transactionId: string) {
    return safeQuery(async () => {
      const result = await supabase
        .from('pembelian_items')
        .select('*, inventory:inventory(*)')
        .eq('pembelian_id', transactionId);
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async getPenjualanItems(transactionId: string) {
    return safeQuery(async () => {
      const result = await supabase
        .from('penjualan_items')
        .select('*, inventory:inventory(*)')
        .eq('penjualan_id', transactionId);
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async submitPembelianReturn(data: {
    original_transaction_id: string;
    tanggal: string;
    note?: string;
    items: { pembelian_item_id: string; qty: number }[];
    idempotency_key?: string;
  }) {
    const idempotencyKey = data.idempotency_key || generateIdempotencyKey();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { data: null, error: { message: 'User not authenticated' } };

    return safeQuery(
      async () => {
        const result = await supabase.rpc('pembelian_return_create', {
          p_pembelian_id: data.original_transaction_id,
          p_tanggal: data.tanggal,
          p_created_by: user.id,
          p_note: data.note ?? '',
          p_idempotency_key: idempotencyKey,
          p_items: data.items,
        });
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async submitPenjualanReturn(data: {
    original_transaction_id: string;
    tanggal: string;
    note?: string;
    items: { penjualan_item_id: string; qty: number }[];
    idempotency_key?: string;
  }) {
    const idempotencyKey = data.idempotency_key || generateIdempotencyKey();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { data: null, error: { message: 'User not authenticated' } };

    return safeQuery(
      async () => {
        const result = await supabase.rpc('penjualan_return_create', {
          p_penjualan_id: data.original_transaction_id,
          p_tanggal: data.tanggal,
          p_created_by: user.id,
          p_note: data.note ?? '',
          p_idempotency_key: idempotencyKey,
          p_items: data.items,
        });
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async getAvailableItemsBySupplier(supplierId: string) {
    return safeQuery<AvailableReturnItem[]>(async () => {
      const result = await supabase.rpc('get_available_return_items', {
        p_supplier_id: supplierId,
      });
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async getAvailableItemsWithStock(supplierId: string, gudangId?: string) {
    return safeQuery<AvailableReturnItem[]>(async () => {
      const itemsResult = await supabase.rpc('get_available_return_items', {
        p_supplier_id: supplierId,
      });
      if (itemsResult.error || !itemsResult.data) {
        return { data: null, error: itemsResult.error as Error | null };
      }

      const items = itemsResult.data as AvailableReturnItem[];
      const uniqueInvIds = Array.from(new Set(items.map((i) => i.inventory_id)));

      if (uniqueInvIds.length === 0) {
        return { data: [], error: null };
      }

      let stockMap: Record<string, number> = {};

      if (gudangId) {
        const { data: stocksData, error: stockErr } = await supabase
          .from('inventory_stocks')
          .select('inventory_id, stok')
          .eq('gudang_id', gudangId)
          .in('inventory_id', uniqueInvIds);

        if (!stockErr && stocksData) {
          stocksData.forEach((s: any) => {
            stockMap[s.inventory_id] = s.stok || 0;
          });
        }
      } else {
        const { data: invData, error: invErr } = await supabase
          .from('inventory')
          .select('id, stok')
          .in('id', uniqueInvIds);

        if (!invErr && invData) {
          invData.forEach((i: any) => {
            stockMap[i.id] = i.stok || 0;
          });
        }
      }

      const itemsWithStock: AvailableReturnItem[] = items.map((item) => ({
        ...item,
        stok_fisik: stockMap[item.inventory_id] ?? 0,
      }));

      return { data: itemsWithStock, error: null };
    });
  },

  async findSuppliersByBarcode(barcode: string, inventoryId?: string) {
    return safeQuery<SupplierReturnOption[]>(
      async () => {
        const result = await supabase.rpc('find_suppliers_for_return_by_barcode', {
          p_barcode: barcode,
        });
        if (result.error || !result.data) {
          return { data: null, error: result.error as Error | null };
        }

        const sups = result.data as SupplierReturnOption[];
        if (sups.length === 0) return { data: [], error: null };

        // Cari riwayat pembelian item ini untuk masing-masing supplier
        let resolvedInvId = inventoryId;
        if (!resolvedInvId) {
          const { data: inv } = await supabase
            .from('inventory')
            .select('id')
            .eq('kode_barcode', barcode)
            .maybeSingle();
          if (inv?.id) {
            resolvedInvId = inv.id;
          }
        }

        if (!resolvedInvId) {
          return { data: sups, error: null };
        }

        const { data: recentPurchases } = await supabase
          .from('pembelian_items')
          .select(`
            harga_beli,
            diskon,
            pembelian:pembelian!inner (
              supplier_id,
              tanggal,
              nomor_nota
            )
          `)
          .eq('inventory_id', resolvedInvId);

        const enriched: SupplierReturnOption[] = sups.map((sup) => {
          const matchingPurchases = ((recentPurchases || []) as any[])
            .map((p) => {
              const pemb = Array.isArray(p.pembelian) ? p.pembelian[0] : p.pembelian;
              return {
                harga_beli: p.harga_beli,
                diskon: p.diskon,
                supplier_id: pemb?.supplier_id,
                tanggal: pemb?.tanggal,
                nomor_nota: pemb?.nomor_nota,
              };
            })
            .filter((p) => p.supplier_id === sup.supplier_id)
            .sort((a, b) => {
              const dateA = new Date(a.tanggal || 0).getTime();
              const dateB = new Date(b.tanggal || 0).getTime();
              return dateB - dateA;
            });

          const latest = matchingPurchases[0];

          return {
            ...sup,
            tanggal_terakhir: latest?.tanggal || undefined,
            nomor_nota: latest?.nomor_nota || undefined,
            harga_beli: latest?.harga_beli ?? undefined,
            diskon: latest?.diskon ?? 0,
          };
        });

        // Urutkan supplier: yang paling baru transaksinya berada di urutan pertama
        enriched.sort((a, b) => {
          const timeA = a.tanggal_terakhir ? new Date(a.tanggal_terakhir).getTime() : 0;
          const timeB = b.tanggal_terakhir ? new Date(b.tanggal_terakhir).getTime() : 0;
          return timeB - timeA;
        });

        return { data: enriched, error: null };
      }
    );
  },

  async submitBatchReturn(data: BatchReturnInput) {
    const idempotencyKey = data.idempotency_key || generateIdempotencyKey();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { data: null, error: { message: 'User not authenticated' } };

    return safeQuery(
      async () => {
        const result = await supabase.rpc('proses_return_batch_v2', {
          p_supplier_id: data.supplier_id,
          p_supplier_nama: data.supplier_nama,
          p_tanggal: data.tanggal,
          p_note: data.note ?? undefined,
          p_items: data.items,
          p_idempotency_key: idempotencyKey,
          p_created_by: user.id,
          p_gudang_id: data.gudang_id || undefined,
          p_metode_kompensasi: data.metode_kompensasi || 'potong_nota',
          p_refund_received: Boolean(data.refund_received),
        });

        if (result.error) {
          return { data: null, error: result.error as Error | null };
        }

        const rawData = result.data as unknown;
        let finalId: string | null = null;
        if (Array.isArray(rawData) && rawData.length > 0) {
          const first = rawData[0] as { return_id?: string; id?: string } | string;
          finalId =
            typeof first === 'string' ? first : (first?.return_id ?? first?.id ?? null);
        } else if (rawData && typeof rawData === 'object') {
          const obj = rawData as { return_id?: string; id?: string };
          finalId = obj.return_id ?? obj.id ?? null;
        } else if (typeof rawData === 'string') {
          finalId = rawData;
        }

        return { data: finalId, error: null };
      },
      { isMutation: true },
    );
  },

  async getAvailableReturnCredits(
    supplierId: string,
    gudangId?: string | null,
    excludePembelianId?: string | null,
  ) {
    return safeQuery<AvailableReturnCredit[]>(async () => {
      const result = await supabase.rpc('get_available_return_credits', {
        p_supplier_id: supplierId,
        p_gudang_id: gudangId || undefined,
        p_exclude_pembelian_id: excludePembelianId || undefined,
      });
      if (result.error) {
        return { data: null, error: result.error as Error | null };
      }
      const rows = (result.data || []).map((row: any) => ({
        return_id: String(row.return_id),
        tanggal: String(row.tanggal),
        created_at: String(row.created_at),
        gudang_id: row.gudang_id ?? null,
        gudang_nama: row.gudang_nama ?? null,
        nominal_kompensasi: Number(row.nominal_kompensasi || 0),
        nominal_terpakai: Number(row.nominal_terpakai || 0),
        sisa_nominal: Number(row.sisa_nominal || 0),
        allocated_in_current: Number(row.allocated_in_current || 0),
        note: row.note ?? null,
      }));
      return { data: rows, error: null };
    });
  },

  async settleReturn(
    returnId: string,
    action: 'change_metode' | 'confirm_refund' | 'confirm_replacement',
    options?: { newMetode?: MetodeKompensasi; tanggal?: string },
  ) {
    return safeQuery<any>(
      async () => {
        const result = await supabase.rpc('settle_pembelian_return', {
          p_return_id: returnId,
          p_action: action,
          p_new_metode: options?.newMetode || undefined,
          p_tanggal: options?.tanggal || undefined,
        });
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async rejectReturnItems(
    returnId: string,
    payload: {
      items: RejectReturnItemInput[];
      disposition: ReturnRejectionDisposition;
      reason: string;
      writeoffTipe?: WriteoffTipe;
      tanggal?: string;
    },
  ) {
    return safeQuery<any>(
      async () => {
        const result = await supabase.rpc('reject_pembelian_return_items', {
          p_return_id: returnId,
          p_items: payload.items as unknown as any,
          p_disposition: payload.disposition,
          p_reason: payload.reason,
          p_writeoff_tipe: payload.writeoffTipe || 'RUSAK',
          p_tanggal: payload.tanggal || undefined,
        });
        return { data: result.data, error: result.error as Error | null };
      },
      { isMutation: true },
    );
  },

  async getReturnDetail(returnId: string) {
    const res = await safeQuery<any>(async () => {
      const result = await supabase
        .from('pembelian_return')
        .select(
          '*, gudang:gudang_id(id, nama), items:pembelian_return_items(*), allocations:pembelian_return_allocations(id, nominal, created_at, pembelian:pembelian_id(id, nomor_nota, tanggal))',
        )
        .eq('id', returnId)
        .single();
      return { data: result.data, error: result.error as Error | null };
    });

    if (res.error) {
      return { data: null, error: res.error };
    }

    return {
      data: {
        ...res.data,
        items: Array.isArray(res.data?.items) ? res.data.items : [],
        allocations: Array.isArray(res.data?.allocations) ? res.data.allocations : [],
      },
      error: null,
    };
  },

  async getReturnList() {
    return safeQuery(async () => {
      const result = await supabase
        .from('pembelian_return')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      return { data: result.data, error: result.error as Error | null };
    });
  },

  async getAllPenjualanReturns(options?: {
    limit?: number;
    offset?: number;
    search?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
  }) {
    try {
      const sortBy = options?.sortBy || 'created_at';
      const isAscending = options?.sortDir === 'asc';

      let query = supabase
        .from('penjualan_return')
        .select('*, items:penjualan_return_items(nama_barang, harga_final, qty)', { count: 'exact' })
        .order(sortBy, { ascending: isAscending });

      if (options?.limit) query = query.limit(options.limit);
      if (options?.offset)
        query = query.range(options.offset, options.offset + (options.limit || 10) - 1);
      if (options?.search) query = query.ilike('id', `%${options.search}%`);
      if (options?.startDate) query = query.gte('tanggal', options.startDate);
      if (options?.endDate) query = query.lte('tanggal', options.endDate);

      const result = await safeQuery<{ data: any[]; count: number | null }>(async () => {
        const res = await query;
        return {
          data: { data: res.data as any[], count: res.count },
          error: res.error as Error | null,
        };
      });

      if (result.error) return { data: null, error: result.error, total: 0 };

      const transformedData = result.data?.data?.map((item) => {
        const total =
          item.items?.reduce(
            (sum: number, returnItem: any) => sum + returnItem.harga_final * returnItem.qty,
            0,
          ) || 0;
        return { ...item, total };
      });

      return { data: transformedData || null, total: result.data?.count || 0, error: null };
    } catch (e: any) {
      return { data: null, error: { message: e.message }, total: 0 };
    }
  },

  async getAllPembelianReturns(options?: {
    limit?: number;
    offset?: number;
    search?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    gudangId?: string;
    statusFilter?: 'all' | 'active' | 'settled' | 'rejected';
  }) {
    try {
      const sortBy = options?.sortBy || 'created_at';
      const isAscending = options?.sortDir === 'asc';

      let query = supabase
        .from('pembelian_return')
        .select(
          '*, gudang:gudang_id(id, nama), items:pembelian_return_items(nama_barang, harga_beli, diskon, harga_final, qty, qty_ditolak_restock, qty_ditolak_writeoff, voided_at)',
          { count: 'exact' },
        )
        .order(sortBy, { ascending: isAscending });

      if (options?.limit) query = query.limit(options.limit);
      if (options?.offset)
        query = query.range(options.offset, options.offset + (options.limit || 10) - 1);
      if (options?.search) {
        const cleanSearch = sanitizeSearchQuery(options.search);
        if (cleanSearch) {
          query = query.or(`id.ilike.%${cleanSearch}%,supplier_nama.ilike.%${cleanSearch}%`);
        }
      }
      if (options?.startDate) query = query.gte('tanggal', options.startDate);
      if (options?.endDate) query = query.lte('tanggal', options.endDate);
      if (options?.gudangId) query = query.eq('gudang_id', options.gudangId);
      if (options?.statusFilter === 'settled') {
        query = query.eq('status_kompensasi', 'SELESAI');
      } else if (options?.statusFilter === 'rejected') {
        query = query.eq('status_kompensasi', 'DITOLAK');
      } else if (options?.statusFilter === 'active') {
        query = query.not('status_kompensasi', 'in', '(SELESAI,DITOLAK)');
      }

      const result = await safeQuery<{ data: any[]; count: number | null }>(async () => {
        const res = await query;
        return {
          data: { data: res.data as any[], count: res.count },
          error: res.error as Error | null,
        };
      });

      if (result.error) return { data: null, error: result.error, total: 0 };

      const transformedData = result.data?.data?.map((item) => {
        const activeItemsTotal =
          item.items?.reduce(
            (sum: number, returnItem: any) =>
              returnItem.voided_at ? sum : sum + Number(returnItem.harga_final || 0),
            0,
          ) || 0;
        const nominalKompensasi = Number(item.nominal_kompensasi || 0);
        const total = nominalKompensasi > 0 ? nominalKompensasi : activeItemsTotal;
        return { ...item, total };
      });

      return { data: transformedData || null, total: result.data?.count || 0, error: null };
    } catch (e: any) {
      return { data: null, error: { message: e.message }, total: 0 };
    }
  },

  async getPenjualanReturnDetail(returnId: string) {
    const res = await safeQuery<any>(async () => {
      const result = await supabase
        .from('penjualan_return')
        .select('*, items:penjualan_return_items(*)')
        .eq('id', returnId)
        .single();
      return { data: result.data, error: result.error as Error | null };
    });

    if (res.error) {
      return { data: null, error: res.error };
    }

    return {
      data: {
        ...res.data,
        items: Array.isArray(res.data?.items) ? res.data.items : [],
      },
      error: null,
    };
  },
};
