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
    const fileInput = screen.getByLabelText('Pilih file foto nota');
    expect(fileInput).toHaveAttribute(
      'accept',
      expect.stringContaining('image/heic,image/heif,.heic,.heif'),
    );
    expect(screen.getByText(/JPG, PNG, WebP, HEIC/i)).toBeInTheDocument();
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

  it('triggers onRemovePhoto from corner delete button on queued photo card', () => {
    const onRemovePhoto = vi.fn();

    render(
      <OcrUploadStep
        photos={[samplePhoto('p1', true), samplePhoto('p2')]}
        mode="default"
        onModeChange={vi.fn()}
        deferAutoScan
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
        onRemovePhoto={onRemovePhoto}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Hapus halaman 1' }));
    expect(onRemovePhoto).toHaveBeenCalledWith('p1');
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

  it('supports 1-per-1 focus mode with dual progress indicator, navigation, and mobile rescan', () => {
    const onRescan = vi.fn();
    const onRescanPage = vi.fn();
    const onActivePageChange = vi.fn();

    const rows = [
      makeRow({
        rowId: 'r-1',
        nama_barang: 'Pulpen Biru',
        page_index: 0,
        resolution: 'pending',
        selectedInventoryId: null,
        matchResult: {
          status: 'ambiguous',
          bestCandidate: null,
          candidates: [
            {
              item: sampleItem,
              score: 0.85,
              matchReasons: ['Mirip nama'],
              isDiscontinued: false,
            },
          ],
        },
      }),
      makeRow({
        rowId: 'r-2',
        nama_barang: 'Buku Tulis',
        page_index: 1,
        resolution: 'existing',
        selectedInventoryId: 'inv-1',
      }),
    ];

    render(
      <OcrReviewStep
        photos={[samplePhoto('p1'), samplePhoto('p2')]}
        warnings={[]}
        highlightedQtyWritten={null}
        highlightDiscountPerUnit={null}
        header={sampleHeader}
        onHeaderChange={vi.fn()}
        rows={rows}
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
        onRescan={onRescan}
        onRescanPage={onRescanPage}
        onBackToUpload={vi.fn()}
        reviewTab="all"
        onReviewTabChange={vi.fn()}
        activePage={0}
        onActivePageChange={onActivePageChange}
        headerExpanded={false}
        onHeaderExpandedChange={vi.fn()}
        jumpTarget={null}
      />,
    );

    // Smart default is 1-per-1 because row 1 needs check
    const focusToggle = screen.getByRole('button', { name: '1-per-1' });
    const listToggle = screen.getByRole('button', { name: 'Daftar' });
    expect(focusToggle).toHaveAttribute('aria-pressed', 'true');
    expect(listToggle).toHaveAttribute('aria-pressed', 'false');

    // Dual progress indicator on active card
    expect(screen.getByText(/Baris #1 dari 2 di nota/i)).toBeInTheDocument();
    expect(screen.getByText('1/2 siap')).toBeInTheDocument();

    // Candidate recommendation cue is rendered
    expect(screen.getByText('Terbaik')).toBeInTheDocument();

    // Mobile rescan button calls onRescanPage
    fireEvent.click(screen.getByRole('button', { name: /Scan Teliti Hal\. 1/i }));
    expect(onRescanPage).toHaveBeenCalledWith(0, 'accurate');

    // Navigate to next card & verify page sync
    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(onActivePageChange).toHaveBeenCalledWith(1);
    expect(screen.getByText(/Baris #2 dari 2 di nota/i)).toBeInTheDocument();

    // Switch back to list mode
    fireEvent.click(listToggle);
    expect(listToggle).toHaveAttribute('aria-pressed', 'true');
    expect(focusToggle).toHaveAttribute('aria-pressed', 'false');
  });

  it('pins "Barang Baru" rows on Perlu Dicek, removes duplicate checkbox, and uses Indonesian confidence labels', () => {
    const onPinnedNewRowsChange = vi.fn();

    function ControlledWrapper() {
      const [rows, setRows] = React.useState<OcrReviewRow[]>([
        makeRow({
          rowId: 'r-new',
          nama_barang: 'Spidol Biru',
          resolution: 'pending',
          selectedInventoryId: null,
          confidence: 'high',
        }),
      ]);
      return (
        <OcrReviewStep
          photos={[samplePhoto('p1')]}
          warnings={[]}
          highlightedQtyWritten={null}
          highlightDiscountPerUnit={null}
          header={sampleHeader}
          onHeaderChange={vi.fn()}
          rows={rows}
          onUpdateRow={(rowId, patch) =>
            setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)))
          }
          onUpdateRowNewDraft={(rowId, patch) =>
            setRows((prev) =>
              prev.map((r) =>
                r.rowId === rowId ? { ...r, newItemDraft: { ...r.newItemDraft, ...patch } } : r,
              ),
            )
          }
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
          reviewTab="needs_check"
          onReviewTabChange={vi.fn()}
          activePage={0}
          onActivePageChange={vi.fn()}
          headerExpanded={false}
          onHeaderExpandedChange={vi.fn()}
          jumpTarget={null}
          onPinnedNewRowsChange={onPinnedNewRowsChange}
        />
      );
    }

    render(<ControlledWrapper />);

    // No duplicate checkbox on row
    expect(screen.queryByRole('checkbox', { name: /Sertakan baris/i })).not.toBeInTheDocument();
    // Confidence badge is in Indonesian
    expect(screen.getByText('Tinggi')).toBeInTheDocument();

    // Clicking "Barang Baru" pins the row so the form stays visible
    fireEvent.click(screen.getByRole('button', { name: /Barang Baru/i }));
    expect(screen.getByLabelText(/Nama Barang Baru/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Kategori \*/i)).toBeInTheDocument();
    expect(onPinnedNewRowsChange).toHaveBeenLastCalledWith(new Set(['r-new']));
  });

  it('auto-checks apply flags when editing header fields and keeps Qty editable when cleared', () => {
    const onHeaderChange = vi.fn();
    const onUpdateRow = vi.fn();

    render(
      <OcrReviewStep
        photos={[samplePhoto('p1')]}
        warnings={[]}
        highlightedQtyWritten={null}
        highlightDiscountPerUnit={null}
        header={{
          ...sampleHeader,
          applyNomorNota: false,
          applyTotalSupplier: false,
        }}
        onHeaderChange={onHeaderChange}
        rows={[makeRow({ resolution: 'pending', selectedInventoryId: null })]}
        onUpdateRow={onUpdateRow}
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
        reviewTab="needs_check"
        onReviewTabChange={vi.fn()}
        activePage={0}
        onActivePageChange={vi.fn()}
        headerExpanded
        onHeaderExpandedChange={vi.fn()}
        jumpTarget={null}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Timpa No\. Nota/i), {
      target: { value: 'INV-999' },
    });
    expect(onHeaderChange).toHaveBeenCalledWith({
      nomorNota: 'INV-999',
      applyNomorNota: true,
    });

    const qtyInput = screen.getByLabelText('Qty');
    fireEvent.focus(qtyInput);
    fireEvent.change(qtyInput, { target: { value: '' } });
    expect(qtyInput).toHaveValue('');
    fireEvent.change(qtyInput, { target: { value: '5,5' } });
    expect(qtyInput).toHaveValue('5.5');
    expect(onUpdateRow).toHaveBeenLastCalledWith('r-1', { qty: 5.5 }, true);
  });

  it('shows sticky loading banner while rescanning existing rows and disables photo actions while processing in upload step', () => {
    const { rerender } = render(
      <OcrUploadStep
        photos={[samplePhoto('p1')]}
        mode="default"
        onModeChange={vi.fn()}
        deferAutoScan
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
        isProcessingImages
        isNotConfiguredError
        onAddFiles={vi.fn()}
        onRotatePhoto={vi.fn()}
        onToggleContrast={vi.fn()}
        onMovePhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/API Key Gemini OCR/i);
    expect(screen.getByRole('button', { name: 'Hapus halaman 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Putar halaman 1/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Toggle kontras tinggi/i })).toBeDisabled();

    rerender(
      <OcrReviewStep
        photos={[samplePhoto('p1')]}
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
        isScanning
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
        onActivePageChange={vi.fn()}
        headerExpanded={false}
        onHeaderExpandedChange={vi.fn()}
        jumpTarget={null}
        rotatedPhotoIds={new Set(['p1'])}
        customNote=""
        onCustomNoteChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(/Memperbarui hasil scan/i);
    expect(screen.getAllByText(/Foto diputar/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /Kelola Foto/i }).length).toBeGreaterThan(0);
  });

  it('supports per-row restore popover when multiple rows are excluded', () => {
    const onRestoreRow = vi.fn();
    const onRestoreAllExcluded = vi.fn();

    render(
      <OcrReviewStep
        photos={[samplePhoto('p1')]}
        warnings={[]}
        highlightedQtyWritten={null}
        highlightDiscountPerUnit={null}
        header={sampleHeader}
        onHeaderChange={vi.fn()}
        rows={[
          makeRow({ rowId: 'ex-1', nama_barang: 'Item Satu', included: false }),
          makeRow({ rowId: 'ex-2', nama_barang: 'Item Dua', included: false }),
          makeRow({ rowId: 'ok-1', nama_barang: 'Item Aktif', included: true }),
        ]}
        onUpdateRow={vi.fn()}
        onUpdateRowNewDraft={vi.fn()}
        onExcludeRow={vi.fn()}
        onRestoreRow={onRestoreRow}
        onRestoreAllExcluded={onRestoreAllExcluded}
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
        onActivePageChange={vi.fn()}
        headerExpanded={false}
        onHeaderExpandedChange={vi.fn()}
        jumpTarget={null}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Pulihkan 2/i }));
    fireEvent.click(screen.getByRole('button', { name: /Item Satu/i }));
    expect(onRestoreRow).toHaveBeenCalledWith('ex-1');
  });
});
