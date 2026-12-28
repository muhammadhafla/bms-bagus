import { setOnboardingReadyCache } from '@/lib/onboarding/types';

/**
 * Centralized Query Keys Factory
 * Mencegah key fragmentation/typo dan memudahkan invalidasi cache lintas modul.
 */

export const queryKeys = {
  // Inventory & Katalog
  inventory: {
    all: ['inventory'] as const,
    list: (filters?: Record<string, any>) => ['inventory', filters] as const,
    allData: () => ['inventory', 'all'] as const,
    lowStockCount: (filters?: Record<string, any>) => ['inventory', 'low-stock-count', filters] as const,
  },

  // Kategori
  kategori: {
    all: ['kategoris'] as const,
  },

  // Supplier
  suppliers: {
    all: ['suppliers'] as const,
  },

  // Supplier Inquiries (Daftar Pesanan / RFQ)
  inquiry: {
    all: ['supplier-inquiries'] as const,
    list: (filters?: Record<string, any>) => ['supplier-inquiries', 'list', filters] as const,
    counts: (gudangId?: string | null) => ['supplier-inquiries', 'counts', gudangId || 'all'] as const,
    detail: (id: string | null) => ['supplier-inquiries', 'detail', id] as const,
    group: (groupId: string | null) => ['supplier-inquiries', 'group', groupId] as const,
    activeRefs: (gudangId?: string | null) => ['supplier-inquiries', 'active-refs', gudangId || 'all'] as const,
    supplierHistory: (inventoryIds: string[], days = 180) =>
      ['supplier-inquiries', 'supplier-history', days, ...[...inventoryIds].sort()] as const,
  },

  // Gudang & Stok Gudang
  warehouse: {
    list: ['warehouse-list'] as const,
    masterList: ['warehouse-list-master'] as const,
    stocksAll: ['warehouse-stocks'] as const,
    stocks: (gudangId: string, filters?: Record<string, any>) =>
      ['warehouse-stocks', gudangId, filters] as const,
    outbounds: ['warehouse-outbounds'] as const,
    transfers: ['warehouse-transfers'] as const,
    transfersByPembelianAll: ['warehouse-transfers-by-pembelian'] as const,
    transfersByPembelian: (pembelianId: string | null) =>
      ['warehouse-transfers-by-pembelian', pembelianId] as const,
    summary: ['warehouse-summary'] as const,
  },

  // Dashboard
  dashboard: {
    all: ['dashboard'] as const,
    stats: () => ['dashboard', 'stats'] as const,
    lowStock: () => ['dashboard', 'lowStock'] as const,
    transactions: () => ['dashboard', 'transactions'] as const,
    kasBalance: (userIdOrGlobal?: string) => ['dashboard', 'kasBalance', userIdOrGlobal] as const,
  },

  // Keuangan / Finance
  finance: {
    kasLog: (filters?: Record<string, any>) => ['kas_log', filters] as const,
    cashFlowSummary: (filters?: Record<string, any>) => ['cash_flow_summary', filters] as const,
    shiftSummary: (filters?: Record<string, any>) => ['shift_summary', filters] as const,
    bukuBesar: ['buku_besar'] as const,
    bukuBesarOpeningBalance: ['buku_besar_opening_balance'] as const,
    pengeluaranOperasional: ['pengeluaran_operasional'] as const,
  },

  // Riwayat Transaksi
  transactions: {
    penjualanAll: ['penjualan'] as const,
    pembelianAll: ['pembelian'] as const,
    purchaseDetailAll: ['purchaseDetail'] as const,
    purchaseDetail: (id: string | null) => ['purchaseDetail', id] as const,
    transactionDetailAll: ['transactionDetail'] as const,
    transactionDetail: (type: 'penjualan' | 'pembelian' | null, id: string | null) =>
      ['transactionDetail', type, id] as const,
    returnDetailAll: ['returnDetail'] as const,
    returnDetail: (type: 'penjualan_return' | 'pembelian_return' | null, id: string | null) =>
      ['returnDetail', type, id] as const,
    purchaseHistoryAll: ['purchaseHistory'] as const,
    purchasePrevPricesAll: ['purchasePrevPrices'] as const,
    purchasePrevPrices: (pembelianId: string | null) => ['purchasePrevPrices', pembelianId] as const,
    returPenjualanAll: ['retur_penjualan'] as const,
    returPembelianAll: ['retur_pembelian'] as const,
    availableReturnCreditsAll: ['available_return_credits'] as const,
    availableReturnCredits: (
      supplierId: string | null,
      gudangId?: string | null,
      excludePembelianId?: string | null,
    ) =>
      [
        'available_return_credits',
        supplierId,
        gudangId || 'all',
        excludePembelianId || 'none',
      ] as const,
  },

  // Payroll & Absensi
  payroll: {
    all: ['payroll'] as const,
    todayStatus: () => ['payroll', 'today_status'] as const,
    history: () => ['payroll', 'history'] as const,
    profile: () => ['payroll', 'profile'] as const,
    stores: () => ['payroll', 'stores'] as const,
    saldo: () => ['payroll', 'saldo'] as const,
    mutasi: () => ['payroll', 'mutasi'] as const,
    slip: () => ['payroll', 'slip'] as const,
    adminKaryawan: ['admin_payroll_karyawan'] as const,
    adminKehadiran: ['admin_payroll_kehadiran_paginated'] as const,
    adminTodaySummary: ['admin_today_kehadiran_summary'] as const,
    adminPendingLemburCount: ['admin_pending_lembur_count'] as const,
    adminPendingPulangAwalCount: ['admin_pending_pulang_awal_count'] as const,
    adminPendingLemburList: ['admin_pending_lembur_list'] as const,
    adminPendingPulangAwalList: ['admin_pending_pulang_awal_list'] as const,
    myBandingAbsen: ['payroll', 'my_banding_absen'] as const,
    adminBandingAbsen: ['admin_payroll_banding_absen'] as const,
    adminPendingBandingCount: ['admin_pending_banding_absen_count'] as const,
    adminBalances: ['admin_payroll_balances'] as const,
    adminSaldo: ['admin_payroll_saldo'] as const,
    adminMutasi: ['admin_payroll_mutasi'] as const,
    adminMutasiMonth: ['admin_payroll_mutasi_month'] as const,
    adminSlipStats: (periode: string) => ['admin_payroll_slip_stats', periode] as const,
    adminTutupBukuPreview: (periode: string) =>
      ['admin_payroll_tutup_buku_preview', periode] as const,
    adminKasbon: ['admin_payroll_kasbon'] as const,
    adminPendingKasbonCount: ['admin_payroll_kasbon', 'pending_count'] as const,
    adminLokasiKerja: ['admin_lokasi_kerja'] as const,
  },

  // Promo
  promo: {
    all: ['promos'] as const,
    activeMap: ['activePromos'] as const,
    activeMapByIds: (ids: readonly string[]) =>
      ['activePromos', 'by-ids', [...new Set(ids)].sort()] as const,
  },

  // Help Docs
  help: {
    articles: ['help-articles'] as const,
    article: (slug: string) => ['help-article', slug] as const,
  },

  // POS Authorization
  posAuth: {
    all: ['pos-auth'] as const,
    active: ['pos-auth-active'] as const,
    history: ['pos-auth-history'] as const,
    historyList: (filters: Record<string, unknown>) =>
      ['pos-auth-history', filters] as const,
  },

  // Analytics & Reports
  analytics: {
    all: ['analytics'] as const,
    summary: (startDate: string, endDate: string, gudangId?: string) =>
      ['analytics', 'dashboard_summary', startDate, endDate, gudangId || ''] as const,
    returns: (startDate: string, endDate: string, gudangId?: string) =>
      ['analytics', 'returns', startDate, endDate, gudangId || ''] as const,
    salesTrend: (startDate: string, endDate: string, groupBy: string, gudangId?: string) =>
      ['analytics', 'salesTrend', startDate, endDate, groupBy, gudangId || ''] as const,
    heatmap: (startDate: string, endDate: string, gudangId?: string) =>
      ['analytics', 'heatmap', startDate, endDate, gudangId || ''] as const,
    profitReconciliation: (
      startDate: string,
      endDate: string,
      categoryId?: string,
      gudangId?: string,
    ) =>
      [
        'analytics',
        'profit_reconciliation',
        startDate,
        endDate,
        categoryId || '',
        gudangId || '',
      ] as const,
    branches: (startDate: string, endDate: string) =>
      ['analytics', 'branches', startDate, endDate] as const,
    members: (startDate: string, endDate: string, gudangId?: string) =>
      ['analytics', 'members', startDate, endDate, gudangId || ''] as const,
    promos: (startDate: string, endDate: string, gudangId?: string) =>
      ['analytics', 'promos', startDate, endDate, gudangId || ''] as const,
    suppliers: (startDate: string, endDate: string, gudangId?: string) =>
      ['analytics', 'suppliers', startDate, endDate, gudangId || ''] as const,
  },

  reports: {
    all: ['report'] as const,
    sales: (params: readonly unknown[]) => ['report', 'sales', ...params] as const,
    profit: (params: readonly unknown[]) => ['report', 'profit', ...params] as const,
    stock: (params: readonly unknown[]) => ['report', 'stock', ...params] as const,
    stockSummary: (params: readonly unknown[]) => ['report', 'stock_summary', ...params] as const,
    topItems: (params: readonly unknown[]) => ['report', 'top_items', ...params] as const,
    inventorySummary: (gudangId?: string, categoryId?: string) =>
      ['report', 'inventory_summary', gudangId || '', categoryId || ''] as const,
    inventoryValue: (params: readonly unknown[]) =>
      ['report', 'inventory_value', ...params] as const,
    difference: (params: readonly unknown[]) => ['report', 'difference', ...params] as const,
  },

  // Ledger & Cash Flow
  ledger: {
    all: ['buku_besar'] as const,
    paginated: (filters: Record<string, unknown>) =>
      ['buku_besar', 'paginated', filters] as const,
    printPreview: (filters: Record<string, unknown>) =>
      ['buku_besar', 'print_preview', filters] as const,
  },

  cashFlow: {
    kasLog: ['kas_log'] as const,
    kasSummary: ['kas_summary'] as const,
    cashFlowSummary: ['cash_flow_summary'] as const,
    shiftSummary: ['shift_summary'] as const,
    shiftBalance: ['shift_balance'] as const,
    activeShifts: ['active-shifts'] as const,
    operasional: ['pengeluaran_operasional'] as const,
  },

  shifts: {
    all: ['shifts'] as const,
    list: (filters: Record<string, unknown>) => ['shifts', 'list', filters] as const,
    summary: (filters: Record<string, unknown>) => ['shifts', 'summary', filters] as const,
    detail: (shiftId: string | null) => ['shifts', 'detail', shiftId] as const,
    ledger: (shiftId: string | null) => ['shifts', 'ledger', shiftId] as const,
    transactions: (shiftId: string | null, page: number) =>
      ['shifts', 'transactions', shiftId, page] as const,
    kasLog: (shiftId: string | null, page: number) =>
      ['shifts', 'kas_log', shiftId, page] as const,
    kasirOptions: ['shifts', 'kasir_options'] as const,
  },

  // Warehouse Operations
  warehouseOps: {
    masterList: ['warehouse-list-master'] as const,
    transfers: ['warehouse-transfers'] as const,
    transfersByPembelianAll: ['warehouse-transfers-by-pembelian'] as const,
    transfersByPembelian: (pembelianId: string | null) =>
      ['warehouse-transfers-by-pembelian', pembelianId] as const,
    outbounds: ['warehouse-outbounds'] as const,
    summary: ['warehouse-summary'] as const,
  },

  // Members, Users, Loyalty, Admin
  members: {
    all: ['members'] as const,
  },
  users: {
    all: ['users'] as const,
  },
  loyalty: {
    all: ['loyalty'] as const,
  },
  admin: {
    onboardingStatus: ['admin', 'onboarding-status'] as const,
  },
};

