import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

describe('Modal Accessibility (Native <dialog>)', () => {
  const originalShowModal = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;

  beforeEach(() => {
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

  it('renders nothing when isOpen is false', () => {
    render(
      <Modal isOpen={false} onClose={vi.fn()}>
        <div>Modal Content</div>
      </Modal>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders native <dialog> via showModal() with correct accessibility attributes when isOpen is true', () => {
    const handleClose = vi.fn();
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal Title">
        <div>Modal Content</div>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('closedby', 'any');
    expect(dialog).not.toHaveAttribute('role');
    expect(dialog).not.toHaveAttribute('aria-modal');
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);

    // Verify aria-labelledby matches the heading ID
    const heading = screen.getByRole('heading', { name: 'Test Modal Title', level: 2 });
    expect(heading).toBeInTheDocument();
    expect(heading.id).toBeTruthy();
    expect(dialog).toHaveAttribute('aria-labelledby', heading.id);
  });

  it('does not set aria-labelledby if title is not provided', () => {
    render(
      <Modal isOpen={true} onClose={vi.fn()}>
        <div>Modal Content</div>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).not.toHaveAttribute('aria-labelledby');
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('calls onClose when native dialog close event fires', () => {
    const handleClose = vi.fn();
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal Title">
        <div>Modal Content</div>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog');
    fireEvent(dialog, new Event('close'));
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('renders close button by default, invokes onClose, and respects showCloseButton={false}', () => {
    const handleClose = vi.fn();
    const { rerender } = render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal Title">
        <div>Modal Content</div>
      </Modal>,
    );

    const closeBtn = screen.getByRole('button', { name: 'Tutup modal' });
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);

    rerender(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal Title" showCloseButton={false}>
        <div>Modal Content</div>
      </Modal>,
    );
    expect(screen.queryByRole('button', { name: 'Tutup modal' })).not.toBeInTheDocument();
  });

  it('dismisses only when both pointerdown and pointerup occur outside dialog bounds (closedby fallback)', () => {
    const handleClose = vi.fn();
    render(
      <Modal isOpen={true} onClose={handleClose} title="Test Modal Title">
        <div>Modal Content</div>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog');
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      right: 500,
      bottom: 400,
      width: 400,
      height: 300,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    // Drag from inside to outside must NOT close modal
    fireEvent.pointerDown(dialog, { clientX: 200, clientY: 200 });
    fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(handleClose).not.toHaveBeenCalled();

    // Press and release outside MUST close modal
    fireEvent.pointerDown(dialog, { clientX: 20, clientY: 20 });
    fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('prevents native cancel event on ConfirmDialog while isLoading is true', () => {
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        isOpen={true}
        title="Hapus Data"
        message="Yakin ingin menghapus?"
        isLoading={true}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('closedby', 'none');
    expect(dialog.querySelector('[aria-busy="true"]')).toBeInTheDocument();

    const cancelEvent = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(onCancel).not.toHaveBeenCalled();

    // Pointer fallback outside click must also be ignored while isLoading is true
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      right: 500,
      bottom: 400,
      width: 400,
      height: 300,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });
    fireEvent.pointerDown(dialog, { clientX: 20, clientY: 20 });
    fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('focuses Batal by default for danger ConfirmDialog and switches with ArrowLeft/ArrowRight', () => {
    render(
      <ConfirmDialog
        isOpen={true}
        title="Hapus Permanen"
        message="Data akan hilang."
        danger={true}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const cancelBtn = screen.getByRole('button', { name: 'Batal' });
    const confirmBtn = screen.getByRole('button', { name: 'Hapus' });

    expect(cancelBtn).toHaveFocus();
    expect(cancelBtn.className).toContain('min-h-[44px]');
    expect(cancelBtn.className).toContain('w-full');
    expect(confirmBtn.className).toContain('min-h-[44px]');
    expect(confirmBtn.className).toContain('w-full');

    fireEvent.keyDown(cancelBtn, { key: 'ArrowRight' });
    expect(confirmBtn).toHaveFocus();

    fireEvent.keyDown(confirmBtn, { key: 'ArrowLeft' });
    expect(cancelBtn).toHaveFocus();
  });

  it('focuses confirm button by default for non-danger ConfirmDialog', () => {
    render(
      <ConfirmDialog
        isOpen={true}
        title="Konfirmasi Proses"
        message="Lanjutkan proses?"
        danger={false}
        confirmLabel="Lanjut"
        cancelLabel="Batal"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Lanjut' })).toHaveFocus();
  });
});
