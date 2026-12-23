import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { PriceInput } from './PriceInput';

describe('PriceInput Accessibility', () => {
  it('associates label with input using passed id', () => {
    render(
      <PriceInput
        value={1000}
        onChange={vi.fn()}
        id="custom-price-input-id"
        label="Harga Barang"
      />,
    );

    const label = screen.getByText('Harga Barang');
    expect(label).toBeInTheDocument();
    expect(label).toHaveAttribute('for', 'custom-price-input-id');

    const input = screen.getByRole('textbox');
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('id', 'custom-price-input-id');
  });

  it('associates label with input using auto-generated id when id is not provided', () => {
    render(<PriceInput value={2000} onChange={vi.fn()} label="Harga Otomatis" />);

    const label = screen.getByText('Harga Otomatis');
    expect(label).toBeInTheDocument();
    const htmlForAttr = label.getAttribute('for');
    expect(htmlForAttr).toBeTruthy();

    const input = screen.getByRole('textbox');
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('id', htmlForAttr);
  });

  it('defaults autoComplete to off and applies prevention attributes', () => {
    render(<PriceInput value={5000} onChange={vi.fn()} />);
    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('autocomplete', 'off');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('autocapitalize', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
  });

  it('supports ariaLabel without visual label and compact inputSize="sm"', () => {
    render(
      <PriceInput
        value={1500}
        onChange={vi.fn()}
        inputSize="sm"
        ariaLabel="Nominal diskon stabilo"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Nominal diskon stabilo' });
    expect(input).toBeInTheDocument();
    expect(input.className).toContain('rounded-lg');
    expect(input.className).toContain('py-1.5');
    expect(input.className).not.toContain('border-2');
  });

  it('allows Ctrl+Enter to bubble without preventDefault while plain Enter blurs', () => {
    render(<PriceInput value={5000} onChange={vi.fn()} ariaLabel="Harga test" />);
    const input = screen.getByRole('textbox', { name: 'Harga test' });
    input.focus();

    const ctrlEnterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(ctrlEnterEvent);
    expect(ctrlEnterEvent.defaultPrevented).toBe(false);

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(document.activeElement).not.toBe(input);
  });
});
