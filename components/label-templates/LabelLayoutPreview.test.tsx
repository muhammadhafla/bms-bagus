import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LabelLayoutPreview } from './LabelLayoutPreview';
import { TEMPLATE_PRESETS, SAMPLE_DATA_PRESETS } from '@/lib/label-template/schema';

vi.mock('@/lib/label-template/logos', () => ({
  getLabelLogoPublicUrl: (name: string) => `https://example.test/logo/label-logos/${name}`,
}));

describe('LabelLayoutPreview', () => {
  const labelHarga = TEMPLATE_PRESETS[0].content;
  const sample = SAMPLE_DATA_PRESETS[2].item; // stress test

  it('renders thumbnail mode with warning badge on overflow', () => {
    const overflow = {
      ...labelHarga,
      items: [
        { type: 'qrcode' as const, field: 'kode_barcode', x: 23, y: 10, size: 3, ecc: 'M' as const },
      ],
    };
    render(<LabelLayoutPreview content={overflow} samples={[sample]} mode="thumbnail" />);
    expect(screen.getByRole('img', { name: /Preview layout label/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/peringatan/i)).toBeInTheDocument();
  });

  it('renders editor mode with toolbar toggles and keyboard nudge', () => {
    const onNudge = vi.fn();
    render(
      <LabelLayoutPreview
        content={labelHarga}
        samples={[sample]}
        mode="editor"
        selectedIndex={1}
        onNudgeItem={onNudge}
        onToggleRollStrip={vi.fn()}
        onToggleQrByteMode={vi.fn()}
      />,
    );

    const canvasWrap = screen.getByLabelText(/Kanvas preview layout label/i);
    fireEvent.keyDown(canvasWrap, { key: 'ArrowRight' });
    expect(onNudge).toHaveBeenCalledWith(1, 0.5, 0);

    fireEvent.keyDown(canvasWrap, { key: 'ArrowUp', shiftKey: true });
    expect(onNudge).toHaveBeenCalledWith(1, 0, -0.1);

    expect(screen.getByText(/203 DPI/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Roll 3 kol/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /QR Byte/i })).toBeInTheDocument();
  });
});
