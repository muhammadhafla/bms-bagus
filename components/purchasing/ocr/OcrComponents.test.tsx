import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OcrReviewStep, isRowNeedsCheck, type OcrHeaderState, type OcrReviewRow } from './OcrReviewStep';
import { OcrUploadStep, type OcrPhotoEntry } from './OcrUploadStep';
import type { InventoryItem } from '@/types/inventory';

const samplePhoto = (id: string, highContrast = false): OcrPhotoEntry => ({
  id,
  file: new File(['fake'], `${id}.jpg`, { type: 'image/jpeg' }),
  rotation: 0,
  highContrast,
  encodedMaxDim: 1800,
  encodedQuality: 0.82,
  prepared: {
    mimeType: 'image/jpeg',
    base64: 'ZmFrZQ==',
    dataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
    width: 900,
    height: 1200,
    sizeBytes: 12000,
  },
});

const sampleItem = {
  id: 'inv-1',
  nama_barang: 'Pulpen Hitam Standard',
  kode_barcode: '899123456',
  harga_beli_terakhir: 2000,
  harga_jual: 3000,
  is_discontinued: false,
} as InventoryItem;

const sampleHeader: OcrHeaderState = {
  tanggal: '2026-12-22',
  applyTanggal: true,
  nomorNota: 'INV-001',
  applyNomorNota: true,
  supplierId: 'sup-1',
  applySupplier: true,
  diskonGlobalMode: 'rp',
  diskonGlobalValue: 0,
  applyDiskonGlobal: false,
  totalSupplier: 20000,
  applyTotalSupplier: true,
};

const makeRow = (overrides: Partial<OcrReviewRow> = {}): OcrReviewRow => ({
  rowId: 'r-1',
  included: true,
  page_index: 0,
  nama_barang: 'Pulpen Hitam',
  raw_text: 'Pulpen Hitam 10x2000',
  satuan_raw: 'pcs',
  qty: 10,
  harga_beli: 2000,
  is_highlighted: false,
  highlight_color: null,
  diskon_mode: 'rp',
  diskon_value: 0,
  subtotal_nota: 20000,
  confidence: 'high',
  catatan: null,
  matchResult: { status: 'exact', bestCandidate: null, candidates: [] },
  resolution: 'existing',
  selectedInventoryId: 'inv-1',
  newItemDraft: {
    nama_barang: 'Pulpen Hitam',
    harga_jual: 2400,
    barcode: '',
    kategori: 'Umum',
    id_kategori: 'cat-1',
  },
  ...overrides,
});

describe('isRowNeedsCheck', () => {
  it('returns false for exact high-confidence matching rows', () => {
    expect(isRowNeedsCheck(makeRow())).toBe(false);
  });

  it('returns true for pending, low-confidence, or mismatched math rows', () => {
    expect(isRowNeedsCheck(makeRow({ resolution: 'pending' }))).toBe(true);
    expect(isRowNeedsCheck(makeRow({ confidence: 'low' }))).toBe(true);
    expect(isRowNeedsCheck(makeRow({ subtotal_nota: 50000 }))).toBe(true);
  });

  it('returns false when row is excluded', () => {
    expect(isRowNeedsCheck(makeRow({ included: false, resolution: 'pending' }))).toBe(false);
  });
});

describe('OcrUploadStep', () => {
  it('keeps Opsi lanjutan collapsed by default and hides raw model ids for non-admin', () => {
    const { rerender } = render(
      <OcrUploadStep
        photos={[]}
        mode="default"
        onModeChange={vi.fn()}
        deferAutoScan={false}
        onDeferAutoScanChange={vi.fn()}
        modelDefault="gemini-helium"
        modelAccurate="gemini-4-neon"
        customNote=""
        onCustomNoteChange={vi.fn()}
        rememberCustomNote
        onRememberCustomNoteChange={vi.fn()}
        hasSupplierContext={false}
        supplierName=""
        itemHintsCount={0}
        isAdmin={false}
        isProcessingImages={false}
        isNotConfiguredError={false}
        onAddFiles={vi.fn()}
        onRotatePhoto={vi.fn()}
        onToggleContrast={vi.fn()}
        onMovePhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
      />,
    );

    expect(screen.queryByText('gemini-helium')).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /Opsi lanjutan/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByText('gemini-helium')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Pengaturan OCR/i })).not.toBeInTheDocument();

    rerender(
      <OcrUploadStep
        photos={[]}
        mode="default"
        onModeChange={vi.fn()}
        deferAutoScan={false}
        onDeferAutoScanChange={vi.fn()}
        modelDefault="gemini-helium"
        modelAccurate="gemini-4-neon"
        customNote=""
        onCustomNoteChange={vi.fn()}
        rememberCustomNote
        onRememberCustomNoteChange={vi.fn()}
        hasSupplierContext={false}
        supplierName=""
        itemHintsCount={0}
        isAdmin
        isProcessingImages={false}
        isNotConfiguredError={false}
        onAddFiles={vi.fn()}
        onRotatePhoto={vi.fn()}
        onToggleContrast={vi.fn()}
        onMovePhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
      />,
    );

    expect(screen.getByText('gemini-helium')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Pengaturan OCR/i });
    expect(link).toHaveAttribute('target', '_blank');
  });
});

describe('OcrReviewStep', () => {
  it('renders compact row for ready items, opens lightbox from sticky strip, and closes lightbox on Escape', () => {
    const onActivePageChange = vi.fn();
    const onHeaderExpandedChange = vi.fn();

    render(
      <OcrReviewStep
        photos={[samplePhoto('p1'), samplePhoto('p2')]}
        warnings={[]}
        highlightedQtyWritten={null}
        highlightDiscountPerUnit={null}
        header={sampleHeader}
        onHeaderChange={vi.fn()}
        rows={[makeRow()]}
        onUpdateRow={vi.fn()}
        onUpdateRowNewDraft={vi.fn()}
        onExcludeRow={vi.fn()}
        onRestoreAllExcluded={vi.fn()}
        onApplyHighlightDiscountAll={vi.fn()}
        catalog={[sampleItem]}
        suppliers={[{ id: 'sup-1', nama: 'Toko Sumber' }]}
        categories={[{ id: 'cat-1', nama: 'Umum' }]}
        isScanning={false}
        scanError={null}
        isProcessingImages={false}
        onAddFiles={vi.fn()}
        onRotatePhoto={vi.fn()}
        onToggleContrast={vi.fn()}
        onRescan={vi.fn()}
        onBackToUpload={vi.fn()}
        reviewTab="all"
        onReviewTabChange={vi.fn()}
        activePage={0}
        onActivePageChange={onActivePageChange}
        headerExpanded={false}
        onHeaderExpandedChange={onHeaderExpandedChange}
        jumpTarget={null}
      />,
    );

    // Compact header summary toggle
    fireEvent.click(screen.getByRole('button', { name: /Ubah Header/i }));
    expect(onHeaderExpandedChange).toHaveBeenCalledWith(true);

    // Ready row is compact (no Qty input visible until clicked)
    expect(screen.queryByLabelText('Qty')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ubah baris 1/i }));
    expect(screen.getByLabelText('Qty')).toBeInTheDocument();

    // Tap sticky thumbnail page 2 to open lightbox
    fireEvent.click(screen.getByRole('button', { name: 'Perbesar foto halaman 2' }));
    expect(onActivePageChange).toHaveBeenCalledWith(1);
    expect(screen.getByRole('dialog', { name: /Preview nota halaman/i })).toBeInTheDocument();

    // Escape closes lightbox
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Preview nota halaman/i })).not.toBeInTheDocument();
  });
});
