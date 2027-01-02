import React from 'react';
import {
  IconLayoutDashboard,
  IconPackage,
  IconShoppingCart,
  IconArrowBack,
  IconReport,
  IconReceipt,
  IconBook,
  IconClipboardCheck,
  IconClipboardList,
  IconUsers,
  IconUsersGroup,
  IconSettings,
  IconHistory,
  IconTruck,
  IconTags,
  IconChartBar,
  IconTicket,
  IconWallet,
  IconPrinter,
  IconClock,
  IconMapPin,
  IconBuildingWarehouse,
  IconTrash,
  IconShieldLock,
  IconBrandWhatsapp,
  IconGift,
  IconCamera,
  IconChecklist,
} from '@tabler/icons-react';

export interface RolePermissions {
  isAdminUser: boolean;
  isFinanceUser: boolean;
  isWarehouseUser: boolean;
  isKepalaGudang: boolean;
  isKasir: boolean;
}

export type NavSection =
  | 'dashboard'
  | 'operasional'
  | 'inventory'
  | 'finance'
  | 'settings';

export type ModuleTabGroup =
  | 'produk-kategori'
  | 'stok-opname'
  | 'label-cetak'
  | 'keuangan'
  | 'hr-payroll'
  | 'member-loyalty'
  | 'pengaturan';

export interface AppNavItem {
  id: string;
  href: string;
  title: string;
  sidebarTitle?: string;
  subtitle?: string;
  icon: React.ElementType;
  section: NavSection;
  showInSidebar?: boolean;
  tabGroup?: ModuleTabGroup;
  tabLabel?: string;
  detailPathPrefixes?: string[];
  keywords?: string[];
  isAllowedForRole?: (perms: RolePermissions) => boolean;
  hideInSidebarForRole?: (perms: RolePermissions) => boolean;
  isSuggestedForRole?: (perms: RolePermissions) => boolean;
}

/**
 * SINGLE SOURCE OF TRUTH (SST) Navigasi Aplikasi
 * -----------------------------------------------
 * Seluruh modul dan rute menu aplikasi didaftarkan di sini.
 * Penambahan rute baru di sini akan OTOMATIS:
 * 1. Terdeteksi dan dapat dicari di Command Palette (Ctrl+K).
 * 2. Muncul di Sidebar (bila `showInSidebar !== false`) & ModuleTabs (bila memiliki `tabGroup`).
 */
