import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LabelTemplateModal } from './LabelTemplateModal';
import { TEMPLATE_PRESETS } from '@/lib/label-template/schema';

const confirmMock = vi.fn();
const fetchApiMock = vi.fn();

vi.mock('@/components/ui/ConfirmProvider', () => ({
  useConfirm: () => confirmMock,
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true, // desktop split-pane
}));

vi.mock('@/lib/fetchApi', () => ({
  fetchApi: (...args: unknown[]) => fetchApiMock(...args),
}));

vi.mock('@/lib/label-template/logos', () => ({
  listLabelLogos: vi.fn().mockResolvedValue([]),
  getLabelLogoPublicUrl: (name: string) => `https://example.test/logo/label-logos/${name}`,
  uploadLabelLogo: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('LabelTemplateModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchApiMock.mockResolvedValue({
      ok: true,
      json: async () => ({ template: { id: 'tpl-1' } }),
    });
  });

  it('syncs Visual Inspector edits to JSON and TSPL tabs', () => {
    render(
      <LabelTemplateModal
        isOpen
        onClose={vi.fn()}
        onSaved={vi.fn()}
        template={{
          id: 'tpl-1',
          name: 'label harga',
          language: 'TSPL',
          content_json: TEMPLATE_PRESETS[0].content,
          active: true,
        }}
      />,
    );

    const nameInput = screen.getByLabelText('Nama Template');
    fireEvent.change(nameInput, { target: { value: 'label harga v2' } });
    expect(screen.getByText('Belum disimpan')).toBeInTheDocument();

    const activeCheckbox = screen.getByLabelText('Template Aktif');
    expect(activeCheckbox).toBeChecked();
    fireEvent.click(activeCheckbox);
    expect(activeCheckbox).not.toBeChecked();

    fireEvent.click(screen.getByRole('tab', { name: 'TSPL' }));
    expect(screen.getByText(/SIZE 108 mm, 15 mm/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'JSON' }));
    const jsonTextarea = screen.getByLabelText(/Desain JSON/i) as HTMLTextAreaElement;
    expect(jsonTextarea.value).toContain('"nama_barang"');
  });

  it('asks confirmation before saving when layout has overflow warning', async () => {
    render(
      <LabelTemplateModal
        isOpen
        onClose={vi.fn()}
        onSaved={vi.fn()}
        template={{
          id: 'tpl-ovf',
          name: 'Overflow Test',
          language: 'TSPL',
          content_json: {
            width_mm: 33.7,
            height_mm: 15,
            columns: 3,
            gap_mm: 2,
            items: [
              { type: 'qrcode', field: 'kode_barcode', x: 23, y: 10, size: 3, ecc: 'M' },
            ],
          },
          active: true,
        }}
      />,
    );

    expect(screen.getByText(/Peringatan Overflow/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Template' }));

    await waitFor(() => {
      expect(confirmMock).toHaveBeenCalledTimes(1);
    });
    expect(fetchApiMock).not.toHaveBeenCalled();
  });
});
