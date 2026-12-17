import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { SlideOver } from '../SlideOver';
import { CheckboxInput } from '../CheckboxInput';
import SelectInput from '../SelectInput';
import { TextInput } from '../TextInput';
import { TextareaInput } from '../TextareaInput';
import { ConfirmDialog } from '../ConfirmDialog';

describe('UI Primitives Accessibility', () => {
  describe('SlideOver', () => {
    it('exposes dialog role, aria-modal, aria-labelledby, and closes on Escape', () => {
      const onClose = vi.fn();
      render(
        <SlideOver isOpen={true} onClose={onClose} title="Detail Transaksi">
          <button type="button">Aksi</button>
        </SlideOver>,
      );

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      const titleId = dialog.getAttribute('aria-labelledby');
      expect(titleId).toBeTruthy();
      expect(document.getElementById(titleId!)).toHaveTextContent('Detail Transaksi');

      expect(screen.getByRole('button', { name: 'Tutup panel' })).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('CheckboxInput', () => {
    it('renders a single native checkbox associated with its label and toggles on change', () => {
      const handleChange = vi.fn();
      render(
        <CheckboxInput checked={false} onChange={handleChange} label="Aktifkan promo" />,
      );

      const checkbox = screen.getByRole('checkbox', { name: 'Aktifkan promo' });
      expect(checkbox).not.toBeChecked();

      fireEvent.click(checkbox);
      expect(handleChange).toHaveBeenCalledWith(true);
    });
  });

  describe('SelectInput', () => {
    it('renders trigger button separately from sibling clear button and opens accessible listbox', () => {
      function ControlledSelect() {
        const [val, setVal] = useState('opt-1');
        return (
          <SelectInput
            label="Kategori Produk"
            value={val}
            onChange={setVal}
            options={[
              { value: 'opt-1', label: 'Alat Tulis' },
              { value: 'opt-2', label: 'Kertas' },
            ]}
            searchable
            clearable
          />
        );
      }

      render(<ControlledSelect />);

      const clearBtn = screen.getByRole('button', { name: 'Kosongkan pilihan' });
      expect(clearBtn).toBeInTheDocument();

      const trigger = screen.getByRole('button', { name: 'Kategori Produk' });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).toHaveTextContent('Alat Tulis');
      expect(clearBtn.contains(trigger)).toBe(false);
      expect(trigger.contains(clearBtn)).toBe(false);

      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Alat Tulis' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(screen.getByRole('option', { name: 'Kertas' })).toHaveAttribute(
        'aria-selected',
        'false',
      );

      fireEvent.click(screen.getByRole('option', { name: 'Kertas' }));
      expect(screen.getByRole('button', { name: 'Kategori Produk' })).toHaveTextContent('Kertas');
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('exposes aria-invalid on trigger button, role="option" on desktop listbox, and role="alert" on error', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: query.includes('640px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      const { container } = render(
        <SelectInput
          label="Gudang"
          value="g1"
          onChange={vi.fn()}
          error="Gudang wajib dipilih"
          options={[
            { value: 'g1', label: 'Gudang Utama' },
            { value: 'g2', label: 'Gudang Cabang' },
          ]}
        />,
      );

      const hiddenInput = container.querySelector('input[type="hidden"]');
      expect(hiddenInput).toBeInTheDocument();
      expect(hiddenInput).not.toHaveAttribute('aria-invalid');

      const trigger = screen.getByRole('button', { name: 'Gudang' });
      expect(trigger).toHaveAttribute('aria-invalid', 'true');

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('Gudang wajib dipilih');

      fireEvent.click(trigger);
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Tanpa Gudang' })).toHaveAttribute(
        'aria-selected',
        'false',
      );
      expect(screen.getByRole('option', { name: 'Gudang Utama' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(screen.getByRole('option', { name: 'Gudang Cabang' })).toHaveAttribute(
        'aria-selected',
        'false',
      );
    });

    it('supports keyboard option navigation on trigger when searchable is false and supports portal rendering', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: query.includes('640px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      const onChange = vi.fn();
      render(
        <SelectInput
          triggerId="custom-reason-trigger"
          ariaLabel="Alasan selisih"
          value="salah_input"
          onChange={onChange}
          options={[
            { value: 'salah_input', label: 'Kesalahan Input' },
            { value: 'rusak', label: 'Barang Rusak' },
            { value: 'hilang', label: 'Barang Hilang' },
          ]}
          searchable={false}
          usePortal
        />,
      );

      const trigger = document.getElementById('custom-reason-trigger') as HTMLButtonElement;
      expect(trigger).toBeTruthy();
      expect(trigger).toHaveAttribute('aria-label', 'Alasan selisih');

      trigger.focus();
      fireEvent.keyDown(trigger, { key: ' ', code: 'Space' });
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('listbox')).toBeInTheDocument();

      fireEvent.keyDown(trigger, { key: 'ArrowDown', code: 'ArrowDown' });
      fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });
      expect(onChange).toHaveBeenCalledWith('rusak');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');

      fireEvent.keyDown(trigger, { key: 'ArrowDown', code: 'ArrowDown', altKey: true });
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      fireEvent.keyDown(trigger, { key: 'Escape', code: 'Escape' });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('TextInput & TextareaInput', () => {
    it('announces validation errors with role="alert"', () => {
      render(
        <>
          <TextInput label="SKU" error="SKU tidak valid" />
          <TextareaInput label="Catatan" error="Catatan terlalu panjang" />
        </>,
      );

      const alerts = screen.getAllByRole('alert');
      expect(alerts).toHaveLength(2);
      expect(alerts[0]).toHaveTextContent('SKU tidak valid');
      expect(alerts[1]).toHaveTextContent('Catatan terlalu panjang');
    });
  });

  describe('ConfirmDialog', () => {
    it('generates unique aria-labelledby and aria-describedby IDs without duplicate dialog-title', () => {
      render(
        <>
          <ConfirmDialog
            isOpen={true}
            title="Hapus Item"
            message="Item akan dihapus permanen."
            onConfirm={vi.fn()}
            onCancel={vi.fn()}
          />
          <ConfirmDialog
            isOpen={true}
            title="Arsipkan Item"
            message="Item akan dipindahkan ke arsip."
            onConfirm={vi.fn()}
            onCancel={vi.fn()}
          />
        </>,
      );

      const dialogs = screen.getAllByRole('dialog');
      expect(dialogs).toHaveLength(2);

      const titleId1 = dialogs[0].getAttribute('aria-labelledby');
      const titleId2 = dialogs[1].getAttribute('aria-labelledby');
      const descId1 = dialogs[0].getAttribute('aria-describedby');
      const descId2 = dialogs[1].getAttribute('aria-describedby');

      expect(titleId1).toBeTruthy();
      expect(titleId2).toBeTruthy();
      expect(titleId1).not.toBe('dialog-title');
      expect(titleId1).not.toBe(titleId2);

      expect(descId1).toBeTruthy();
      expect(descId2).toBeTruthy();
      expect(descId1).not.toBe(descId2);

      expect(document.getElementById(titleId1!)).toHaveTextContent('Hapus Item');
      expect(document.getElementById(descId1!)).toHaveTextContent('Item akan dihapus permanen.');
      expect(document.getElementById(titleId2!)).toHaveTextContent('Arsipkan Item');
      expect(document.getElementById(descId2!)).toHaveTextContent(
        'Item akan dipindahkan ke arsip.',
      );
    });
  });
});
