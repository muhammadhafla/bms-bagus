import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfirmProvider, useConfirm, useIsConfirmOpen } from '../ConfirmProvider';

let mockPathname = '/dashboard';
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

function TriggerHarness({
  onConfirmFn,
  keepOpenOnError = false,
  onResult,
  onRenderCount,
  message = 'Apakah Anda yakin?',
  danger = false,
}: {
  onConfirmFn?: () => Promise<void> | void;
  keepOpenOnError?: boolean;
  onResult?: (res: boolean) => void;
  onRenderCount?: () => void;
  message?: React.ReactNode;
  danger?: boolean;
}) {
  onRenderCount?.();
  const confirm = useConfirm();

  return (
    <button
      type="button"
      onClick={() => {
        void confirm({
          title: 'Konfirmasi Aksi',
          message,
          confirmLabel: 'Ya, Lanjutkan',
          cancelLabel: 'Batal',
          danger,
          onConfirm: onConfirmFn,
          keepOpenOnError,
        }).then((res) => onResult?.(res));
      }}
    >
      Buka Dialog
    </button>
  );
}

function OpenStateReader() {
  const isOpen = useIsConfirmOpen();
  return <div data-testid="confirm-open-state">{isOpen ? 'open' : 'closed'}</div>;
}

describe('ConfirmProvider & useConfirm', () => {
  const originalShowModal = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;

  beforeEach(() => {
    mockPathname = '/dashboard';
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    });
  });

  afterEach(() => {
    HTMLDialogElement.prototype.showModal = originalShowModal;
    HTMLDialogElement.prototype.close = originalClose;
    vi.restoreAllMocks();
  });

  it('throws when useConfirm is called outside ConfirmProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function BadComponent() {
      useConfirm();
      return null;
    }
    expect(() => render(<BadComponent />)).toThrow(/ConfirmProvider/);
    spy.mockRestore();
  });

  it('throws when useIsConfirmOpen is called outside ConfirmProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function BadComponent() {
      useIsConfirmOpen();
      return null;
    }
    expect(() => render(<BadComponent />)).toThrow(/ConfirmProvider/);
    spy.mockRestore();
  });

  it('resolves true when confirmed and false when cancelled', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <TriggerHarness onResult={onResult} />
        <OpenStateReader />
      </ConfirmProvider>,
    );

    expect(screen.getByTestId('confirm-open-state')).toHaveTextContent('closed');

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-open-state')).toHaveTextContent('open');

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('confirm-open-state')).toHaveTextContent('closed');

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Lanjutkan' }));
    await waitFor(() => expect(onResult).toHaveBeenLastCalledWith(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('supports ReactNode message content', () => {
    render(
      <ConfirmProvider>
        <TriggerHarness
          message={
            <span>
              Hapus <strong>5 barang</strong> permanen?
            </span>
          }
        />
      </ConfirmProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    expect(screen.getByText('5 barang').tagName).toBe('STRONG');
  });

  it('keeps dialog open with loading state and closedby="none" during async onConfirm', async () => {
    let resolveAsync!: () => void;
    const onConfirmFn = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveAsync = resolve;
        }),
    );
    const onResult = vi.fn();

    render(
      <ConfirmProvider>
        <TriggerHarness onConfirmFn={onConfirmFn} onResult={onResult} />
      </ConfirmProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    const confirmBtn = screen.getByRole('button', { name: 'Ya, Lanjutkan' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('closedby', 'none');
      expect(confirmBtn).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Batal' })).toBeDisabled();
    });

    // Double-click and Escape must be ignored while loading
    fireEvent.click(confirmBtn);
    const cancelEvent = new Event('cancel', { cancelable: true });
    screen.getByRole('dialog').dispatchEvent(cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(onConfirmFn).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();

    await act(async () => {
      resolveAsync();
    });

    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes and resolves false on error by default, or stays open when keepOpenOnError=true', async () => {
    const onResultClose = vi.fn();
    const failingFn = vi.fn().mockRejectedValue(new Error('Boom'));

    const { unmount } = render(
      <ConfirmProvider>
        <TriggerHarness onConfirmFn={failingFn} onResult={onResultClose} />
      </ConfirmProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Lanjutkan' }));

    await waitFor(() => expect(onResultClose).toHaveBeenCalledWith(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();

    const onResultKeep = vi.fn();
    render(
      <ConfirmProvider>
        <TriggerHarness onConfirmFn={failingFn} keepOpenOnError={true} onResult={onResultKeep} />
      </ConfirmProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Lanjutkan' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Ya, Lanjutkan' })).not.toBeDisabled();
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onResultKeep).not.toHaveBeenCalled();
  });

  it('resolves overlapping confirm() call immediately with false without overwriting active dialog', async () => {
    const results: boolean[] = [];
    function DoubleTrigger() {
      const confirm = useConfirm();
      return (
        <button
          type="button"
          onClick={() => {
            void confirm({ title: 'Pertama', message: 'Dialog 1' }).then((r) => results.push(r));
            void confirm({ title: 'Kedua', message: 'Dialog 2' }).then((r) => results.push(r));
          }}
        >
          Trigger Double
        </button>
      );
    }

    render(
      <ConfirmProvider>
        <DoubleTrigger />
      </ConfirmProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Double' }));
    expect(screen.getByText('Pertama')).toBeInTheDocument();
    expect(screen.queryByText('Kedua')).not.toBeInTheDocument();

    await waitFor(() => expect(results).toEqual([false]));
    fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi' }));
    await waitFor(() => expect(results).toEqual([false, true]));
  });

  it('auto-cancels open non-loading dialog on route change', async () => {
    const onResult = vi.fn();
    const { rerender } = render(
      <ConfirmProvider>
        <TriggerHarness onResult={onResult} />
      </ConfirmProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    mockPathname = '/inventory';
    rerender(
      <ConfirmProvider>
        <TriggerHarness onResult={onResult} />
      </ConfirmProvider>,
    );

    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not re-render useConfirm-only consumers when dialog opens or closes', () => {
    let renderCount = 0;
    const onRenderCount = () => {
      renderCount += 1;
    };

    function Wrapper() {
      const [tick, setTick] = useState(0);
      return (
        <ConfirmProvider>
          <TriggerHarness onRenderCount={onRenderCount} />
          <OpenStateReader />
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Tick {tick}
          </button>
        </ConfirmProvider>
      );
    }

    render(<Wrapper />);
    const initialRenders = renderCount;

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    expect(screen.getByTestId('confirm-open-state')).toHaveTextContent('open');
    expect(renderCount).toBe(initialRenders);

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(screen.getByTestId('confirm-open-state')).toHaveTextContent('closed');
    expect(renderCount).toBe(initialRenders);
  });

  it('resolves pending promise as false on unmount', async () => {
    const onResult = vi.fn();
    const { unmount } = render(
      <ConfirmProvider>
        <TriggerHarness onResult={onResult} />
      </ConfirmProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Buka Dialog' }));
    unmount();

    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });
});
