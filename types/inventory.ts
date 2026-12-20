export interface InventoryItem {
  id: string;
  nama_barang: string;
  slug?: string | null;
  kode_barcode?: string;
  harga_beli_terakhir?: number | null;
  harga_jual: number;
  stok: number | null;
  id_kategori?:
    | {
        id: string;
        nama: string;
        created_at?: string | null;
      }
    | string
    | null;
  kategori?: {
    id: string;
    nama: string;
  } | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  minimum_stock?: number | null;
  unit?: string | null;
  diskon: number | null;
  harga_beli?: number | null;
  barcode?: string;
  updated_by?: string | null;
  is_discontinued?: boolean | null;
  discontinued_at?: string | null;
  discontinued_by?: string | null;
  has_complimentary_items?: boolean | null;
  complimentary_items?: ComplimentaryRuleItem[];
}

export interface ComplimentaryChildSummary {
  id: string;
  nama_barang: string;
  kode_barcode: string;
  harga_jual: number;
  stok: number | null;
  is_discontinued?: boolean | null;
}

export interface ComplimentaryRuleItem {
  id: string;
  parent_inventory_id: string;
  child_inventory_id: string;
  qty: number;
  is_active: boolean;
  child?: ComplimentaryChildSummary | null;
}

export interface ComplimentaryParentRef {
  id: string;
  parent_inventory_id: string;
  qty: number;
  is_active: boolean;
  parent?: {
    id: string;
    nama_barang: string;
    kode_barcode: string;
  } | null;
}

export interface BulkComplimentaryResult {
  success: boolean;
  mode: 'upsert' | 'replace' | 'clear';
  updated_parents: number;
  rules_affected: number;
  skipped_self_refs: number;
  skipped_as_child: number;
}

export interface InventoryFilters {
  search: string;
  kategori: string;
  lowStock: boolean;
}

export interface InventoryDeletionCheck {
  id: string;
  nama_barang: string;
  kode_barcode?: string;
  stok: number;
  can_delete: boolean;
  total_transactions: number;
  breakdown: {
    penjualan: number;
    pembelian: number;
    retur: number;
    opname: number;
    adjustment: number;
    transfer: number;
    pengeluaran_gudang: number;
    complimentary_child?: number;
  };
}

export interface MergeInventoryResult {
  success: boolean;
  merged_count: number;
  target_id: string;
  target_nama: string;
  source_names: string;
  transferred_stock: number;
}

export interface BulkDiscontinueResult {
  success: boolean;
  updated_count: number;
  skipped_count: number;
  is_discontinued: boolean;
}
