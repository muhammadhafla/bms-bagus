import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectInput } from './SelectInput';

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
}));

const sampleOptions = [
  { value: '1', label: 'Pulpen Hitam' },
  { value: '2', label: 'Buku Tulis' },
];

describe('SelectInput mobile keyboard safety', () => {
  const originalVisualViewport = window.visualViewport;
  const originalInnerHeight = window.innerHeight;

  afterEach(() => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: originalVisualViewport,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: originalInnerHeight,
    });
  });

  it('keeps searchable drawer at fixed height, uses 16px search input, and lifts above visualViewport keyboard', () => {
    const listeners: Record<string, Array<() => void>> = {};
    const mockVV = {
      height: 800,
      offsetTop: 0,
      addEventListener: (event: string, cb: () => void) => {
        listeners[event] = listeners[event] || [];
        listeners[event].push(cb);
      },
      removeEventListener: (event: string, cb: () => void) => {
        listeners[event] = (listeners[event] || []).filter((fn) => fn !== cb);
      },
    };

    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: mockVV,
    });

    render(
      <SelectInput
        value=""
        onChange={vi.fn()}
        options={sampleOptions}
        searchable
        ariaLabel="Pilih produk"
        searchPlaceholder="Cari produk..."
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Pilih produk' }));

    const searchInput = screen.getByPlaceholderText('Cari produk...');
    expect(searchInput.className).toContain('text-base');
    expect(searchInput).toHaveAttribute('autocorrect', 'off');
    expect(searchInput).toHaveAttribute('autocapitalize', 'none');
    expect(searchInput).toHaveAttribute('spellcheck', 'false');
    expect(searchInput).toHaveAttribute('enterkeyhint', 'search');
    expect(searchInput.closest('.shrink-0')).toBeTruthy();

    const closeBtn = screen.getByRole('button', { name: 'Tutup pilihan' });
    expect(closeBtn.className).toContain('h-10');
    expect(closeBtn.className).toContain('w-10');

    const drawerContent = searchInput.closest('[data-vaul-drawer]') as HTMLElement;
    expect(drawerContent).toBeTruthy();
    expect(drawerContent.className).toContain('h-[85dvh]');

    // Filter down to a single result while keyboard opens (320px overlap)
    fireEvent.change(searchInput, { target: { value: 'Pulpen' } });
    expect(screen.getByRole('option', { name: 'Pulpen Hitam' })).toBeInTheDocument();

    act(() => {
      mockVV.height = 480;
      (listeners.resize || []).forEach((fn) => fn());
    });

    expect(drawerContent.style.bottom).toBe('320px');
    expect(drawerContent.style.height).toBe('442px');
  });
});
