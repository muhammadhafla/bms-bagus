/**
 * POS Contract Specification (Single Source of Truth)
 * ----------------------------------------------------
 * Dokumen kontrak tipe data bersama antara BMS Web App (inventory)
 * dan Native POS Client (C# .NET WPF/Avalonia & Flutter Dart).
 *
 * Paritas 1:1 dengan:
 * - BMSPOS.Core/Models/TransactionPayload.cs
 * - BMSPOS.Core/Models/ReturnPayload.cs
 * - BMSPOS.Core/Models/ShiftPayload.cs
 * - android-pos/lib/models/transaction_payload.dart
 */

export type PosPaymentMethod = 'CASH' | 'QRIS' | 'TRANSFER' | 'SPLIT';

export interface PosTransactionItemPayload {
  inventory_id: string;
  qty: number;
  harga_jual: number;
  harga_beli?: number;
  subtotal: number;
  diskon_item?: number;
  catatan?: string;
}

export interface PosTransactionPayload {
  idempotency_key: string;
  nomor_struk?: string | null;
  gudang_id?: string | null;
  shift_id?: string | null;
  items: PosTransactionItemPayload[];
  payment_method: PosPaymentMethod;
  cash_amount: number;
  qris_amount: number;
  diskon_nominal: number;
  diskon_persen: number;
  subtotal_sebelum_diskon: number;
  total: number;
  kembalian: number;
  member_id?: string | null;
  points_earned: number;
  points_redeemed: number;
  discount_member_amount: number;
  receipt_sent_via_wa?: boolean;
  p_pos_auth_id?: string | null;
  created_by: string;
  created_at?: string;
}

export interface PosReturnItemPayload {
  penjualan_item_id: string;
  inventory_id: string;
  qty: number;
  harga_satuan: number;
  subtotal: number;
  kondisi: 'baik' | 'rusak';
  alasan?: string;
}

export interface PosReturnPayload {
  idempotency_key: string;
  p_penjualan_id: string;
  p_gudang_id?: string | null;
  p_shift_id?: string | null;
  p_tanggal: string;
  p_note: string;
  p_created_by: string;
  p_items: PosReturnItemPayload[];
  total_refund: number;
}

export type PosAuthActionType =
  | 'void_transaction'
  | 'manual_discount'
  | 'price_override'
  | 'access_settings'
  | 'return_approval';

export type PosAuthStatus = 'pending' | 'used' | 'expired' | 'rejected';

export interface PosAuthorizationRequest {
  id: string;
  action_type: PosAuthActionType;
  status: PosAuthStatus;
  cashier_id: string;
  cashier_name?: string;
  gudang_id?: string | null;
  gudang_name?: string | null;
  device_name?: string | null;
  reason?: string;
  action_metadata?: Record<string, unknown> | null;
  claimed_by_id?: string | null;
  claimed_by_name?: string | null;
  claimed_at?: string | null;
  verified_by_id?: string | null;
  rejected_by_id?: string | null;
  rejected_by_name?: string | null;
  consumed_by_penjualan_id?: string | null;
  expires_at?: string;
  used_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export type ShiftCloseReason = 'MANUAL' | 'AUTO_EXPIRED' | 'ORPHAN_CLOSED';
export type ShiftPlatform = 'WINDOWS' | 'LINUX' | 'ANDROID';

export interface ShiftReportCounts {
  cash_tx: number;
  qris_tx: number;
  split_tx: number;
  return_tx: number;
  kas_in_count: number;
  kas_out_count: number;
}

export interface ShiftReportSnapshot {
  schema_version: 1;
  counts: ShiftReportCounts;
  gross_sales: number;
  total_discount: number;
  total_complimentary_value: number;
  total_member_points_redeemed: number;
  app_version?: string | null;
}

export interface ShiftSessionContract {
  id: string;
  kasir_id?: string | null;
  kasir_name?: string | null;
  gudang_id?: string | null;
  gudang_name?: string | null;
  start_time: string;
  end_time?: string | null;
  opening_cash: number;
  closing_cash?: number | null;
  expected_cash?: number | null;
  actual_cash?: number | null;
  cash_difference?: number | null;
  retained_cash?: number | null;
  total_cash_sales?: number | null;
  total_non_cash_sales?: number | null;
  total_cash_in?: number | null;
  total_cash_out?: number | null;
  total_returns?: number | null;
  total_transactions?: number | null;
  close_reason?: ShiftCloseReason | string | null;
  device_name?: string | null;
  platform?: ShiftPlatform | string | null;
  report_snapshot?: ShiftReportSnapshot | Record<string, unknown> | null;
  status: 'OPEN' | 'CLOSED' | string;
  created_at?: string | null;
}

export interface ShiftHistorySummary {
  total_shifts: number;
  closed_shifts: number;
  open_shifts: number;
  auto_closed_shifts: number;
  legacy_shifts: number;
  manual_reconciled_shifts: number;
  total_closing_cash: number;
  total_cash_sales: number;
  total_non_cash_sales: number;
  total_cash_difference: number;
  balanced_count: number;
  short_count: number;
  over_count: number;
}

export interface ShiftLedgerSourceTotal {
  nominal: number;
  rowCount: number;
}

export interface ShiftLedgerTotals {
  penjualanShift: ShiftLedgerSourceTotal;
  biayaOperasional: ShiftLedgerSourceTotal;
  returPenjualan: ShiftLedgerSourceTotal;
}

export interface ParsedLegacyTutupShift {
  expectedCash?: number | null;
  actualCash?: number | null;
  closingCash?: number | null;
  retainedCash?: number | null;
  rawNote: string;
}
