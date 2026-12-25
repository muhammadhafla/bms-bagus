import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { PurchaseHistoryTrendChart } from './PurchaseHistoryTrendChart';
import type { PurchaseHistoryChartPoint } from '@/lib/api/inventory';

vi.mock('@/components/analytics/AnalyticsResponsiveContainer', () => ({
  AnalyticsResponsiveContainer: ({ children }: { children: React.ReactElement }) => (
    <div data-testid="chart-container">{children}</div>
  ),
}));

const samplePoints: PurchaseHistoryChartPoint[] = [
  {
    id: 'p1',
    tanggal: '2026-04-30',
    label: '30 Apr',
    harga_final: 9916,
    qty: 12,
    supplier_nama: 'BERLIN',
    nomor_nota: null,
  },
  {
    id: 'p2',
    tanggal: '2026-12-23',
    label: '23 Des',
    harga_final: 11250,
    qty: 12,
    supplier_nama: 'TAN Pekalongan',
    nomor_nota: '011-012',
  },
];

describe('PurchaseHistoryTrendChart', () => {
  it('returns null when fewer than 2 points are provided', () => {
    const { container: empty } = render(<PurchaseHistoryTrendChart points={[]} minPrice={null} />);
    expect(empty.firstChild).toBeNull();

    const { container: single } = render(
      <PurchaseHistoryTrendChart points={[samplePoints[0]]} minPrice={null} />,
    );
    expect(single.firstChild).toBeNull();
  });

  it('renders trend chart figure when 2 or more points are provided', () => {
    render(<PurchaseHistoryTrendChart points={samplePoints} minPrice={9916} />);
    expect(screen.getByRole('figure', { name: 'Grafik tren harga beli' })).toBeInTheDocument();
    expect(screen.getByText('Tren Harga Beli')).toBeInTheDocument();
    expect(screen.getByText('2 titik')).toBeInTheDocument();
    expect(screen.getByText('Termurah')).toBeInTheDocument();
  });
});
