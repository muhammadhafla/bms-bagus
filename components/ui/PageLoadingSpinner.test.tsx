import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { PageLoadingSpinner, Spinner } from './PageLoadingSpinner';

describe('Spinner Component', () => {
  it('renders default md spinner as decorative aria-hidden element', () => {
    const { container } = render(<Spinner />);
    const spinner = container.querySelector('div[aria-hidden="true"]');
    expect(spinner).toBeInTheDocument();
  });

  it('renders distinct sizes without throwing', () => {
    (['xs', 'sm', 'md', 'lg', 'xl'] as const).forEach((size) => {
      const { container, unmount } = render(<Spinner size={size} />);
      expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
      unmount();
    });
  });
});

describe('PageLoadingSpinner Component', () => {
  it('renders with default message, role="status", and aria-live="polite"', () => {
    render(<PageLoadingSpinner />);
    const statusRegion = screen.getByRole('status');
    expect(statusRegion).toBeInTheDocument();
    expect(statusRegion).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Memuat halaman...')).toBeInTheDocument();
  });

  it('renders custom message', () => {
    render(<PageLoadingSpinner message="Memuat stok gudang..." />);
    expect(screen.getByText('Memuat stok gudang...')).toBeInTheDocument();
  });

  it('hides visual text but maintains sr-only fallback when message is false', () => {
    const { queryByText, getByText } = render(<PageLoadingSpinner message={false} />);
    expect(queryByText('Memuat halaman...')).toBeNull();
    expect(getByText('Sedang memuat...')).toHaveClass('sr-only');
  });

  it('adjusts padding when fullPage is false', () => {
    render(<PageLoadingSpinner fullPage={false} />);
    const statusRegion = screen.getByRole('status');
    expect(statusRegion).toHaveClass('py-12');
    expect(statusRegion).not.toHaveClass('min-h-[60vh]');
  });

  it('wraps status indicator with AmbientLayout when withLayout is true', () => {
    const { container } = render(<PageLoadingSpinner withLayout={true} />);
    const statusRegion = screen.getByRole('status');
    expect(statusRegion).toBeInTheDocument();
    expect(statusRegion.parentElement).not.toBe(container);
  });
});
