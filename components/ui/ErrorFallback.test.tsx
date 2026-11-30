import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ErrorFallback } from './ErrorFallback';
import {
  clearRetryRecord,
  executeSmartRecovery,
  formatErrorDiagnostics,
  isChunkLoadError,
  RETRY_WINDOW_MS,
} from '@/lib/utils/errorRecovery';

describe('errorRecovery helpers', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    clearRetryRecord('/inventory');
  });

  it('detects ChunkLoadError by name or dynamic import message', () => {
    const byName = new Error('Something broke');
    byName.name = 'ChunkLoadError';
    expect(isChunkLoadError(byName)).toBe(true);

    expect(isChunkLoadError(new Error('Loading chunk 412 failed'))).toBe(true);
    expect(
      isChunkLoadError(new Error('Failed to fetch dynamically imported module: /foo.js')),
    ).toBe(true);
    expect(isChunkLoadError(new Error('Regular runtime error'))).toBe(false);
  });

  it('performs soft reset on first attempt, then hard reload on second attempt within window', () => {
    const error = new Error('Temporary render failure');
    const onReset = vi.fn();
    const onReload = vi.fn();

    const first = executeSmartRecovery({
      error,
      onReset,
      onReload,
      isOnline: true,
      pathname: '/inventory',
    });
    expect(first).toBe('reset');
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onReload).not.toHaveBeenCalled();

    // Second click within 15s upgrades to hard reload
    vi.advanceTimersByTime(2000);
    const second = executeSmartRecovery({
      error,
      onReset,
      onReload,
      isOnline: true,
      pathname: '/inventory',
    });
    expect(second).toBe('reloaded');
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('allows soft reset again after retry window expires', () => {
    const error = new Error('Intermittent failure');
    const onReset = vi.fn();
    const onReload = vi.fn();

    executeSmartRecovery({ error, onReset, onReload, pathname: '/inventory' });
    vi.advanceTimersByTime(RETRY_WINDOW_MS + 100);

    const outcome = executeSmartRecovery({ error, onReset, onReload, pathname: '/inventory' });
    expect(outcome).toBe('reset');
    expect(onReset).toHaveBeenCalledTimes(2);
    expect(onReload).not.toHaveBeenCalled();
  });

  it('forces immediate reload for ChunkLoadError and offline state', () => {
    const chunkError = new Error('Loading chunk app/page failed');
    const onReset = vi.fn();
    const onReload = vi.fn();

    expect(
      executeSmartRecovery({ error: chunkError, onReset, onReload, isOnline: true }),
    ).toBe('reloaded');
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onReset).not.toHaveBeenCalled();

    expect(
      executeSmartRecovery({
        error: new Error('Normal error'),
        onReset,
        onReload,
        isOnline: false,
      }),
    ).toBe('reloaded');
    expect(onReload).toHaveBeenCalledTimes(2);
  });

  it('formats error diagnostics cleanly with digest and stack', () => {
    const err = Object.assign(new Error('Database timeout'), { digest: 'abc-123' });
    const text = formatErrorDiagnostics({
      error: err,
      url: 'https://bms.example/dashboard',
      isOnline: false,
      timestamp: '2026-11-30T10:00:00.000Z',
    });

    expect(text).toContain('=== Laporan Error BMS Bagus ===');
    expect(text).toContain('Halaman: https://bms.example/dashboard');
    expect(text).toContain('Koneksi: Offline');
    expect(text).toContain('Error: Error: Database timeout');
    expect(text).toContain('Digest: abc-123');
  });
});

describe('ErrorFallback component', () => {
  const originalOnline = navigator.onLine;
  const originalLocation = window.location;
  let reloadMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.sessionStorage.clear();
    reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        pathname: '/test-page',
        href: 'http://localhost/test-page',
        reload: reloadMock,
      },
    });
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: originalOnline,
    });
    vi.restoreAllMocks();
  });

  it('renders single smart retry CTA and home navigation without duplicate reload button', () => {
    render(<ErrorFallback error={new Error('Sample failure')} onReset={vi.fn()} />);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Halaman Gagal Dimuat' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coba Lagi' })).toBeInTheDocument();

    const homeLink = screen.getByRole('link', { name: 'Kembali ke Beranda' });
    expect(homeLink).toHaveAttribute('href', '/dashboard');

    expect(screen.queryByRole('button', { name: 'Muat Ulang Halaman' })).not.toBeInTheDocument();
  });

  it('calls onReset first then reloads on repeated failure click', () => {
    const onReset = vi.fn();
    const error = new Error('Persistent failure');

    const { rerender } = render(<ErrorFallback error={error} onReset={onReset} />);

    fireEvent.click(screen.getByRole('button', { name: 'Coba Lagi' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(reloadMock).not.toHaveBeenCalled();

    // Simulasi ErrorBoundary ter-remount karena reset() masih melempar error yang sama
    rerender(<ErrorFallback key="remount" error={error} onReset={onReset} />);
    fireEvent.click(screen.getByRole('button', { name: 'Coba Lagi' }));
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('switches copy and icon state automatically when device goes offline', () => {
    render(<ErrorFallback error={new Error('Fetch failed')} onReset={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Halaman Gagal Dimuat' })).toBeInTheDocument();

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByRole('heading', { name: 'Koneksi Internet Terputus' })).toBeInTheDocument();
  });

  it('expands technical details and copies formatted error diagnostics', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const error = Object.assign(new Error('Invalid stock payload'), { digest: 'dig-999' });
    render(<ErrorFallback error={error} onReset={vi.fn()} />);

    const toggle = screen.getByRole('button', { name: /Tampilkan Detail Teknis/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByText(/Invalid stock payload/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Digest: dig-999/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Salin Info Error/i }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Tersalin!')).toBeInTheDocument();
    });

    const copiedPayload = writeText.mock.calls[0][0] as string;
    expect(copiedPayload).toContain('Invalid stock payload');
    expect(copiedPayload).toContain('Digest: dig-999');
  });

  it('integrates with class ErrorBoundary and recovers when child stops throwing', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;

    function FlakyChild() {
      if (shouldThrow) {
        throw new Error('Component crashed');
      }
      return <div>Pulih kembali</div>;
    }

    render(
      <ErrorBoundary>
        <FlakyChild />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('heading', { name: 'Halaman Gagal Dimuat' })).toBeInTheDocument();

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Coba Lagi' }));

    expect(screen.getByText('Pulih kembali')).toBeInTheDocument();
    consoleSpy.mockRestore();
  });
});
