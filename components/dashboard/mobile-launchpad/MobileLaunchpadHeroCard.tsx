'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { IconClock, IconReceipt, IconWallet } from '@tabler/icons-react';
import type { DashboardStats } from '@/lib/api';

const HERO_SLIDE_THEMES = [
  {
    key: 'sales',
    gradientClass: 'bg-gradient-to-br from-brand-400 via-brand-600 to-brand-900',
    shadowClass: 'shadow-brand-600/25',
    orbTopClass: 'bg-amber-300/25',
    orbBottomClass: 'bg-brand-950/45',
    subtitleClass: 'text-brand-100',
    WatermarkIcon: IconReceipt,
  },
  {
    key: 'shift',
    gradientClass: 'bg-gradient-to-br from-amber-500 via-amber-700 to-amber-950',
    shadowClass: 'shadow-amber-700/25',
    orbTopClass: 'bg-yellow-200/25',
    orbBottomClass: 'bg-amber-950/50',
    subtitleClass: 'text-amber-100',
    WatermarkIcon: IconClock,
  },
  {
    key: 'cash',
    gradientClass: 'bg-gradient-to-br from-teal-500 via-teal-700 to-teal-950',
    shadowClass: 'shadow-teal-700/25',
    orbTopClass: 'bg-teal-200/20',
    orbBottomClass: 'bg-teal-950/50',
    subtitleClass: 'text-teal-100',
    WatermarkIcon: IconWallet,
  },
] as const;

const SLIDE_DOT_LABELS = [
  'Slide Penjualan hari ini',
  'Slide Kas Shift Berjalan',
  'Slide Saldo Kas Toko',
] as const;

export interface MobileLaunchpadHeroCardProps {
  firstName: string;
  initialChar: string;
  avatarUrl?: string | null;
  todayStr: string;
  isLoading: boolean;
  stats?: DashboardStats | null;
  kasBalance: number;
  activeShiftCount: number;
  totalActiveShiftBalance: number;
  onOpenShiftModal: () => void;
}