export interface QueryInvalidator {
  invalidateQueries: (options: { queryKey: readonly unknown[] }) => Promise<unknown> | void;
}

/**
 * Helper invalidasi lintas modul setelah mutasi inventaris / stok gudang.
 */
export async function invalidateInventoryMutation(client: QueryInvalidator) {
  await Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.inventory.all }),
    client.invalidateQueries({ queryKey: queryKeys.warehouse.stocksAll }),
    client.invalidateQueries({ queryKey: queryKeys.warehouseOps.summary }),
    client.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
  ]);
}

/**
 * Helper invalidasi lintas modul setelah mutasi kas / buku besar / kasbon.
 */
export async function invalidateFinanceMutation(client: QueryInvalidator) {
  await Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.ledger.all }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.kasLog }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.kasSummary }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.cashFlowSummary }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.shiftSummary }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.shiftBalance }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.activeShifts }),
    client.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
  ]);
}

export async function invalidateInquiryMutation(client: QueryInvalidator) {
  await client.invalidateQueries({ queryKey: queryKeys.inquiry.all });
}

/**
 * Helper invalidasi lintas modul setelah transaksi pembelian / retur stok.
 */
export async function invalidatePurchasingMutation(client: QueryInvalidator) {
  await Promise.all([
    invalidateInventoryMutation(client),
    client.invalidateQueries({ queryKey: queryKeys.inquiry.all }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.pembelianAll }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.purchaseDetailAll }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.transactionDetailAll }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.returnDetailAll }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.returPembelianAll }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.availableReturnCreditsAll }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.purchaseHistoryAll }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.purchasePrevPricesAll }),
    client.invalidateQueries({ queryKey: queryKeys.ledger.all }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.kasLog }),
    client.invalidateQueries({ queryKey: queryKeys.cashFlow.cashFlowSummary }),
  ]);
}

