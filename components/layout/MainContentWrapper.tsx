'use client';

import React, { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useSidebarContext } from './SidebarProvider';
import { usePwaUpdate } from '@/hooks/usePwaUpdate';
import { InstallBanner } from '@/components/ui/InstallBanner';
import BottomNav from '@/components/ui/BottomNav';
import { TopLayerToaster } from '@/components/ui/TopLayerToaster';
import { PosAuthRealtimeListener } from './PosAuthRealtimeListener';
import { CommandPalette } from '@/components/ui/CommandPalette';
import { ModuleTabs } from './ModuleTabs';
import { FloatingOnboardingChecklist } from './FloatingOnboardingChecklist';
import { clearOverlaysOnRouteChange } from '@/lib/navigation/overlayBackManager';
import { recordInternalNavigation } from '@/lib/navigation/safeBack';

export function MainContentWrapper({ children }: { children: React.ReactNode }) {
  const { contentMargin } = useSidebarContext();
  const pathname = usePathname();
  const isHelp = pathname?.startsWith('/help');

  // Silently manage PWA Service Worker background updates without disrupting active users
  usePwaUpdate();

  // Keep LIFO overlay guard and safeBack tracker synced with App Router navigation
  useEffect(() => {
    if (!pathname) return;
    clearOverlaysOnRouteChange(pathname);
    recordInternalNavigation(pathname);
  }, [pathname]);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[200] focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-white"
      >
        Lewati ke konten utama
      </a>

      {/* Main Content */}
      <div
        className={`flex min-w-0 flex-1 flex-col transition-all duration-200 print:ml-0 print:p-0 ${isHelp ? 'ml-0 p-0' : `${contentMargin} p-0 lg:p-3`}`}
      >
        {/* Page content */}
        {isHelp ? (
          <main
            id="main-content"
            tabIndex={-1}
            className="relative flex-1 overflow-auto bg-neutral-50 p-0 shadow-none dark:bg-neutral-950"
          >
            {children}
          </main>
        ) : (
          <main
            id="main-content"
            tabIndex={-1}
            className="relative flex-1 overflow-x-clip rounded-none border-0 border-neutral-200/50 bg-white p-4 pb-24 shadow-none lg:rounded-[2rem] lg:border lg:p-6 lg:pb-6 lg:shadow-sm print:border-0 print:p-0 print:shadow-none dark:border-neutral-800/50 dark:bg-neutral-900"
          >
            <InstallBanner />
            <ModuleTabs />
            {children}
          </main>
        )}
      </div>

      {/* Bottom Navigation for Mobile */}
      <BottomNav />
      {/* Global Toaster (top-layer aware above native dialogs) */}
      <TopLayerToaster />
      {/* Realtime POS Authorization Listener */}
      <PosAuthRealtimeListener />
      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette />
      {/* Persistent Floating Onboarding Checklist (Admin only, auto-hidden when ready) */}
      <FloatingOnboardingChecklist />
    </>
  );
}
