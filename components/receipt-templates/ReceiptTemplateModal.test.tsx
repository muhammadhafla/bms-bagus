import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ReceiptTemplateModal } from './ReceiptTemplateModal';
import { createStarterTemplate } from '@/lib/receipt-template/schema';

const confirmMock = vi.fn().mockResolvedValue(true);
const fetchApiMock = vi.fn();

vi.mock('@/components/ui/ConfirmProvider', () => ({
  useConfirm: () => confirmMock,
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}));

vi.mock('@/lib/fetchApi', () => ({
  fetchApi: (...args: unknown[]) => fetchApiMock(...args),
}));

vi.mock('@/lib/receipt-template/logos', () => ({
  listReceiptLogos: vi.fn().mockResolvedValue([]),
  uploadReceiptLogo: vi.fn(),
  deleteReceiptLogo: vi.fn(),
  getReceiptLogoPublicUrl: (name: string) => `https://example.test/logo/receipt-logos/${name}`,
}));

vi.mock('bwip-js', () => ({
  default: {
    toCanvas: vi.fn(),
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('ReceiptTemplateModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchApiMock.mockResolvedValue({
      ok: true,
      json: async () => ({ template: { id: 'tpl-1' } }),
    });
  });

  it('renders Visual DnD, switches to JSON/Panduan, toggles preview pills, and saves payload', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <ReceiptTemplateModal
        isOpen
        onClose={onClose}
        onSaved={onSaved}
        onLogosChanged={vi.fn()}
        gudangList={[
          { id: '11111111-1111-4111-8111-111111111111', nama: 'Cabang Pusat', kode_gudang: 'CB-1', is_active: true },
        ]}
        storedLogos={[]}
        allLogoReferences={[]}
        template={{
          id: '00000000-0000-4000-8000-000000000101',
          name: 'Default Struk Penjualan v2',
          type: 'SALE',
          gudang_id: null,
          schema_version: 2,
          is_active: true,
          template: createStarterTemplate('SALE'),
        }}
      />,
    );

    expect(screen.getByText('Edit Template Struk')).toBeInTheDocument();
    expect(screen.getByText('Palette Elemen (Seret / Klik)')).toBeInTheDocument();

    // Toggle Grid Kolom, Batas Band, and Blok Tersembunyi inside Opsi Tampilan popover
    const displayOptionsBtn = screen.getByRole('button', { name: /Opsi Tampilan/i });
    fireEvent.click(displayOptionsBtn);
    const gridBtn = screen.getByText('Grid Kolom').closest('button')!;
    const bandBtn = screen.getByText('Batas Band').closest('button')!;
    const hiddenBtn = screen.getByText('Blok Tersembunyi').closest('button')!;
    fireEvent.click(gridBtn);
    fireEvent.click(bandBtn);
    fireEvent.click(hiddenBtn);
    expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
    expect(displayOptionsBtn).toHaveTextContent('3');
    // Close popover with Escape
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Opsi Tampilan Preview' })).not.toBeInTheDocument();
    // Ensure JSON size indicator is not duplicated (only footer modal)
    expect(screen.getAllByText(/\/ 64 KB/)).toHaveLength(1);

    // Switch to JSON tab & verify content
    fireEvent.click(screen.getByText('JSON').closest('[role="tab"]')!);
    expect(screen.getByLabelText('JSON Template Struk')).toBeInTheDocument();

    // Switch to Guide tab
    fireEvent.click(screen.getByText('Panduan').closest('[role="tab"]')!);
    expect(screen.getByText(/Catatan Paritas Engine POS/i)).toBeInTheDocument();

    // Save
    fireEvent.click(screen.getByText('Simpan Perubahan').closest('button')!);
    await waitFor(() => {
      expect(fetchApiMock).toHaveBeenCalledWith(
        '/api/receipt-templates/00000000-0000-4000-8000-000000000101',
        expect.objectContaining({ method: 'PUT' }),
      );
      expect(onSaved).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  }, 20000);

  it('supports Undo/Redo when changing a band or adding an element', () => {
    render(
      <ReceiptTemplateModal
        isOpen
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onLogosChanged={vi.fn()}
        gudangList={[]}
        storedLogos={[]}
        allLogoReferences={[]}
        template={{
          name: 'Draft Baru',
          type: 'SALE',
          gudang_id: null,
          schema_version: 2,
          is_active: false,
          template: createStarterTemplate('SALE'),
        }}
      />,
    );

    const undoBtn = screen.getByLabelText('Undo');
    expect(undoBtn).toBeDisabled();

    // Quick-add a Spacer element via palette button
    fireEvent.click(screen.getByRole('button', { name: 'Spasi Baris' }));
    expect(undoBtn).not.toBeDisabled();

    fireEvent.click(undoBtn);
    expect(undoBtn).toBeDisabled();
    expect(screen.getByLabelText('Redo')).not.toBeDisabled();
  }, 20000);
});
