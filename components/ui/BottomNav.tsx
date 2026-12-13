'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useHaptic } from '@/hooks/useHaptic';
import { useIsAdmin } from '@/lib/auth';
import {
  IconHome,
  IconPackage,
  IconShoppingCart,
  IconClipboardCheck,
  IconHistory,
  IconUser,
  IconPrinter,
} from '@tabler/icons-react';

export default function BottomNav() {
  const pathname = usePathname();
  const isAdminUser = useIsAdmin();
  const haptic = useHaptic();

  // Hide BottomNav on specific pages that have their own bottom action areas or need full screen
  const isPurchasing = pathname === '/purchasing';
  const isCetakLabel = pathname.startsWith('/bulk-print');
  const isOpnameDetail =
    pathname.startsWith('/inventory/stock-opname/') && pathname !== '/inventory/stock-opname';
  const isPromoEditor = pathname.startsWith('/inventory/promo/') && pathname !== '/inventory/promo';
  const isHelp = pathname.startsWith('/help');

  if (isPurchasing || isCetakLabel || isOpnameDetail || isPromoEditor || isHelp) {
    return null;
  }

  const navItems = [
    {
      href: '/dashboard',
      icon: IconHome,
      title: 'Beranda',
    },
    {
      href: '/inventory',
      icon: IconPackage,
      title: 'Katalog',
    },
    // Admin gets Pembelian, Staff gets Cetak Label
    ...(isAdminUser
      ? [
          {
            href: '/purchasing',
            icon: IconShoppingCart,
            title: 'Pembelian',
          },
        ]
      : [
          {
            href: '/bulk-print',
            icon: IconPrinter,
            title: 'Cetak Label',
          },
        ]),
    {
      href: '/transactions/history',
      icon: IconHistory,
      title: 'Riwayat',
    },
    {
      href: '/profile',
      icon: IconUser,
      title: 'Akun',
    },
  ];

  return (
    <nav className="fixed right-0 bottom-0 left-0 z-50 transform-gpu will-change-transform translate-z-0 [-webkit-backface-visibility:hidden] [backface-visibility:hidden] border-t border-neutral-300/70 bg-neutral-200/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_-5px_rgba(0,0,0,0.08)] backdrop-blur-md lg:hidden print:hidden dark:border-neutral-800 dark:bg-neutral-950/98 dark:shadow-none">
      <div className="flex h-16 items-center justify-around px-2">
        {navItems.map((item) => {
          // Strict match for dashboard, prefix match for others
          const isActive =
            item.href === '/dashboard'
              ? pathname === '/dashboard'
              : pathname === item.href || pathname.startsWith(item.href + '/');

          const Icon = item.icon;

          return (
            <Link
              key={item.title}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                haptic.light();
              }}
              className={`flex h-full w-full flex-col items-center justify-center space-y-1 transition-transform select-none active:scale-95 ${
                isActive
                  ? 'text-brand-600 dark:text-brand-400'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              <Icon className={`h-6 w-6 ${isActive ? 'stroke-[2.5px]' : 'stroke-2'}`} />
              <span className={`text-[10px] ${isActive ? 'font-semibold' : 'font-medium'}`}>
                {item.title}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
