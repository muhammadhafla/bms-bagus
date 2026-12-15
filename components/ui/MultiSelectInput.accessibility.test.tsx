import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MultiSelectInput } from './MultiSelectInput';
import { FilterModeToggle } from './FilterModeToggle';

const OPTIONS = [
  { value: 'Minuman', label: 'Minuman' },
  { value: 'Snack', label: 'Snack' },
  { value: 'ATK', label: 'ATK' },
];

describe('FilterModeToggle & MultiSelectInput Accessibility', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 640px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  it('FilterModeToggle exposes radiogroup semantics and switches modes', () => {
    const onChange = vi.fn();
    render(<FilterModeToggle value="include" onChange={onChange} ariaLabel="Mode kategori" />);

    const group = screen.getByRole('radiogroup', { name: 'Mode kategori' });
    expect(group).toBeInTheDocument();

    const includeRadio = screen.getByRole('radio', { name: 'Sertakan' });
    const excludeRadio = screen.getByRole('radio', { name: 'Kecualikan' });

    expect(includeRadio).toHaveAttribute('aria-checked', 'true');
    expect(excludeRadio).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(excludeRadio);
    expect(onChange).toHaveBeenCalledWith('exclude');
  });

  it('MultiSelectInput exposes multiselect listbox and toggles multiple options without closing', () => {
    const onChange = vi.fn();
    render(
      <MultiSelectInput
        label="Kategori"
        values={['Minuman']}
        onChange={onChange}
        options={OPTIONS}
        mode="exclude"
      />,
    );

    const trigger = screen.getByRole('button', { name: /Kategori/i });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(screen.getByText('Kecuali')).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const listbox = screen.getByRole('listbox');
    expect(listbox).toHaveAttribute('aria-multiselectable', 'true');

    const snackOption = screen.getByRole('option', { name: 'Snack' });
    expect(snackOption).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(snackOption);
    expect(onChange).toHaveBeenCalledWith(['Minuman', 'Snack']);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    const minumanOption = screen.getByRole('option', { name: 'Minuman' });
    expect(minumanOption).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(minumanOption);
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('MultiSelectInput supports clearing all selected values from trigger clear button', () => {
    const onChange = vi.fn();
    render(
      <MultiSelectInput
        label="Kategori"
        values={['Minuman', 'Snack']}
        onChange={onChange}
        options={OPTIONS}
      />,
    );

    const clearBtn = screen.getByRole('button', { name: 'Kosongkan semua pilihan' });
    fireEvent.click(clearBtn);
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
