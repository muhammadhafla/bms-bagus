import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';
import { Portal } from './Portal';
import { ResponsivePanel } from './ResponsivePanel';

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}));

function TransferRowHarness() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div>
      <div data-testid="app-shell">
        <table>
          <tbody>
            <tr
              tabIndex={0}
              data-testid="transfer-row"
              onClick={() => setIsOpen(true)}
            >
              <td>TRF-001</td>
            </tr>
          </tbody>
        </table>
      </div>

      <ResponsivePanel
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Dokumen Transfer: TRF-001"
      >
        <input type="number" aria-label="Qty Terima" defaultValue={10} />
        <button type="button" onClick={() => setIsOpen(false)}>
          Tutup
        </button>
      </ResponsivePanel>
    </div>
  );
}

describe('ResponsivePanel focus & aria-hidden safety', () => {
  it('moves focus off the active table row onto the drawer content before background becomes aria-hidden, and restores focus on close', async () => {
    render(<TransferRowHarness />);

    const row = screen.getByTestId('transfer-row');
    const appShell = screen.getByTestId('app-shell');

    act(() => {
      row.focus();
    });
    expect(document.activeElement).toBe(row);

    fireEvent.click(row);

    const drawerContent = await screen.findByRole('dialog');
    const qtyInput = screen.getByLabelText('Qty Terima');

    // Focus must move off the aria-hidden ancestor onto the drawer container, not auto-focus child input
    expect(document.activeElement).toBe(drawerContent);
    expect(document.activeElement).not.toBe(row);
    expect(document.activeElement).not.toBe(qtyInput);
    expect(appShell.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(document.activeElement?.closest('[aria-hidden="true"]')).toBeNull();

    // Closing the drawer restores focus back to the row
    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(row);
    });
  });

  it('does not steal focus if opener is detached when drawer closes', async () => {
    function DetachableHarness() {
      const [showRow, setShowRow] = useState(true);
      const [isOpen, setIsOpen] = useState(false);

      return (
        <div>
          {showRow && (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
            >
              Open
            </button>
          )}
          <ResponsivePanel isOpen={isOpen} onClose={() => setIsOpen(false)} title="Detail">
            <button
              type="button"
              onClick={() => {
                setShowRow(false);
                setIsOpen(false);
              }}
            >
              Delete and close
            </button>
          </ResponsivePanel>
        </div>
      );
    }

    render(<DetachableHarness />);
    const openBtn = screen.getByRole('button', { name: 'Open' });
    openBtn.focus();
    fireEvent.click(openBtn);

    const closeBtn = await screen.findByRole('button', { name: 'Delete and close' });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(openBtn.isConnected).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps ResponsivePanel open when ConfirmDialog or top-layer portal overlay is interacted with or Escape is pressed', async () => {
    const originalShowModal = HTMLDialogElement.prototype.showModal;
    const originalClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    });

    const onPanelClose = vi.fn();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    try {
      const { rerender } = render(
        <div>
          <ResponsivePanel isOpen={true} onClose={onPanelClose} title="OUT-001">
            <button type="button">Setujui &amp; Potong Stok</button>
          </ResponsivePanel>
          <ConfirmDialog
            isOpen={false}
            title="Setujui & Potong Stok?"
            message="Potong stok gudang."
            confirmLabel="Ya, Potong Stok"
            cancelLabel="Batal"
            danger
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        </div>,
      );

      // Open ConfirmDialog AFTER ResponsivePanel mounts (real user flow)
      rerender(
        <div>
          <ResponsivePanel isOpen={true} onClose={onPanelClose} title="OUT-001">
            <button type="button">Setujui &amp; Potong Stok</button>
          </ResponsivePanel>
          <ConfirmDialog
            isOpen={true}
            title="Setujui & Potong Stok?"
            message="Potong stok gudang."
            confirmLabel="Ya, Potong Stok"
            cancelLabel="Batal"
            danger
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        </div>,
      );

      const confirmDialog = await screen.findByRole('dialog', { name: 'Setujui & Potong Stok?' });
      expect(confirmDialog.parentElement).toBe(document.body);
      expect(confirmDialog).not.toHaveAttribute('aria-hidden');

      const confirmBtn = screen.getByRole('button', { name: 'Ya, Potong Stok' });
      fireEvent.pointerDown(confirmBtn);
      fireEvent.click(confirmBtn);
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onPanelClose).not.toHaveBeenCalled();

      fireEvent.keyDown(confirmDialog, { key: 'Escape' });
      expect(onPanelClose).not.toHaveBeenCalled();

      const cancelBtn = screen.getByRole('button', { name: 'Batal' });
      fireEvent.pointerDown(cancelBtn);
      fireEvent.click(cancelBtn);
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onPanelClose).not.toHaveBeenCalled();

      // Close ConfirmDialog, then verify [data-top-layer-overlay="true"] portal also guards ResponsivePanel
      rerender(
        <div>
          <ResponsivePanel isOpen={true} onClose={onPanelClose} title="OUT-001">
            <button type="button">Scan</button>
          </ResponsivePanel>
          <Portal>
            <div data-top-layer-overlay="true" role="dialog" aria-label="Scanner Portal">
              <button type="button">Tutup Scanner</button>
            </div>
          </Portal>
        </div>,
      );

      const scannerBtn = screen.getByRole('button', { name: 'Tutup Scanner' });
      fireEvent.pointerDown(scannerBtn);
      fireEvent.click(scannerBtn);
      fireEvent.keyDown(scannerBtn, { key: 'Escape' });
      expect(onPanelClose).not.toHaveBeenCalled();
    } finally {
      HTMLDialogElement.prototype.showModal = originalShowModal;
      HTMLDialogElement.prototype.close = originalClose;
    }
  });
});
