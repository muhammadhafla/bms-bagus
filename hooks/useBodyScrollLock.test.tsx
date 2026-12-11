import { renderHook } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useBodyScrollLock } from './useBodyScrollLock';

describe('useBodyScrollLock', () => {
  const originalInnerWidth = window.innerWidth;
  const originalClientWidth = Object.getOwnPropertyDescriptor(
    document.documentElement,
    'clientWidth',
  );

  const mockViewportWidths = (innerWidth: number, clientWidth: number) => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: innerWidth,
    });
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: clientWidth,
    });
  };

  beforeEach(() => {
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
    delete document.body.dataset.scrollLockCount;
    delete document.body.dataset.prevOverflow;
    delete document.body.dataset.prevPaddingRight;
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    if (originalClientWidth) {
      Object.defineProperty(document.documentElement, 'clientWidth', originalClientWidth);
    }
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
    delete document.body.dataset.scrollLockCount;
    delete document.body.dataset.prevOverflow;
    delete document.body.dataset.prevPaddingRight;
  });

  it('locks body scroll, compensates scrollbar width, and restores styles on unlock', () => {
    mockViewportWidths(1280, 1272);
    document.body.style.paddingRight = '16px';

    const { rerender } = renderHook(({ locked }) => useBodyScrollLock(locked), {
      initialProps: { locked: true },
    });

    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.paddingRight).toBe('24px');
    expect(document.body.dataset.scrollLockCount).toBe('1');

    rerender({ locked: false });

    expect(document.body.style.overflow).toBe('');
    expect(document.body.style.paddingRight).toBe('16px');
    expect(document.body.dataset.scrollLockCount).toBeUndefined();
  });

  it('does not add paddingRight compensation when there is no scrollbar', () => {
    mockViewportWidths(1024, 1024);

    const { unmount } = renderHook(() => useBodyScrollLock(true));

    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.paddingRight).toBe('');

    unmount();

    expect(document.body.style.overflow).toBe('');
  });

  it('preserves scroll lock and padding compensation across nested locks', () => {
    mockViewportWidths(1280, 1272);

    const outer = renderHook(({ locked }) => useBodyScrollLock(locked), {
      initialProps: { locked: true },
    });
    const inner = renderHook(({ locked }) => useBodyScrollLock(locked), {
      initialProps: { locked: true },
    });

    expect(document.body.dataset.scrollLockCount).toBe('2');
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.paddingRight).toBe('8px');

    // Closing inner modal should keep outer lock and padding intact
    inner.rerender({ locked: false });
    expect(document.body.dataset.scrollLockCount).toBe('1');
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.paddingRight).toBe('8px');

    // Closing outer modal restores body styles
    outer.rerender({ locked: false });
    expect(document.body.dataset.scrollLockCount).toBeUndefined();
    expect(document.body.style.overflow).toBe('');
    expect(document.body.style.paddingRight).toBe('');
  });
});
