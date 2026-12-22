export type InquiryStatus = 'draft' | 'sent' | 'quoted' | 'partial' | 'converted' | 'cancelled';

export type InquiryItemStatus = 'pending' | 'quoted' | 'converted' | 'skipped' | 'unavailable';

export interface SupplierSummary {
  id: string;
  nama: string;
  kontak: string | null;
  alamat?: string | null;
}

export interface GudangSummary {
  id: string;
  nama: string;
  kode_gudang: string;
}

export interface SupplierInquiryItem {
  id: string;
  inquiry_id: string;
  inventory_id: string | null;
  kode_barcode: string | null;
  nama_barang: string;
  unit: string | null;
  qty_minta: number;
  harga_referensi: number | null;
  harga_penawaran: number | null;
  qty_tersedia: number | null;
  catatan_item: string | null;
  item_status: InquiryItemStatus;
  converted_pembelian_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupplierInquiry {
  id: string;
  nomor_inquiry: string;
  inquiry_group_id: string | null;
  supplier_id: string | null;
  gudang_id: string | null;
  tanggal: string;
  status: InquiryStatus;
  catatan: string | null;
  sent_at: string | null;
  quoted_at: string | null;
  converted_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  supplier?: SupplierSummary | null;
  gudang?: GudangSummary | null;
  items?: SupplierInquiryItem[];
  item_count?: number;
  group_size?: number;
}

export interface ItemSupplierHistory {
  inventory_id: string;
  supplier_id: string;
  supplier_nama: string;
  supplier_kontak: string | null;
  last_harga_final: number;
  last_harga_beli: number;
  last_tanggal: string;
  last_qty: number;
  purchase_count: number;
  has_global_discount: boolean;
  is_within_window: boolean;
  is_recommended: boolean;
}

export interface ActiveInquiryRef {
  inventory_id: string;
  active_count: number;
  nomor_inquiries: string[];
}

export interface InquiryDraftRow {
  rowKey: string;
  inventory_id: string | null;
  kode_barcode: string | null;
  nama_barang: string;
  unit: string;
  qty_minta: number;
  stok?: number | null;
  minimum_stock?: number | null;
  harga_referensi: number | null;
  catatan_item: string;
  supplierIds: string[]; // empty => Daftar Umum (supplier_id = null)
  history: ItemSupplierHistory[];
  activeRef?: ActiveInquiryRef | null;
}

export interface InquiryGroupedDraft {
  supplierId: string | null; // null => Daftar Umum
  items: Array<{
    inventory_id: string | null;
    kode_barcode: string | null;
    nama_barang: string;
    unit: string;
    qty_minta: number;
    harga_referensi: number | null;
    catatan_item: string | null;
  }>;
}

export interface InquiryComparisonCell {
  inquiryId: string;
  supplierId: string | null;
  supplierName: string;
  item: SupplierInquiryItem | null;
  isLowestPrice: boolean;
}

export interface InquiryComparisonRow {
  rowKey: string;
  inventory_id: string | null;
  nama_barang: string;
  kode_barcode: string | null;
  unit: string | null;
  qty_minta: number;
  harga_referensi: number | null;
  lowestPrice: number | null;
  cellsByInquiryId: Record<string, InquiryComparisonCell>;
}

export interface InquiryPrefillPayload {
  inquiryId: string;
  nomorInquiry: string;
  supplierId: string;
  gudangId: string | null;
  inquiryItemIds: string[];
  items: Array<{
    inventory_id: string;
    kode_barcode: string;
    nama_barang: string;
    unit: string;
    qty: number;
    harga_beli: number;
    harga_jual: number;
  }>;
}

export interface InquiryFilterOptions {
  status?: InquiryStatus | 'all';
  statuses?: InquiryStatus[];
  supplierIds?: string[];
  gudangId?: string | 'all';
  search?: string;
  startDate?: string;
  endDate?: string;
  overdueOnly?: boolean;
  overdueDays?: number;
  sortBy?: 'newest' | 'oldest';
  groupId?: string;
  page?: number;
  limit?: number;
}

export interface InquiryStatusCounts extends Record<InquiryStatus, number> {
  overdue_sent: number;
}

export interface ConvertInquiryResult {
  updated_count: number;
  skipped_sibling_count: number;
  inquiry_status: InquiryStatus;
  affected_inquiry_ids: string[];
}

export const INQUIRY_HANDOFF_STORAGE_KEY = 'bms_inquiry_handoff_ids';
