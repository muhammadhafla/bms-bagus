'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore, useIsAdmin } from '@/lib/auth';
import {
  RolePermissions,
  getModuleTabsByPathname,
} from '@/lib/constants/navigation';

export function ModuleTabs() {
  const pathname = usePathname();
  const { hasRole, hasAnyRole } = useAuthStore(
    useShallow((state) => ({
      hasRole: state.hasRole,
      hasAnyRole: state.hasAnyRole,
    })),
  );

  const isAdminUser = useIsAdmin();
  const isFinanceUser = hasRole('finance') || isAdminUser;
  const isWarehouseUser = hasAnyRole(['kepala_cabang', 'staff_gudang', 'admin']);
  const isKepalaCabang = hasRole('kepala_cabang') || isAdminUser;
  const isKepalaGudang = isKepalaCabang;
  const isKasir = hasRole('kasir') || isAdminUser;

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

  const tabData = useMemo(
    () => getModuleTabsByPathname(pathname || '', perms),
    [pathname, perms],
  );

  if (!tabData) return null;

  return (
    <div className="mb-4 hidden flex-shrink-0 lg:block print:hidden">
      <nav
        aria-label="Navigasi sub-modul"
        className="custom-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-neutral-200/70 bg-neutral-100/90 p-1 dark:border-neutral-800 dark:bg-neutral-800/70"
      >
        {tabData.tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.href === tabData.activeTabHref;
          const label = tab.tabLabel || tab.title;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={`focus-visible:ring-brand-500 inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:ring-2 focus-visible:outline-none sm:text-sm ${
                isActive
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-600 hover:bg-white/60 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-700/50 dark:hover:text-neutral-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" stroke={1.75} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