export function MobileLaunchpadHeroCard({
  firstName,
  initialChar,
  avatarUrl,
  todayStr,
  isLoading,
  stats,
  kasBalance,
  activeShiftCount,
  totalActiveShiftBalance,
  onOpenShiftModal,
}: MobileLaunchpadHeroCardProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const activeCardIndexRef = useRef(0);

  useEffect(() => {
    activeCardIndexRef.current = activeCardIndex;
  }, [activeCardIndex]);

  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    scrollLeft: number;
    isInsideScroll: boolean;
  } | null>(null);

  const handleScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollLeft, clientWidth } = scrollContainerRef.current;
    if (clientWidth > 0) {
      const index = Math.min(2, Math.max(0, Math.round(scrollLeft / clientWidth)));
      if (index !== activeCardIndex) {
        setActiveCardIndex(index);
      }
    }
  };

  const scrollToSlide = (index: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const clampedIndex = Math.min(2, Math.max(0, index));
    container.scrollTo({
      left: clampedIndex * container.clientWidth,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    const cardEl = cardRef.current;
    if (!cardEl) return;

    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      const isInsideScroll = !!scrollContainerRef.current?.contains(e.target as Node);
      touchStartRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: Date.now(),
        scrollLeft: scrollContainerRef.current?.scrollLeft || 0,
        isInsideScroll,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      e.stopPropagation();
      if (!touchStartRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - touchStartRef.current.x;
      const dy = touch.clientY - touchStartRef.current.y;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (dy > 0 && absY > absX) {
        if (e.cancelable) e.preventDefault();
        return;
      }

      if (!touchStartRef.current.isInsideScroll && scrollContainerRef.current) {
        if (absX > absY && absX > 6) {
          if (e.cancelable) e.preventDefault();
          scrollContainerRef.current.scrollLeft = touchStartRef.current.scrollLeft - dx;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      e.stopPropagation();
      if (!touchStartRef.current) return;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - touchStartRef.current.x;
      const dy = touch.clientY - touchStartRef.current.y;
      const dt = Date.now() - touchStartRef.current.time;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (!touchStartRef.current.isInsideScroll && scrollContainerRef.current) {
        if (absX > absY && (absX > 40 || (absX > 20 && dt < 300))) {
          scrollToSlide(
            dx < 0
              ? Math.min(2, activeCardIndexRef.current + 1)
              : Math.max(0, activeCardIndexRef.current - 1),
          );
        } else if (absX > 10) {
          scrollToSlide(activeCardIndexRef.current);
        }
      }
      touchStartRef.current = null;
    };

    const stopPropagation = (e: Event) => {
      e.stopPropagation();
    };

    cardEl.addEventListener('touchstart', onTouchStart, { passive: true });
    cardEl.addEventListener('touchmove', onTouchMove, { passive: false });
    cardEl.addEventListener('touchend', onTouchEnd, { passive: true });
    cardEl.addEventListener('touchcancel', onTouchEnd, { passive: true });
    cardEl.addEventListener('pointerdown', stopPropagation);
    cardEl.addEventListener('pointermove', stopPropagation);
    cardEl.addEventListener('pointerup', stopPropagation);
    cardEl.addEventListener('mousedown', stopPropagation);

    return () => {
      cardEl.removeEventListener('touchstart', onTouchStart);
      cardEl.removeEventListener('touchmove', onTouchMove);
      cardEl.removeEventListener('touchend', onTouchEnd);
      cardEl.removeEventListener('touchcancel', onTouchEnd);
      cardEl.removeEventListener('pointerdown', stopPropagation);
      cardEl.removeEventListener('pointermove', stopPropagation);
      cardEl.removeEventListener('pointerup', stopPropagation);
      cardEl.removeEventListener('mousedown', stopPropagation);
    };
  }, []);

  const activeHeroTheme = HERO_SLIDE_THEMES[activeCardIndex] || HERO_SLIDE_THEMES[0];

  return (
    <div
      ref={cardRef}
      className={`relative mb-6 touch-pan-x overflow-clip rounded-2xl p-4 text-white shadow-xl ring-1 ring-white/20 transition-shadow duration-500 select-none ring-inset overscroll-contain ${activeHeroTheme.shadowClass}`}
    >
      {/* Dynamic Per-Slide Background Layers */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-clip rounded-2xl"
      >
        {HERO_SLIDE_THEMES.map((theme, idx) => {
          const Watermark = theme.WatermarkIcon;
          const isActive = activeCardIndex === idx;
          return (
            <div
              key={theme.key}
              className={`absolute inset-0 transition-opacity duration-500 ${theme.gradientClass} ${
                isActive ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div
                className={`absolute -top-10 -right-10 h-36 w-36 rounded-full blur-2xl ${theme.orbTopClass}`}
              />
              <div
                className={`absolute -bottom-12 -left-8 h-36 w-36 rounded-full blur-2xl ${theme.orbBottomClass}`}
              />
              <Watermark
                stroke={1.25}
                className="absolute -right-3 bottom-1 h-24 w-24 text-white/[0.11]"
              />
            </div>
          );
        })}
      </div>

      <div className="relative z-10">
        <Link
          href="/profile"
          className="mb-3 flex items-center justify-between rounded-lg transition-opacity focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none active:opacity-70"
        >
          <div>
            <h1 className="text-xl leading-tight font-bold text-white">Halo, {firstName} 👋</h1>
            <p className={`text-xs transition-colors duration-300 ${activeHeroTheme.subtitleClass}`}>
              {todayStr}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {avatarUrl ? (
              <div className="relative h-9 w-9 overflow-hidden rounded-full border-2 border-white/25 shadow-sm">
                <Image src={avatarUrl} alt="Avatar" fill sizes="36px" className="object-cover" />
              </div>
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/20 text-sm font-bold text-white backdrop-blur-sm">
                {initialChar}
              </div>
            )}
          </div>
        </Link>

        {/* Slidable Content Area */}
        <div className="border-t border-white/15 pt-3">
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="hide-scrollbar no-scrollbar flex w-full touch-pan-x snap-x snap-mandatory overflow-x-auto scroll-smooth overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            <Link
              href="/transactions/history"
              className="flex w-full min-w-full shrink-0 snap-center flex-col gap-0.5 rounded-lg transition-opacity focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none active:opacity-70"
            >
              <div className="flex flex-wrap items-end gap-2 sm:flex-nowrap sm:gap-3">
                <p className="text-xl leading-none font-black tracking-tighter whitespace-nowrap text-white tabular-nums drop-shadow-sm min-[380px]:text-2xl sm:text-[2rem]">
                  {isLoading
                    ? '...'
                    : `Rp\u00A0${(stats?.todaySales || 0).toLocaleString('id-ID')}`}
                </p>
                {stats && stats.todaySales > 0 && (
                  <span className="mb-0.5 shrink-0 rounded-full border border-white/15 bg-white/20 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white backdrop-blur-sm sm:mb-1">
                    +{stats.todayTransactions || 0} Trx
                  </span>
                )}
              </div>
              <p className={`text-sm font-medium ${HERO_SLIDE_THEMES[0].subtitleClass}`}>
                Penjualan hari ini
              </p>
            </Link>

            <button
              type="button"
              onClick={onOpenShiftModal}
              className="flex w-full min-w-full shrink-0 cursor-pointer snap-center flex-col gap-0.5 rounded-lg text-left transition-opacity focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none active:opacity-70"
            >
              <div className="flex flex-wrap items-end gap-2 sm:flex-nowrap sm:gap-3">
                <p className="text-xl leading-none font-black tracking-tighter whitespace-nowrap text-white tabular-nums drop-shadow-sm min-[380px]:text-2xl sm:text-[2rem]">
                  {isLoading
                    ? '...'
                    : `Rp\u00A0${totalActiveShiftBalance.toLocaleString('id-ID')}`}
                </p>
                <span className="mb-0.5 shrink-0 rounded-full border border-white/15 bg-white/20 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white backdrop-blur-sm sm:mb-1">
                  {activeShiftCount} Kasir Aktif
                </span>
              </div>
              <p className={`text-sm font-medium ${HERO_SLIDE_THEMES[1].subtitleClass}`}>
                Kas Shift Berjalan (Klik rincian)
              </p>
            </button>

            <Link
              href="/finance/cash-flow"
              className="flex w-full min-w-full shrink-0 snap-center flex-col gap-0.5 rounded-lg transition-opacity focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none active:opacity-70"
            >
              <div className="flex flex-wrap items-end gap-2 sm:flex-nowrap sm:gap-3">
                <p className="text-xl leading-none font-black tracking-tighter whitespace-nowrap text-white tabular-nums drop-shadow-sm min-[380px]:text-2xl sm:text-[2rem]">
                  {isLoading ? '...' : `Rp\u00A0${(kasBalance || 0).toLocaleString('id-ID')}`}
                </p>
                <span className="mb-0.5 shrink-0 rounded-full border border-white/15 bg-white/20 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white backdrop-blur-sm sm:mb-1">
                  Kas Global
                </span>
              </div>
              <p className={`text-sm font-medium ${HERO_SLIDE_THEMES[2].subtitleClass}`}>
                Saldo Kas Toko
              </p>
            </Link>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-center gap-1.5">
          {SLIDE_DOT_LABELS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => scrollToSlide(idx)}
              aria-label={label}
              className={`h-1.5 rounded-full transition-all duration-300 focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none ${
                activeCardIndex === idx ? 'w-5 bg-white' : 'w-1.5 bg-white/35 hover:bg-white/55'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
