import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
});
