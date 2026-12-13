'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui';
import { downloadAnalyticsCsv } from '@/lib/api/reports';
import { toast } from 'sonner';
import {
  IconBuildingStore,
  IconUsers,
  IconTag,
  IconTruck,
  IconDownload,
} from '@tabler/icons-react';
import { BranchLeaderboardSection } from '@/components/analytics/insights/BranchLeaderboardSection';
import { MemberAnalyticsSection } from '@/components/analytics/insights/MemberAnalyticsSection';
import { PromoAnalyticsSection } from '@/components/analytics/insights/PromoAnalyticsSection';
import { SupplierAnalyticsSection } from '@/components/analytics/insights/SupplierAnalyticsSection';

export type InsightSubTab = 'branches' | 'members' | 'promos' | 'suppliers';

interface BusinessInsightsTabProps {
  subTab: InsightSubTab;
  onChangeSubTab: (sub: InsightSubTab) => void;
  startDate: string;
  endDate: string;
  gudangId?: string;
  onFocusBranch: (gudangId: string) => void;
}

export function BusinessInsightsTab({
  subTab,
  onChangeSubTab,
  startDate,
  endDate,
  gudangId,
  onFocusBranch,
}: BusinessInsightsTabProps) {
  const [isExporting, setIsExporting] = useState(false);

  const subTabs: { id: InsightSubTab; label: string; icon: React.ReactNode }[] = [
    { id: 'branches', label: 'Cabang', icon: <IconBuildingStore size={15} /> },
    { id: 'members', label: 'Member', icon: <IconUsers size={15} /> },
    { id: 'promos', label: 'Promo', icon: <IconTag size={15} /> },
    { id: 'suppliers', label: 'Supplier', icon: <IconTruck size={15} /> },
  ];

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const { truncated } = await downloadAnalyticsCsv({
        type: subTab,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        gudangId: subTab === 'branches' ? undefined : gudangId || undefined,
      });
      if (truncated) {
        toast.warning('Ekspor dibatasi maksimal 50.000 baris.');
      } else {
        toast.success('CSV Insight Bisnis berhasil diunduh');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Gagal mengekspor data CSV');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-3 sm:flex-row sm:items-center dark:border-neutral-800 dark:bg-neutral-900">
        <div
          role="tablist"
          aria-label="Sub-tab Insight Bisnis"
          className="flex flex-wrap gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800"
        >
          {subTabs.map((item) => {
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all md:text-sm ${
                  active
                    ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleExportCsv}
          disabled={isExporting}
          className="h-9 w-auto shrink-0 self-end sm:self-auto"
        >
          <IconDownload size={17} />
          <span>{isExporting ? 'Mengekspor...' : 'Export CSV'}</span>
        </Button>
      </div>

      {subTab === 'branches' && (
        <BranchLeaderboardSection
          startDate={startDate}
          endDate={endDate}
          onFocusBranch={onFocusBranch}
        />
      )}
      {subTab === 'members' && (
        <MemberAnalyticsSection
          startDate={startDate}
          endDate={endDate}
          gudangId={gudangId}
        />
      )}
      {subTab === 'promos' && (
        <PromoAnalyticsSection
          startDate={startDate}
          endDate={endDate}
          gudangId={gudangId}
        />
      )}
      {subTab === 'suppliers' && (
        <SupplierAnalyticsSection
          startDate={startDate}
          endDate={endDate}
          gudangId={gudangId}
        />
      )}
    </div>
  );
}
