import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import {
  RowChevronHint,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from './RowInteractive';

describe('RowInteractive', () => {
  it('renders RowChevronHint with default Detail label and hides it when showLabel=false', () => {
    const { rerender } = render(<RowChevronHint />);
    expect(screen.getByText('Detail')).toBeInTheDocument();

    rerender(<RowChevronHint label="Ubah" showLabel={true} />);
    expect(screen.getByText('Ubah')).toBeInTheDocument();

    rerender(<RowChevronHint label="Ubah" showLabel={false} />);
    expect(screen.queryByText('Ubah')).not.toBeInTheDocument();
  });

  it('triggers onActivate on Enter and Space when target equals currentTarget', () => {
    const onActivate = vi.fn();
    render(
      <div
        role="button"
        tabIndex={0}
        onKeyDown={getInteractiveRowKeyDown(onActivate)}
      >
        Baris
      </div>,
    );

    const row = screen.getByRole('button', { name: 'Baris' });
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    fireEvent.keyDown(row, { key: 'Escape' });

    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('ignores keyboard activation originating from nested interactive buttons', () => {
    const onActivate = vi.fn();
    render(
      <table>
        <tbody>
          <tr
            tabIndex={0}
            data-testid="row"
            onKeyDown={getInteractiveRowKeyDown(onActivate)}
          >
            <td>
              <button type="button">Hapus</button>
            </td>
          </tr>
        </tbody>
      </table>,
    );

    const nestedButton = screen.getByRole('button', { name: 'Hapus' });
    fireEvent.keyDown(nestedButton, { key: 'Enter' });
    expect(onActivate).not.toHaveBeenCalled();

    const row = screen.getByTestId('row');
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('shouldIgnoreRowActivation ignores nested controls but allows clicking row itself', () => {
    const onRowClick = vi.fn();
    const onButtonClick = vi.fn();
    render(
      <div
        role="button"
        tabIndex={0}
        data-testid="card"
        onClick={(e) => {
          if (shouldIgnoreRowActivation(e)) return;
          onRowClick();
        }}
      >
        <span>Isi</span>
        <button type="button" onClick={onButtonClick}>
          Aksi
        </button>
      </div>,
    );

    fireEvent.click(screen.getByText('Isi'));
    expect(onRowClick).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Aksi' }));
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });
});