/**
 * Helper invalidasi antrean & riwayat otorisasi POS realtime.
 */
export async function invalidatePosAuthMutation(client: QueryInvalidator) {
  await Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.posAuth.active }),
    client.invalidateQueries({ queryKey: queryKeys.posAuth.history }),
  ]);
}

/**
 * Helper invalidasi mutasi gudang (transfer & pengeluaran barang).
 */
export async function invalidateWarehouseMutation(client: QueryInvalidator) {
  await Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.warehouse.stocksAll }),
    client.invalidateQueries({ queryKey: queryKeys.warehouseOps.transfers }),
    client.invalidateQueries({ queryKey: queryKeys.warehouseOps.transfersByPembelianAll }),
    client.invalidateQueries({ queryKey: queryKeys.warehouseOps.outbounds }),
    client.invalidateQueries({ queryKey: queryKeys.warehouseOps.summary }),
    client.invalidateQueries({ queryKey: queryKeys.transactions.purchaseDetailAll }),
  ]);
}

/**
 * Helper invalidasi status onboarding saat data wajib (gudang, kategori, supplier, users) berubah.
 * Menghapus cache ready terlebih dahulu agar perubahan 4->3 juga langsung membangunkan widget.
 */
export async function invalidateOnboardingStatus(client: QueryInvalidator) {
  setOnboardingReadyCache(false);
  await client.invalidateQueries({ queryKey: queryKeys.admin.onboardingStatus });
}
