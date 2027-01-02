import { describe, it, expect } from 'vitest';
import {
  APP_NAVIGATION_ITEMS,
  NavSection,
  RolePermissions,
  getSidebarItemsForSection,
  isSidebarItemActive,
  getActiveSectionByPathname,
  getModuleTabsByPathname,
} from './navigation';
import { getFilteredCommands } from '@/components/ui/CommandPalette/commandItems';

const adminPerms: RolePermissions = {
  isAdminUser: true,
  isFinanceUser: true,
  isWarehouseUser: true,
  isKepalaGudang: true,
  isKasir: true,
};

const financePerms: RolePermissions = {
  isAdminUser: false,
  isFinanceUser: true,
  isWarehouseUser: false,
  isKepalaGudang: false,
  isKasir: false,
};

const kasirPerms: RolePermissions = {
  isAdminUser: false,
  isFinanceUser: false,
  isWarehouseUser: false,
  isKepalaGudang: false,
  isKasir: true,
};

const staffGudangPerms: RolePermissions = {
  isAdminUser: false,
  isFinanceUser: false,
  isWarehouseUser: true,
  isKepalaGudang: false,
  isKasir: false,
};

const SECTIONS: NavSection[] = ['dashboard', 'operasional', 'inventory', 'finance', 'settings'];