export const APP_NAVIGATION_ITEMS: AppNavItem[] = [
  // --- DASHBOARD ---
  {
    id: 'nav-dashboard',
    href: '/dashboard',
    title: 'Dashboard',
    subtitle: 'Ringkasan metriks & status toko',
    icon: IconLayoutDashboard,
    section: 'dashboard',
    keywords: ['dashboard', 'beranda', 'home', 'ringkasan', 'metrik', 'omset'],
    isSuggestedForRole: () => true,
    isAllowedForRole: () => true,
  },

  // --- OPERASIONAL ---
  {
    id: 'nav-purchasing',
    href: '/purchasing',
    title: 'Pembelian Stok',
    subtitle: 'Pengadaan barang dari supplier & stok masuk',
    icon: IconShoppingCart,
    section: 'operasional',
    keywords: ['pembelian', 'purchasing', 'transaksi baru', 'order supplier', 'beli stok'],
    isAllowedForRole: (p) => p.isAdminUser || p.isKepalaGudang || p.isFinanceUser,
  },
  {
    id: 'nav-purchasing-inquiry',
    href: '/inquiry',
    title: 'Inquiry Supplier',
    subtitle: 'Daftar permintaan harga, perbandingan supplier, dan konversi ke pembelian',
    icon: IconClipboardList,
    section: 'operasional',
    detailPathPrefixes: ['/inquiry/'],
    keywords: ['inquiry', 'rfq', 'pesanan supplier', 'tanya harga', 'order list', 'stok menipis'],
    isAllowedForRole: (p) => p.isAdminUser || p.isKepalaGudang || p.isFinanceUser,
  },
  {
    id: 'nav-transactions-history',
    href: '/transactions/history',
    title: 'Riwayat Transaksi',
    subtitle: 'Daftar struk nota penjualan dari seluruh kasir',
    icon: IconHistory,
    section: 'operasional',
    keywords: ['riwayat transaksi', 'penjualan kasir', 'nota', 'struk', 'invoice'],
    isAllowedForRole: (p) => p.isKasir || p.isAdminUser || p.isFinanceUser,
  },
  {
    id: 'nav-transactions-return',
    href: '/transactions/return',
    title: 'Retur',
    subtitle: 'Penerimaan pengembalian barang dari pelanggan',
    icon: IconArrowBack,
    section: 'operasional',
    keywords: ['retur', 'retur penjualan', 'kembalikan barang', 'tukar barang'],
    isAllowedForRole: (p) => p.isKasir || p.isWarehouseUser || p.isAdminUser,
  },
  {
    id: 'nav-promo',
    href: '/inventory/promo',
    title: 'Manajemen Promo',
    subtitle: 'Voucher potongan harga, bundling, & promo belanja',
    icon: IconTicket,
    section: 'operasional',
    detailPathPrefixes: ['/inventory/promo/'],
    keywords: ['promo', 'diskon', 'voucher', 'potongan harga', 'sale'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-pos-auth',
    href: '/admin/pos-auth',
    title: 'Otorisasi POS',
    subtitle: 'Persetujuan void, diskon manual, & ubah harga kasir',
    icon: IconShieldLock,
    section: 'operasional',
    keywords: ['otorisasi pos', 'pos auth', 'void', 'diskon manual', 'persetujuan kasir', 'approval'],
    isSuggestedForRole: (p) => p.isAdminUser || p.isKepalaGudang,
    isAllowedForRole: (p) => p.isAdminUser || p.isKepalaGudang,
  },

  // --- PRODUK & GUDANG ---
  {
    id: 'nav-inventory',
    href: '/inventory',
    title: 'Katalog Produk',
    tabLabel: 'Katalog Produk',
    subtitle: 'Daftar master produk, SKU, barcode, dan harga',
    icon: IconPackage,
    section: 'inventory',
    tabGroup: 'produk-kategori',
    keywords: ['produk', 'katalog', 'barang', 'sku', 'barcode', 'harga jual', 'inventory'],
    isSuggestedForRole: (p) => p.isAdminUser || p.isWarehouseUser,
    isAllowedForRole: () => true,
  },
  {
    id: 'nav-kategori',
    href: '/inventory/kategori',
    title: 'Kategori Barang',
    tabLabel: 'Kategori Barang',
    subtitle: 'Hierarki kategori dan klasifikasi produk',
    icon: IconTags,
    section: 'inventory',
    showInSidebar: false,
    tabGroup: 'produk-kategori',
    keywords: ['kategori barang', 'kelompok produk', 'tags'],
    isAllowedForRole: (p) => p.isAdminUser || p.isKepalaGudang,
  },
  {
    id: 'nav-warehouse-stocks',
    href: '/warehouse/stocks',
    title: 'Stok per Gudang',
    subtitle: 'Monitoring inventaris antar lokasi gudang & toko',
    icon: IconBuildingWarehouse,
    section: 'inventory',
    keywords: ['gudang', 'warehouse', 'stok gudang', 'lokasi', 'rak', 'bin'],
    isSuggestedForRole: (p) => p.isWarehouseUser,
    isAllowedForRole: (p) => p.isWarehouseUser || p.isAdminUser,
  },
  {
    id: 'nav-warehouse-transfers',
    href: '/warehouse/transfers',
    title: 'Mutasi & Transfer',
    subtitle: 'Surat jalan & perpindahan barang antar gudang',
    icon: IconTruck,
    section: 'inventory',
    detailPathPrefixes: ['/warehouse/transfers/'],
    keywords: ['transfer', 'mutasi', 'surat jalan', 'kirim barang', 'terima stok'],
    isSuggestedForRole: (p) => p.isWarehouseUser,
    isAllowedForRole: (p) => p.isWarehouseUser || p.isAdminUser,
  },
  {
    id: 'nav-warehouse-outbound',
    href: '/warehouse/outbound',
    title: 'Pengeluaran Khusus',
    subtitle: 'Barang rusak, kadaluarsa, atau kebutuhan operasional',
    icon: IconTrash,
    section: 'inventory',
    keywords: ['outbound', 'barang rusak', 'kadaluarsa', 'afkir', 'buang barang'],
    isAllowedForRole: (p) => p.isWarehouseUser || p.isAdminUser,
  },
  {
    id: 'nav-stock-opname',
    href: '/inventory/stock-opname',
    title: 'Stok Opname',
    tabLabel: 'Stok Opname',
    subtitle: 'Audit fisik dan rekonsiliasi selisih stok',
    icon: IconClipboardCheck,
    section: 'inventory',
    tabGroup: 'stok-opname',
    detailPathPrefixes: ['/inventory/stock-opname/'],
    keywords: ['opname', 'stock opname', 'audit fisik', 'hitung stok', 'selisih'],
    isSuggestedForRole: (p) => p.isWarehouseUser,
    isAllowedForRole: (p) => p.isWarehouseUser || p.isAdminUser,
  },
  {
    id: 'nav-inventory-reports-difference',
    href: '/inventory/reports/difference',
    title: 'Laporan Selisih',
    tabLabel: 'Laporan Selisih',
    subtitle: 'Audit selisih stok opname vs fisik',
    icon: IconReport,
    section: 'inventory',
    showInSidebar: false,
    tabGroup: 'stok-opname',
    keywords: ['selisih stok', 'laporan selisih', 'audit opname'],
    isAllowedForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },
  {
    id: 'nav-bulk-print',
    href: '/bulk-print',
    title: 'Cetak Massal',
    sidebarTitle: 'Cetak Label',
    tabLabel: 'Cetak Massal',
    subtitle: 'Cetak label barcode termal rak & gantung',
    icon: IconPrinter,
    section: 'inventory',
    tabGroup: 'label-cetak',
    keywords: ['cetak barcode', 'print barcode', 'thermal', 'label harga', 'bulk print', 'cetak label'],
    isSuggestedForRole: (p) => p.isWarehouseUser,
    isAllowedForRole: (p) => p.isWarehouseUser || p.isAdminUser,
  },
  {
    id: 'nav-print-history',
    href: '/print-history',
    title: 'Riwayat Cetak',
    tabLabel: 'Riwayat Cetak',
    subtitle: 'Log dokumen dan cetakan label sebelumnya',
    icon: IconHistory,
    section: 'inventory',
    showInSidebar: false,
    tabGroup: 'label-cetak',
    keywords: ['riwayat cetak', 'log print', 'print history'],
    isAllowedForRole: (p) => p.isWarehouseUser || p.isAdminUser,
  },
  {
    id: 'nav-label-templates',
    href: '/master/label-templates',
    title: 'Template Label',
    tabLabel: 'Template Label',
    subtitle: 'Desain visual ukuran & tata letak stiker harga',
    icon: IconTags,
    section: 'inventory',
    showInSidebar: false,
    tabGroup: 'label-cetak',
    keywords: ['template label', 'desain barcode', 'ukuran label', 'kustom stiker'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-receipt-templates',
    href: '/master/receipt-templates',
    title: 'Template Struk',
    tabLabel: 'Template Struk',
    subtitle: 'Desain tata letak struk thermal ESC/POS (penjualan, retur, laporan shift)',
    icon: IconReceipt,
    section: 'inventory',
    showInSidebar: false,
    tabGroup: 'label-cetak',
    keywords: ['template struk', 'desain struk', 'receipt template', 'escpos', '58mm', '80mm', 'z-report'],
    isAllowedForRole: (p) => p.isAdminUser,
  },

  // --- KEUANGAN & SDM ---
  {
    id: 'nav-finance-cash-flow',
    href: '/finance/cash-flow',
    title: 'Arus Kas',
    sidebarTitle: 'Keuangan',
    tabLabel: 'Arus Kas',
    subtitle: 'Rekapitulasi kas masuk & kas keluar berkala',
    icon: IconReport,
    section: 'finance',
    tabGroup: 'keuangan',
    keywords: ['arus kas', 'cash flow', 'kas masuk', 'kas keluar', 'aliran uang', 'keuangan'],
    isSuggestedForRole: (p) => p.isFinanceUser,
    isAllowedForRole: (p) => p.isFinanceUser || p.isAdminUser,
  },
  {
    id: 'nav-finance-operasional',
    href: '/finance/operasional',
    title: 'Pengeluaran',
    tabLabel: 'Pengeluaran',
    subtitle: 'Pencatatan pengeluaran harian, listrik, & perlengkapan',
    icon: IconReceipt,
    section: 'finance',
    showInSidebar: false,
    tabGroup: 'keuangan',
    keywords: ['biaya operasional', 'pengeluaran', 'beban', 'listrik', 'biaya toko'],
    isAllowedForRole: (p) => p.isFinanceUser || p.isAdminUser,
  },
  {
    id: 'nav-finance-ledger',
    href: '/finance/ledger',
    title: 'Buku Besar',
    tabLabel: 'Buku Besar',
    subtitle: 'Jurnal keuangan toko otomatis dari penjualan & operasional',
    icon: IconBook,
    section: 'finance',
    showInSidebar: false,
    tabGroup: 'keuangan',
    keywords: ['buku besar', 'ledger', 'jurnal', 'keuangan', 'debit kredit', 'saldo'],
    isSuggestedForRole: (p) => p.isFinanceUser,
    isAllowedForRole: (p) => p.isFinanceUser || p.isAdminUser,
  },
  {
    id: 'nav-finance-shifts',
    href: '/finance/shifts',
    title: 'Riwayat Tutup Kasir',
    tabLabel: 'Tutup Kasir',
    subtitle: 'Laporan Z-Report, selisih kas laci, dan rekonsiliasi shift POS',
    icon: IconHistory,
    section: 'finance',
    showInSidebar: false,
    tabGroup: 'keuangan',
    keywords: [
      'tutup kasir',
      'riwayat tutup kasir',
      'shift',
      'z-report',
      'z report',
      'selisih kas',
      'rekonsiliasi shift',
      'setoran kasir',
    ],
    isSuggestedForRole: (p) => p.isFinanceUser || p.isAdminUser,
    isAllowedForRole: (p) => p.isFinanceUser || p.isAdminUser,
  },
  {
    id: 'nav-analytics',
    href: '/analytics',
    title: 'Analisis & Laporan',
    subtitle: 'Grafik omset, laba rugi, dan produk terlaris',
    icon: IconChartBar,
    section: 'finance',
    keywords: ['analitik', 'analytics', 'grafik penjualan', 'laba rugi', 'profit', 'laporan'],
    isSuggestedForRole: (p) => p.isAdminUser,
    isAllowedForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },
  {
    id: 'nav-payroll-gaji-admin',
    href: '/admin/payroll/gaji',
    title: 'Penggajian',
    sidebarTitle: 'HR & Payroll',
    tabLabel: 'Penggajian',
    subtitle: 'Hitung gaji pokok, tunjangan, denda telat, & slip gaji',
    icon: IconReport,
    section: 'finance',
    tabGroup: 'hr-payroll',
    detailPathPrefixes: ['/admin/payroll/gaji/'],
    keywords: ['payroll', 'penggajian', 'dashboard keuangan', 'gaji karyawan', 'slip gaji', 'proses gaji'],
    isAllowedForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },
  {
    id: 'nav-payroll-kehadiran',
    href: '/admin/payroll/kehadiran',
    title: 'Data Kehadiran',
    tabLabel: 'Kehadiran',
    subtitle: 'Rekap jam masuk, keterlambatan, & pulang awal staf',
    icon: IconClock,
    section: 'finance',
    showInSidebar: false,
    tabGroup: 'hr-payroll',
    keywords: ['kehadiran', 'absensi staf', 'telat', 'pulang awal', 'jam kerja'],
    isAllowedForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },
  {
    id: 'nav-payroll-kasbon-approval',
    href: '/admin/payroll/kasbon',
    title: 'Persetujuan Kasbon',
    tabLabel: 'Kasbon',
    subtitle: 'Pengajuan EWA & pinjaman mandiri karyawan',
    icon: IconWallet,
    section: 'finance',
    showInSidebar: false,
    tabGroup: 'hr-payroll',
    keywords: ['kasbon', 'approval kasbon', 'ewa', 'pinjaman', 'gaji harian'],
    isSuggestedForRole: (p) => p.isAdminUser || p.isFinanceUser,
    isAllowedForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },
  {
    id: 'nav-payroll-karyawan',
    href: '/admin/payroll/karyawan',
    title: 'Data Karyawan',
    tabLabel: 'Data Karyawan',
    subtitle: 'Data profil karyawan, gaji pokok, & tunjangan',
    icon: IconUsers,
    section: 'finance',
    showInSidebar: false,
    tabGroup: 'hr-payroll',
    keywords: ['karyawan', 'data staf', 'master karyawan', 'biodata'],
    isAllowedForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },

  // --- PAYROLL (STAFF) ---
  {
    id: 'nav-payroll-staff',
    href: '/payroll',
    title: 'Absensi',
    subtitle: 'Catat absensi masuk & pulang mandiri',
    icon: IconClock,
    section: 'finance',
    keywords: ['absen', 'absensi saya', 'jam masuk', 'jam pulang'],
    isAllowedForRole: () => true,
    hideInSidebarForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },
  {
    id: 'nav-payroll-dompet',
    href: '/payroll/gaji',
    title: 'Dompet Saya',
    subtitle: 'Lihat slip gaji pribadi & ajukan kasbon berjalan',
    icon: IconWallet,
    section: 'finance',
    keywords: ['dompet', 'slip gaji saya', 'ajukan kasbon', 'gaji saya'],
    isAllowedForRole: () => true,
    hideInSidebarForRole: (p) => p.isAdminUser || p.isFinanceUser,
  },

  // --- RELASI & PENGATURAN ---
  {
    id: 'nav-members',
    href: '/members',
    title: 'Master Member',
    sidebarTitle: 'Member & Loyalty',
    tabLabel: 'Master Member',
    subtitle: 'Data pelanggan, nomor kontak, & saldo poin',
    icon: IconUsersGroup,
    section: 'settings',
    tabGroup: 'member-loyalty',
    keywords: ['member', 'pelanggan', 'customer', 'loyalty', 'poin member'],
    // Backoffice `/members` khusus admin. RLS tabel `members` di Supabase sengaja tetap
    // mengizinkan admin & kasir agar kasir dapat membuat member baru dari POS.
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-members-tiers',
    href: '/members/tiers',
    title: 'Konfigurasi Tier',
    tabLabel: 'Konfigurasi Tier',
    subtitle: 'Pengaturan level reward (Classic, Silver, Gold, Platinum)',
    icon: IconSettings,
    section: 'settings',
    showInSidebar: false,
    tabGroup: 'member-loyalty',
    keywords: ['tier member', 'level member', 'poin reward', 'diskon member'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-loyalty',
    href: '/loyalty',
    title: 'App Loyalty',
    tabLabel: 'App Loyalty',
    subtitle: 'Katalog reward, voucher, anggaran, & broadcast FCM Kawan Bagus',
    icon: IconGift,
    section: 'settings',
    showInSidebar: false,
    tabGroup: 'member-loyalty',
    keywords: ['loyalty', 'kawan bagus', 'reward', 'voucher', 'poin', 'broadcast fcm', 'diskon member'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-supplier',
    href: '/purchasing/supplier',
    title: 'Data Supplier',
    subtitle: 'Daftar vendor, distributor, dan alamat kontak',
    icon: IconTruck,
    section: 'settings',
    keywords: ['supplier', 'vendor', 'pemasok', 'distributor'],
    isAllowedForRole: (p) => p.isAdminUser || p.isKepalaGudang,
  },
  {
    id: 'nav-users',
    href: '/users',
    title: 'Data Pengguna',
    sidebarTitle: 'Pengaturan',
    tabLabel: 'Data Pengguna',
    subtitle: 'Kelola akun staf, hak akses, dan gudang tugas',
    icon: IconSettings,
    section: 'settings',
    tabGroup: 'pengaturan',
    keywords: ['users', 'pengguna', 'akun', 'role', 'hak akses', 'password', 'pengaturan'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-warehouse-master',
    href: '/warehouse/master',
    title: 'Master Gudang',
    tabLabel: 'Master Gudang',
    subtitle: 'Daftar gudang, toko pusat, dan toko cabang',
    icon: IconBuildingWarehouse,
    section: 'settings',
    showInSidebar: false,
    tabGroup: 'pengaturan',
    keywords: ['master gudang', 'tambah gudang', 'cabang', 'outlet'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-payroll-lokasi-kerja',
    href: '/admin/payroll/lokasi-kerja',
    title: 'Lokasi Outlet',
    tabLabel: 'Lokasi Outlet',
    subtitle: 'Geofencing radius absensi dan penempatan kerja',
    icon: IconMapPin,
    section: 'settings',
    showInSidebar: false,
    tabGroup: 'pengaturan',
    keywords: ['lokasi outlet', 'geofencing', 'koordinat kerja', 'lokasi cabang'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-wa-bridge',
    href: '/admin/wa-bridge',
    title: 'WhatsApp Bridge',
    tabLabel: 'WhatsApp Bridge',
    subtitle: 'Monitoring gateway notifikasi WhatsApp otomatis',
    icon: IconBrandWhatsapp,
    section: 'settings',
    showInSidebar: false,
    tabGroup: 'pengaturan',
    keywords: ['whatsapp', 'wa bridge', 'notifikasi wa', 'pesan otomatis', 'gateway'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-ocr-settings',
    href: '/admin/ocr-settings',
    title: 'Scan Nota (OCR)',
    tabLabel: 'Scan Nota (OCR)',
    subtitle: 'Konfigurasi API Key Gemini dan model OCR pembelian',
    icon: IconCamera,
    section: 'settings',
    showInSidebar: false,
    tabGroup: 'pengaturan',
    keywords: ['ocr', 'scan nota', 'gemini', 'ai', 'api key', 'pembelian'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
  {
    id: 'nav-admin-setup',
    href: '/admin/setup',
    title: 'Setup Awal',
    tabLabel: 'Setup Awal',
    subtitle: 'Checklist kesiapan data dasar & konfigurasi environment baru',
    icon: IconChecklist,
    section: 'settings',
    showInSidebar: false,
    tabGroup: 'pengaturan',
    keywords: ['setup', 'onboarding', 'environment baru', 'checklist', 'konfigurasi awal'],
    isAllowedForRole: (p) => p.isAdminUser,
  },
];

export const getNavItemsBySection = (section: NavSection): AppNavItem[] => {
  return APP_NAVIGATION_ITEMS.filter((item) => item.section === section);
};

export const isNavItemAllowed = (item: AppNavItem, perms: RolePermissions): boolean => {
  if (!item.isAllowedForRole) return true;
  return item.isAllowedForRole(perms);
};

export const getSidebarItemsForSection = (
  section: NavSection,
  perms: RolePermissions,
): AppNavItem[] => {
  return APP_NAVIGATION_ITEMS.filter((item) => {
    if (item.section !== section) return false;
    if (item.showInSidebar === false) return false;
    if (!isNavItemAllowed(item, perms)) return false;
    if (item.hideInSidebarForRole && item.hideInSidebarForRole(perms)) return false;
    return true;
  });
};

export const isNavItemMatchPathname = (item: AppNavItem, pathname: string): boolean => {
  if (!pathname) return false;
  if (pathname === item.href) return true;
  if (item.detailPathPrefixes?.some((prefix) => pathname.startsWith(prefix))) {
    return true;
  }
  return false;
};

export const isSidebarItemActive = (item: AppNavItem, pathname: string): boolean => {
  if (isNavItemMatchPathname(item, pathname)) return true;
  if (!item.tabGroup) return false;
  return APP_NAVIGATION_ITEMS.some(
    (sibling) =>
      sibling.tabGroup === item.tabGroup && isNavItemMatchPathname(sibling, pathname),
  );
};

export const getActiveSectionByPathname = (pathname: string): NavSection | null => {
  if (!pathname) return null;
  const matched = APP_NAVIGATION_ITEMS.find((item) => isNavItemMatchPathname(item, pathname));
  return matched ? matched.section : null;
};

export const getModuleTabsByPathname = (
  pathname: string,
  perms: RolePermissions,
): { activeTabHref: string; tabs: AppNavItem[] } | null => {
  if (!pathname) return null;

  // Sembunyikan ModuleTabs pada halaman detail (misal /inventory/stock-opname/[id])
  const isDetailPage = APP_NAVIGATION_ITEMS.some((item) =>
    item.detailPathPrefixes?.some((prefix) => pathname.startsWith(prefix)),
  );
  if (isDetailPage) return null;

  const currentItem = APP_NAVIGATION_ITEMS.find(
    (item) => item.href === pathname && Boolean(item.tabGroup),
  );
  if (!currentItem || !currentItem.tabGroup) return null;

  const tabs = APP_NAVIGATION_ITEMS.filter(
    (item) => item.tabGroup === currentItem.tabGroup && isNavItemAllowed(item, perms),
  );

  if (tabs.length <= 1) return null;

  return {
    activeTabHref: currentItem.href,
    tabs,
  };
};
