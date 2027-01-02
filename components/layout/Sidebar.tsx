'use client';

import React, { useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore, useIsAdmin, useHasRole, useHasAnyRole } from '@/lib/auth';
import { posAuthApi } from '@/lib/api/pos-auth';
import { ConfirmDialog } from '@/components/ui';
import { useDarkMode } from '@/components/DarkModeProvider';
import Tooltip from '@/components/ui/Tooltip';
import {
  IconUsers,
  IconLogout,
  IconSun,
  IconMoon,
  IconDotsVertical,
  IconMenu2,
  IconChevronRight,
  IconHelpCircle,
} from '@tabler/icons-react';

import { useSidebarContext } from './SidebarProvider';
import { CommandPaletteTrigger } from '@/components/ui/CommandPalette';
import {
  NavSection,
  RolePermissions,
  getSidebarItemsForSection,
  isSidebarItemActive,
  getActiveSectionByPathname,
} from '@/lib/constants/navigation';

type CollapsibleSectionKey = 'operasional' | 'inventory' | 'finance' | 'settings';

const SIDEBAR_GROUPS: Array<{ key: CollapsibleSectionKey; label: string }> = [
  { key: 'operasional', label: 'Operasional' },
  { key: 'inventory', label: 'Produk & Gudang' },
  { key: 'finance', label: 'Keuangan & SDM' },
  { key: 'settings', label: 'Relasi & Pengaturan' },
];

interface SidebarLinkProps {
  href: string;
  title: string;
  icon: React.ElementType;
  isActive: boolean;
  sidebarCollapsed: boolean;
  badge?: number | string;
}

