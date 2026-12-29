export { supabase } from './client';

export { inventoryApi } from './inventory';
export {
  complimentaryApi,
  type ComplimentaryBulkMode,
  type ComplimentaryRuleInput,
} from './complimentary';
export { purchasesApi, purchaseApi, type PembelianItem, type Pembelian } from './pembelian';
export { penjualanApi, type PenjualanItem, type Penjualan } from './penjualan';
export { returnApi, type ReturnItem, type ReturnedTransaction } from './return';
export {
  supplierApi,
  type Supplier,
  type SupplierMutationInput,
  type DeleteSupplierResult,
  type SupplierCanDeleteResult,
} from './supplier';
export {
  reportApi,
  type StockMutation,
  type InventoryValue,
  type SalesSummary,
  type ProfitSummary,
  type PaginationOptions,
  type PaginatedResult,
  type TopSellingItem,
} from './reports';
export { kategoriApi, resolveDefaultKategori, type Kategori } from './kategori';
export {
  stockOpnameApi,
  type StockOpname,
  type StockOpnameItem,
  type StockOpnameWithProfile,
  type UncountedOpnameItem,
  type UncountedOpnameSummary,
  type UncountedOpnameResult,
  type GetUncountedOpnameParams,
  type BulkAddOpnameMode,
  type BulkAddOpnameItemsParams,
  type BulkAddOpnameItemsResult,
  type CreateFollowUpOpnameParams,
} from './stockOpname';
export { stockAdjustmentApi, type StockAdjustment } from './stockAdjustment';
export {
  dashboardApi,
  type DashboardStats,
  type LowStockItem,
  type TrendData,
  type RecentTransaction,
} from './dashboard';
export {
  analyticsApi,
  type BusiestHour,
  type HeatmapCell,
  type CategoryPerformance,
  type PaymentMethods,
  type StockVelocity,
  type Profitability,
  type Atv,
  type ReturnAnalytics,
  type DashboardSummary,
} from './analytics';
export { kasApi, type KasLogItem } from './kas';
export {
  shiftsApi,
  type ShiftHistoryFilterOptions,
  type ShiftDetailResult,
  type KasirOption,
} from './shifts';
export { promoApi, type Promo, type PromoItem } from './promo';
export * from './payroll';
export { ledgerApi, type BukuBesar, type PengeluaranOperasional } from './ledger';
export {
  gudangApi,
  warehouseStockApi,
  transferStokApi,
  pengeluaranGudangApi,
} from './warehouse';

export type { ApiError } from './utils';