describe('Navigation & Sidebar Restructuring', () => {
  it('groups admin sidebar links cleanly across the 5 sections with unique ids/hrefs and hides secondary routes', () => {
    const sidebarItems = SECTIONS.flatMap((section) =>
      getSidebarItemsForSection(section, adminPerms),
    );
    const expectedSidebarItems = APP_NAVIGATION_ITEMS.filter(
      (item) => item.showInSidebar !== false && !item.hideInSidebarForRole?.(adminPerms),
    );

    expect(sidebarItems.map((i) => i.id)).toEqual(
      expect.arrayContaining(expectedSidebarItems.map((i) => i.id)),
    );
    expect(new Set(sidebarItems.map((i) => i.id)).size).toBe(sidebarItems.length);
    expect(new Set(sidebarItems.map((i) => i.href)).size).toBe(sidebarItems.length);

    const hiddenRoutes = APP_NAVIGATION_ITEMS.filter((item) => item.showInSidebar === false).map(
      (i) => i.href,
    );
    const sidebarHrefs = sidebarItems.map((i) => i.href);
    hiddenRoutes.forEach((href) => {
      expect(sidebarHrefs).not.toContain(href);
    });
  });

  it('keeps secondary routes hidden from sidebar still searchable in CommandPalette', () => {
    const allowedCommands = getFilteredCommands(adminPerms).map((c) => c.href);
    expect(allowedCommands).toContain('/master/label-templates');
    expect(allowedCommands).toContain('/master/receipt-templates');
    expect(allowedCommands).toContain('/members/tiers');
    expect(allowedCommands).toContain('/loyalty');
    expect(allowedCommands).toContain('/admin/wa-bridge');
    expect(allowedCommands).toContain('/admin/ocr-settings');
    expect(allowedCommands).toContain('/warehouse/master');
    expect(allowedCommands).toContain('/inventory/kategori');
    expect(allowedCommands).toContain('/finance/ledger');
    expect(allowedCommands).toContain('/finance/shifts');
  });

  it('exposes /finance/shifts inside keuangan module tabs for admin/finance only', () => {
    const financeTabs = getModuleTabsByPathname('/finance/shifts', financePerms);
    expect(financeTabs?.tabs.map((t) => t.href)).toContain('/finance/shifts');
    expect(financeTabs?.activeTabHref).toBe('/finance/shifts');

    const kasirCommands = getFilteredCommands(kasirPerms).map((c) => c.href);
    expect(kasirCommands).not.toContain('/finance/shifts');

    const gudangCommands = getFilteredCommands(staffGudangPerms).map((c) => c.href);
    expect(gudangCommands).not.toContain('/finance/shifts');
  });

  it('allows finance role to access admin HR & Payroll items and hides staff payroll links in sidebar', () => {
    const financeItems = getSidebarItemsForSection('finance', financePerms);
    const financeHrefs = financeItems.map((i) => i.href);

    expect(financeHrefs).toContain('/admin/payroll/gaji');
    expect(financeHrefs).not.toContain('/payroll');
    expect(financeHrefs).not.toContain('/payroll/gaji');

    const payrollTabs = getModuleTabsByPathname('/admin/payroll/gaji', financePerms);
    expect(payrollTabs?.tabs.map((t) => t.href)).toEqual([
      '/admin/payroll/gaji',
      '/admin/payroll/kehadiran',
      '/admin/payroll/kasbon',
      '/admin/payroll/karyawan',
    ]);
  });

  it('shows Member & Loyalty to kasir in sidebar and hides ModuleTabs when only 1 tab is allowed', () => {
    const settingsItems = getSidebarItemsForSection('settings', kasirPerms);
    expect(settingsItems.map((i) => i.href)).toContain('/members');

    const kasirTabs = getModuleTabsByPathname('/members', kasirPerms);
    expect(kasirTabs).toBeNull();

    const adminTabs = getModuleTabsByPathname('/members', adminPerms);
    expect(adminTabs?.tabs.map((t) => t.href)).toEqual([
      '/members',
      '/members/tiers',
      '/loyalty',
    ]);
  });

  it('highlights parent sidebar item on secondary tab routes and detail routes', () => {
    const memberSidebarItem = APP_NAVIGATION_ITEMS.find((i) => i.id === 'nav-members')!;
    const printSidebarItem = APP_NAVIGATION_ITEMS.find((i) => i.id === 'nav-bulk-print')!;
    const opnameSidebarItem = APP_NAVIGATION_ITEMS.find((i) => i.id === 'nav-stock-opname')!;
    const settingsSidebarItem = APP_NAVIGATION_ITEMS.find((i) => i.id === 'nav-users')!;

    expect(isSidebarItemActive(memberSidebarItem, '/loyalty')).toBe(true);
    expect(isSidebarItemActive(memberSidebarItem, '/members/tiers')).toBe(true);
    expect(isSidebarItemActive(printSidebarItem, '/master/label-templates')).toBe(true);
    expect(isSidebarItemActive(opnameSidebarItem, '/inventory/reports/difference')).toBe(true);
    expect(isSidebarItemActive(opnameSidebarItem, '/inventory/stock-opname/abc-123')).toBe(true);
    expect(isSidebarItemActive(settingsSidebarItem, '/admin/wa-bridge')).toBe(true);

    // Ensure /inventory does not erroneously match /inventory/promo
    const inventoryItem = APP_NAVIGATION_ITEMS.find((i) => i.id === 'nav-inventory')!;
    expect(isSidebarItemActive(inventoryItem, '/inventory/promo')).toBe(false);
    expect(isSidebarItemActive(inventoryItem, '/inventory/kategori')).toBe(true);
  });

  it('resolves active section accurately for secondary and detail routes', () => {
    expect(getActiveSectionByPathname('/dashboard')).toBe('dashboard');
    expect(getActiveSectionByPathname('/inventory/promo/new')).toBe('operasional');
    expect(getActiveSectionByPathname('/master/label-templates')).toBe('inventory');
    expect(getActiveSectionByPathname('/inventory/stock-opname/abc-123')).toBe('inventory');
    expect(getActiveSectionByPathname('/admin/payroll/gaji/emp-1')).toBe('finance');
    expect(getActiveSectionByPathname('/admin/wa-bridge')).toBe('settings');
    expect(getActiveSectionByPathname('/admin/ocr-settings')).toBe('settings');
  });

  it('restricts /admin/ocr-settings strictly to admin inside settings section', () => {
    const adminCmds = getFilteredCommands(adminPerms).map((c) => c.href);
    const financeCmds = getFilteredCommands(financePerms).map((c) => c.href);
    const kasirCmds = getFilteredCommands(kasirPerms).map((c) => c.href);
    const ocrItem = APP_NAVIGATION_ITEMS.find((i) => i.href === '/admin/ocr-settings');

    expect(ocrItem).toBeDefined();
    expect(ocrItem?.section).toBe('settings');
    expect(ocrItem?.showInSidebar).toBe(false);
    expect(adminCmds).toContain('/admin/ocr-settings');
    expect(financeCmds).not.toContain('/admin/ocr-settings');
    expect(kasirCmds).not.toContain('/admin/ocr-settings');
  });

  it('restricts /admin/setup strictly to admin inside settings section', () => {
    const adminCmds = getFilteredCommands(adminPerms).map((c) => c.href);
    const financeCmds = getFilteredCommands(financePerms).map((c) => c.href);
    const kasirCmds = getFilteredCommands(kasirPerms).map((c) => c.href);
    const gudangCmds = getFilteredCommands(staffGudangPerms).map((c) => c.href);
    const setupItem = APP_NAVIGATION_ITEMS.find((i) => i.href === '/admin/setup');

    expect(setupItem).toBeDefined();
    expect(setupItem?.section).toBe('settings');
    expect(setupItem?.showInSidebar).toBe(false);
    expect(setupItem?.tabGroup).toBe('pengaturan');
    expect(adminCmds).toContain('/admin/setup');
    expect(financeCmds).not.toContain('/admin/setup');
    expect(kasirCmds).not.toContain('/admin/setup');
    expect(gudangCmds).not.toContain('/admin/setup');
    expect(getActiveSectionByPathname('/admin/setup')).toBe('settings');
  });

  it('hides ModuleTabs on detail pages and shows role-appropriate tabs on list pages', () => {
    expect(getModuleTabsByPathname('/inventory/stock-opname/123', adminPerms)).toBeNull();
    expect(getModuleTabsByPathname('/admin/payroll/gaji/emp-1', adminPerms)).toBeNull();
    expect(getModuleTabsByPathname('/inventory/stock-opname', staffGudangPerms)).toBeNull();
    expect(getModuleTabsByPathname('/inventory/stock-opname', adminPerms)?.tabs.map((t) => t.href)).toEqual(
      ['/inventory/stock-opname', '/inventory/reports/difference'],
    );
  });

  it('separates Inquiry Supplier from Pembelian Stok as its own sidebar item without ModuleTabs', () => {
    const operasionalHrefs = getSidebarItemsForSection('operasional', adminPerms).map((i) => i.href);
    expect(operasionalHrefs).toContain('/purchasing');
    expect(operasionalHrefs).toContain('/inquiry');

    expect(getModuleTabsByPathname('/purchasing', adminPerms)).toBeNull();
    expect(getModuleTabsByPathname('/inquiry', adminPerms)).toBeNull();

    const purchasingItem = APP_NAVIGATION_ITEMS.find((i) => i.id === 'nav-purchasing')!;
    const inquiryItem = APP_NAVIGATION_ITEMS.find((i) => i.id === 'nav-purchasing-inquiry')!;

    expect(isSidebarItemActive(purchasingItem, '/purchasing')).toBe(true);
    expect(isSidebarItemActive(purchasingItem, '/inquiry')).toBe(false);
    expect(isSidebarItemActive(purchasingItem, '/inquiry/abc-123')).toBe(false);

    expect(isSidebarItemActive(inquiryItem, '/inquiry')).toBe(true);
    expect(isSidebarItemActive(inquiryItem, '/inquiry/abc-123')).toBe(true);
    expect(isSidebarItemActive(inquiryItem, '/purchasing')).toBe(false);

    expect(getActiveSectionByPathname('/inquiry')).toBe('operasional');
    expect(getActiveSectionByPathname('/inquiry/abc-123')).toBe('operasional');
  });
});
