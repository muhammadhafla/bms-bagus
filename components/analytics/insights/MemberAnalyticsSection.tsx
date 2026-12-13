'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi } from '@/lib/api/analytics';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { ReportState } from '@/components/analytics/ReportState';
import {
  IconUsers,
  IconRepeat,
  IconReceipt,
  IconDiscount2,
  IconExternalLink,
} from '@tabler/icons-react';

interface MemberAnalyticsSectionProps {
  startDate: string;
  endDate: string;
  gudangId?: string;
}

export function MemberAnalyticsSection({
  startDate,
  endDate,
  gudangId,
}: MemberAnalyticsSectionProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.analytics.members(startDate, endDate, gudangId),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getMembersAnalytics(
          startDate || undefined,
          endDate || undefined,
          gudangId || undefined,
        ),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const s = data?.summary;
  const byTier = data?.by_tier || [];
  const topMembers = data?.top_members || [];
  const totalTx = (s?.member_tx || 0) + (s?.non_member_tx || 0);

  return (
    <ReportState
      loading={isLoading}
      error={error ? (error as Error).message : null}
      isEmpty={!isLoading && totalTx === 0}
      emptyIcon={<IconUsers className="h-16 w-16" />}
      emptyTitle="Belum ada data transaksi"
    >
      <div className="space-y-4">
        {/* KPI Comparison Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconUsers size={16} className="text-brand-600" />
              <span>Kontribusi Omzet Member</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
              {(s?.member_share_pct || 0).toFixed(1)}%
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              {formatCurrency(s?.member_sales || 0)} ({s?.member_tx || 0} trx) vs Non-Member{' '}
              {formatCurrency(s?.non_member_sales || 0)}
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconReceipt size={16} className="text-emerald-600" />
              <span>ATV Member vs Non-Member</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-emerald-600 tabular-nums md:text-2xl dark:text-emerald-400">
              {formatCurrency(s?.member_atv || 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              Non-Member: {formatCurrency(s?.non_member_atv || 0)}
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconRepeat size={16} className="text-purple-600" />
              <span>Repeat Rate Member</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
              {(s?.repeat_rate_pct || 0).toFixed(1)}%
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              {s?.repeat_members_count || 0} belanja &ge;2x dari {s?.active_members_count || 0}{' '}
              member aktif
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconDiscount2 size={16} className="text-amber-600" />
              <span>Diskon &amp; Poin Member</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
              {formatCurrency(s?.total_member_discount || 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              Poin didapat: {(s?.points_earned || 0).toLocaleString('id-ID')} &bull; Ditukar:{' '}
              {(s?.points_redeemed || 0).toLocaleString('id-ID')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Tier Breakdown */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                Performa per Tier Member
              </h3>
              <Link
                href="/members/tiers"
                className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
              >
                Kelola Tier <IconExternalLink size={13} />
              </Link>
            </div>
            {byTier.length === 0 ? (
              <div className="flex h-36 items-center justify-center text-sm text-neutral-500">
                Belum ada transaksi member pada periode ini
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs md:text-sm">
                  <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase dark:bg-neutral-800/60 dark:text-neutral-400">
                    <tr>
                      <th className="px-3 py-2">Tier</th>
                      <th className="px-3 py-2 text-right">Member</th>
                      <th className="px-3 py-2 text-right">Trx</th>
                      <th className="px-3 py-2 text-right">ATV</th>
                      <th className="px-3 py-2 text-right">Total Belanja</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 tabular-nums dark:divide-neutral-800">
                    {byTier.map((t) => (
                      <tr key={t.tier_name}>
                        <td className="px-3 py-2.5 font-semibold text-neutral-900 dark:text-white">
                          {t.tier_name}
                        </td>
                        <td className="px-3 py-2.5 text-right">{t.member_count}</td>
                        <td className="px-3 py-2.5 text-right">{t.tx_count}</td>
                        <td className="px-3 py-2.5 text-right">{formatCurrency(t.atv)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(t.total_sales)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Top 10 Members */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                Top 10 Member Periode Ini
              </h3>
              <Link
                href="/members"
                className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
              >
                Daftar Member <IconExternalLink size={13} />
              </Link>
            </div>
            {topMembers.length === 0 ? (
              <div className="flex h-36 items-center justify-center text-sm text-neutral-500">
                Belum ada transaksi member pada periode ini
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs md:text-sm">
                  <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase dark:bg-neutral-800/60 dark:text-neutral-400">
                    <tr>
                      <th className="px-3 py-2">Nama Member</th>
                      <th className="px-3 py-2">Tier</th>
                      <th className="px-3 py-2 text-right">Trx</th>
                      <th className="px-3 py-2 text-right">Poin</th>
                      <th className="px-3 py-2 text-right">Total Belanja</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 tabular-nums dark:divide-neutral-800">
                    {topMembers.map((m) => (
                      <tr key={m.member_id}>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-neutral-900 dark:text-white">
                            {m.name}
                          </div>
                          <div className="text-[11px] text-neutral-500">{m.whatsapp_number}</div>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-neutral-600 dark:text-neutral-300">
                          {m.tier_name}
                        </td>
                        <td className="px-3 py-2.5 text-right">{m.tx_count}</td>
                        <td className="px-3 py-2.5 text-right">{m.points.toLocaleString('id-ID')}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-neutral-900 dark:text-white">
                          {formatCurrency(m.total_sales)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </ReportState>
  );
}
