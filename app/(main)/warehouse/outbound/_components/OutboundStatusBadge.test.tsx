import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import {
  getOutboundTipeLabel,
  getOutboundStatusLabel,
  renderOutboundTipeBadge,
  renderOutboundStatusBadge,
} from './OutboundStatusBadge';

describe('OutboundStatusBadge', () => {
  it('maps enum tipe to human-readable Indonesian labels', () => {
    expect(getOutboundTipeLabel('RUSAK')).toBe('Rusak / Pecah');
    expect(getOutboundTipeLabel('KADALUARSA')).toBe('Kadaluarsa');
    expect(getOutboundTipeLabel('PEMAKAIAN_SENDIRI')).toBe('Pemakaian Internal');
    expect(getOutboundTipeLabel('SAMPEL_PROMOSI')).toBe('Sampel Promosi');
    expect(getOutboundTipeLabel('SELISIH_HILANG')).toBe('Selisih Hilang');
    expect(getOutboundTipeLabel('LAINNYA')).toBe('Lainnya');
  });

  it('maps status to human-readable Indonesian labels', () => {
    expect(getOutboundStatusLabel('DRAFT')).toBe('Menunggu Persetujuan');
    expect(getOutboundStatusLabel('APPROVED')).toBe('Disetujui');
    expect(getOutboundStatusLabel('REJECTED')).toBe('Ditolak');
  });

  it('renders tipe and status badges with text labels', () => {
    render(
      <div>
        {renderOutboundTipeBadge('KADALUARSA')}
        {renderOutboundStatusBadge('DRAFT')}
      </div>,
    );

    expect(screen.getByText('Kadaluarsa')).toBeInTheDocument();
    expect(screen.getByText('Menunggu Persetujuan')).toBeInTheDocument();
  });
});