function SidebarLink({
  href,
  title,
  icon: Icon,
  isActive,
  sidebarCollapsed,
  badge,
}: SidebarLinkProps) {
  const link = (
    <Link
      href={href}
      aria-current={isActive ? 'page' : undefined}
      className={`focus-visible:ring-brand-500 relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all focus-visible:ring-2 focus-visible:outline-none ${
        sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
      } ${
        isActive
          ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/50 dark:text-brand-300 font-semibold'
          : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'
      }`}
    >
      <div className="relative flex-shrink-0">
        <Icon className="h-4 w-4" stroke={1.75} />
        {badge && sidebarCollapsed && (
          <span className="absolute -top-1.5 -right-1.5 hidden h-2 w-2 animate-ping rounded-full bg-amber-500 lg:block" />
        )}
      </div>
      <span className={`flex-1 truncate transition-all ${sidebarCollapsed ? 'lg:hidden' : 'lg:block'}`}>
        {title}
      </span>
      {badge ? (
        <span
          className={`inline-flex animate-pulse items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm ${
            sidebarCollapsed ? 'lg:hidden' : ''
          }`}
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );

  if (sidebarCollapsed) {
    return (
      <Tooltip
        content={badge ? `${title} (${badge})` : title}
        position="right"
        usePortal
        className="block w-full"
      >
        {link}
      </Tooltip>
    );
  }

  return link;
}

const formatRolesLabel = (roles?: string[]) => {
  if (!roles || roles.length === 0) return 'Staff';
  if (roles.includes('admin')) return 'Admin';
  const roleNameMap: Record<string, string> = {
    kepala_cabang: 'Kepala Cabang',
    kepala_gudang: 'Kepala Cabang',
    staff_gudang: 'Staf Gudang',
    kasir: 'Kasir',
    finance: 'Finance',
    staff: 'Staff',
  };
  return roles.map((r) => roleNameMap[r] || r).join(', ');
};

export function Sidebar() {
  const { user, profile, initialized, signOut } = useAuthStore(
    useShallow((state) => ({
      user: state.user,
      profile: state.profile,
      initialized: state.initialized,
      signOut: state.signOut,
    })),
  );
  const isAdminUser = useIsAdmin();
  const isFinanceRole = useHasRole('finance');
  const isWarehouseUser = useHasAnyRole(['kepala_cabang', 'staff_gudang', 'admin']);
  const isKepalaCabangRole = useHasRole('kepala_cabang');
  const isKasirRole = useHasRole('kasir');
  const isFinanceUser = isFinanceRole || isAdminUser;
  const isKepalaCabang = isKepalaCabangRole || isAdminUser;
  const isKepalaGudang = isKepalaCabang;
  const isKasir = isKasirRole || isAdminUser;

  const perms: RolePermissions = useMemo(
    () => ({
      isAdminUser,
      isFinanceUser,
      isWarehouseUser,
      isKepalaGudang,
      isKasir,
    }),
    [isAdminUser, isFinanceUser, isWarehouseUser, isKepalaGudang, isKasir],
  );

  const router = useRouter();
  const pathname = usePathname();
  const { theme, toggleTheme } = useDarkMode();
  const {
    sidebarHovered,
    setSidebarHovered,
    userMenuOpen,
    setUserMenuOpen,
    logoutConfirmOpen,
    setLogoutConfirmOpen,
    setIsLoggingOut,
    mobileMenuOpen,
    setMobileMenuOpen,
    operasionalExpanded,
    setOperasionalExpanded,
    inventoryExpanded,
    setInventoryExpanded,
    financeExpanded,
    setFinanceExpanded,
    settingsExpanded,
    setSettingsExpanded,
    autoHideEnabled,
    setAutoHideEnabled,
    isSidebarVisible,
    sidebarWidth,
  } = useSidebarContext();

  // Click-outside handler for userMenuOpen
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const userMenuElement = document.getElementById('user-menu-container');
      if (userMenuElement && !userMenuElement.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    if (userMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [userMenuOpen, setUserMenuOpen]);

  // Auth redirect
  useEffect(() => {
    if (initialized && !user) {
      router.push('/login');
    }
  }, [user, initialized, router]);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname, setMobileMenuOpen]);

  // Auto-expand only the section matching current route (guarded to fire once per section change)
  const activeSection = useMemo(
    () => getActiveSectionByPathname(pathname || ''),
    [pathname],
  );
  const lastAutoExpandedSectionRef = useRef<NavSection | null>(null);

  useEffect(() => {
    if (!activeSection || activeSection === 'dashboard') {
      lastAutoExpandedSectionRef.current = activeSection;
      return;
    }
    if (lastAutoExpandedSectionRef.current === activeSection) return;
    lastAutoExpandedSectionRef.current = activeSection;

    switch (activeSection) {
      case 'operasional':
        setOperasionalExpanded(true);
        break;
      case 'inventory':
        setInventoryExpanded(true);
        break;
      case 'finance':
        setFinanceExpanded(true);
        break;
      case 'settings':
        setSettingsExpanded(true);
        break;
    }
  }, [
    activeSection,
    setOperasionalExpanded,
    setInventoryExpanded,
    setFinanceExpanded,
    setSettingsExpanded,
  ]);

  const canAccessPosAuth = isAdminUser || isKepalaGudang;
  const { data: activePosRequests } = useQuery({
    queryKey: ['pos-auth-active'],
    queryFn: async () => {
      const res = await posAuthApi.getActiveRequests();
      return res.data || [];
    },
    enabled: !!canAccessPosAuth,
  });
  const activePosAuthCount = activePosRequests?.length || 0;

  const dashboardItems = useMemo(
    () => getSidebarItemsForSection('dashboard', perms),
    [perms],
  );

  const groupedItems = useMemo(
    () => ({
      operasional: getSidebarItemsForSection('operasional', perms),
      inventory: getSidebarItemsForSection('inventory', perms),
      finance: getSidebarItemsForSection('finance', perms),
      settings: getSidebarItemsForSection('settings', perms),
    }),
    [perms],
  );

  const expandedState: Record<CollapsibleSectionKey, boolean> = {
    operasional: operasionalExpanded,
    inventory: inventoryExpanded,
    finance: financeExpanded,
    settings: settingsExpanded,
  };

  const toggleGroup = useCallback(
    (key: CollapsibleSectionKey) => {
      switch (key) {
        case 'operasional':
          setOperasionalExpanded((prev: boolean) => !prev);
          break;
        case 'inventory':
          setInventoryExpanded((prev: boolean) => !prev);
          break;
        case 'finance':
          setFinanceExpanded((prev: boolean) => !prev);
          break;
        case 'settings':
          setSettingsExpanded((prev: boolean) => !prev);
          break;
      }
    },
    [setOperasionalExpanded, setInventoryExpanded, setFinanceExpanded, setSettingsExpanded],
  );

  const handleSignOut = useCallback(() => {
    setIsLoggingOut(true);
    setLogoutConfirmOpen(false);
    signOut();
  }, [signOut, setIsLoggingOut, setLogoutConfirmOpen]);

  if (pathname?.startsWith('/help')) {
    return null;
  }

  const isCollapsedDesktop = !isSidebarVisible && !mobileMenuOpen;

  return (
    <>
      <ConfirmDialog
        isOpen={logoutConfirmOpen}
        title="Keluar dari Sistem"
        message="Apakah Anda yakin ingin keluar dari sistem?"
        confirmLabel="Ya, Keluar"
        cancelLabel="Batal"
        onConfirm={handleSignOut}
        onCancel={() => setLogoutConfirmOpen(false)}
        danger
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 transform flex-col overflow-x-hidden transition-all duration-300 ease-in-out print:hidden ${
          mobileMenuOpen
            ? 'translate-x-0 bg-neutral-50 shadow-xl dark:bg-neutral-950'
            : '-translate-x-full lg:translate-x-0'
        } ${sidebarWidth}`}
        aria-label="Sidebar navigation"
        onMouseEnter={() => autoHideEnabled && setSidebarHovered(true)}
        onMouseLeave={() => autoHideEnabled && setSidebarHovered(false)}
      >
        {/* Sidebar Header: Logo + Collapse Toggle */}
        <div
          className={`flex items-center p-4 ${isSidebarVisible ? 'justify-between' : 'justify-center'}`}
        >
          <Link
            href="/"
            className={`flex items-center ${isSidebarVisible ? 'gap-3' : 'gap-0'} ${!isSidebarVisible ? 'lg:justify-center' : ''}`}
          >
            <div
              className={`relative flex items-center justify-center transition-all ${
                !isSidebarVisible && autoHideEnabled ? 'lg:h-6 lg:w-6' : 'h-10 w-10'
              } dark:rounded-xl dark:bg-white`}
            >
              <Image
                src="/images/logo.svg"
                alt="BMS Logo"
                fill
                sizes="(max-width: 1023px) 24px, 40px"
                priority
                className="object-contain dark:p-1.5"
              />
            </div>
          </Link>
          {isSidebarVisible && (
            <button
              onClick={() => setAutoHideEnabled((prev: boolean) => !prev)}
              className={`focus-visible:ring-brand-500 hidden rounded-lg p-2 transition-colors focus-visible:ring-2 focus-visible:outline-none lg:block ${
                autoHideEnabled
                  ? 'bg-brand-100 dark:bg-brand-900 text-brand-600 dark:text-brand-400'
                  : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
              aria-label={autoHideEnabled ? 'Disable auto-hide' : 'Enable auto-hide'}
            >
              {autoHideEnabled ? (
                <IconMenu2 className="h-5 w-5" />
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
              )}
            </button>
          )}
        </div>

        {/* Command Palette Trigger (Desktop only) */}
        <div className="hidden px-3 pb-2 lg:block">
          <CommandPaletteTrigger collapsed={!isSidebarVisible} />
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-3 overflow-x-hidden overflow-y-auto px-3 py-3">
          {/* Utama (Dashboard) */}
          <div className="space-y-1">
            {dashboardItems.map((item) => (
              <SidebarLink
                key={item.href}
                href={item.href}
                title={item.sidebarTitle || item.title}
                icon={item.icon}
                isActive={isSidebarItemActive(item, pathname || '')}
                sidebarCollapsed={!isSidebarVisible}
              />
            ))}
          </div>

          {/* 4 Collapsible Groups (or flat icon sections when collapsed) */}
          {SIDEBAR_GROUPS.map((group) => {
            const items = groupedItems[group.key];
            if (items.length === 0) return null;
            const isExpanded = expandedState[group.key];

            if (isCollapsedDesktop) {
              return (
                <div
                  key={group.key}
                  className="space-y-1 border-t border-neutral-200/60 pt-2 dark:border-neutral-800/60"
                >
                  {items.map((item) => (
                    <SidebarLink
                      key={item.href}
                      href={item.href}
                      title={item.sidebarTitle || item.title}
                      icon={item.icon}
                      isActive={isSidebarItemActive(item, pathname || '')}
                      sidebarCollapsed
                      badge={
                        item.href === '/admin/pos-auth' && activePosAuthCount > 0
                          ? activePosAuthCount
                          : undefined
                      }
                    />
                  ))}
                </div>
              );
            }

            return (
              <div key={group.key} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  className="focus-visible:ring-brand-500 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[10px] font-semibold tracking-wider text-neutral-400 uppercase transition-colors hover:bg-neutral-200/50 focus-visible:ring-2 focus-visible:outline-none dark:text-neutral-500 dark:hover:bg-neutral-800/50"
                  aria-expanded={isExpanded}
                >
                  <span className="flex-1 text-left">{group.label}</span>
                  {isSidebarVisible && (
                    <IconChevronRight
                      className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                    />
                  )}
                </button>
                {isExpanded && (
                  <div className="space-y-1 pl-2">
                    {items.map((item) => (
                      <SidebarLink
                        key={item.href}
                        href={item.href}
                        title={item.sidebarTitle || item.title}
                        icon={item.icon}
                        isActive={isSidebarItemActive(item, pathname || '')}
                        sidebarCollapsed={!isSidebarVisible}
                        badge={
                          item.href === '/admin/pos-auth' && activePosAuthCount > 0
                            ? activePosAuthCount
                            : undefined
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Sidebar Footer: User Dropup Menu */}
        <div id="user-menu-container" className="relative p-3">
          <button
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="focus-visible:ring-brand-500 relative flex w-full items-center gap-3 rounded-lg p-2 transition-all hover:bg-neutral-100 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-neutral-800"
            aria-label="Open user menu"
            aria-expanded={userMenuOpen}
          >
            {profile?.avatar_url ? (
              <div className="relative h-8 w-8 flex-shrink-0 overflow-hidden rounded-full border border-neutral-200 dark:border-neutral-700">
                <Image
                  src={profile.avatar_url}
                  alt="Avatar"
                  fill
                  className="object-cover"
                  sizes="32px"
                />
              </div>
            ) : (
              <div className="bg-brand-500 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white">
                {profile?.nama?.charAt(0)?.toUpperCase() ||
                  user?.email?.charAt(0)?.toUpperCase() ||
                  'U'}
              </div>
            )}
            {isSidebarVisible && (
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {profile?.nama || 'User'}
                </p>
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                  {user?.email}
                </p>
              </div>
            )}
            {isSidebarVisible && <IconDotsVertical className="h-4 w-4 text-neutral-400" />}
          </button>

          {userMenuOpen && (
            <div className="absolute right-2 bottom-full left-2 z-50 mb-2 rounded-lg border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
              <div className="border-b border-neutral-200 px-3 py-2 dark:border-neutral-700">
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {profile?.nama || 'User'}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">{user?.email}</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {formatRolesLabel(profile?.roles)}
                </p>
              </div>

              <Link
                href="/profile"
                onClick={() => setUserMenuOpen(false)}
                className="flex w-full items-center gap-3 px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <IconUsers className="h-4 w-4" />
                <span>Edit Profil</span>
              </Link>

              <Link
                href="/help"
                onClick={() => setUserMenuOpen(false)}
                className="flex w-full items-center gap-3 px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <IconHelpCircle className="text-brand-600 dark:text-brand-400 h-4 w-4" />
                <span>Pusat Bantuan & Role</span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setUserMenuOpen(false);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                {theme === 'dark' ? (
                  <IconSun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <IconMoon className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>

              <button
                onClick={() => {
                  setUserMenuOpen(false);
                  setLogoutConfirmOpen(true);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-neutral-100 dark:text-red-400 dark:hover:bg-neutral-800"
              >
                <IconLogout className="h-4 w-4" />
                <span>Keluar</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
