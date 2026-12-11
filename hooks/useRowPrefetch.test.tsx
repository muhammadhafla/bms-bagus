import { renderHook, act } from '@testing-library/react';
import type { PointerEvent } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useRowPrefetch } from './useRowPrefetch';

describe('useRowPrefetch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces mouse pointerEnter by delayMs and fires prefetchFn once', () => {
    const prefetchFn = vi.fn();
    const { result } = renderHook(() => useRowPrefetch<string>(prefetchFn, 150));

    act(() => {
      result.current.getRowPrefetchProps('tx-1').onPointerEnter({
        pointerType: 'mouse',
      } as PointerEvent);
    });

    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(prefetchFn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(prefetchFn).toHaveBeenCalledTimes(1);
    expect(prefetchFn).toHaveBeenCalledWith('tx-1');
  });

  it('ignores touch and pen pointerEnter events to prevent scroll request spam', () => {
    const prefetchFn = vi.fn();
    const { result } = renderHook(() => useRowPrefetch<string>(prefetchFn, 150));

    act(() => {
      result.current.getRowPrefetchProps('tx-touch').onPointerEnter({
        pointerType: 'touch',
      } as PointerEvent);
      result.current.getRowPrefetchProps('tx-pen').onPointerEnter({
        pointerType: 'pen',
      } as PointerEvent);
      vi.advanceTimersByTime(300);
    });

    expect(prefetchFn).not.toHaveBeenCalled();
  });

  it('cancels pending prefetch on pointerLeave before delay expires', () => {
    const prefetchFn = vi.fn();
    const { result } = renderHook(() => useRowPrefetch<string>(prefetchFn, 150));

    const props = result.current.getRowPrefetchProps('tx-1');
    act(() => {
      props.onPointerEnter({ pointerType: 'mouse' } as PointerEvent);
      vi.advanceTimersByTime(80);
      props.onPointerLeave();
      vi.advanceTimersByTime(200);
    });

    expect(prefetchFn).not.toHaveBeenCalled();
  });

  it('supports keyboard focus scheduling and blur cancellation', () => {
    const prefetchFn = vi.fn();
    const { result } = renderHook(() => useRowPrefetch<string>(prefetchFn, 150));

    const props = result.current.getRowPrefetchProps('tx-focus');
    act(() => {
      props.onFocus();
      vi.advanceTimersByTime(50);
      props.onBlur();
      vi.advanceTimersByTime(200);
    });
    expect(prefetchFn).not.toHaveBeenCalled();

    act(() => {
      props.onFocus();
      vi.advanceTimersByTime(150);
    });
    expect(prefetchFn).toHaveBeenCalledWith('tx-focus');
  });

  it('clears pending timer on unmount', () => {
    const prefetchFn = vi.fn();
    const { result, unmount } = renderHook(() => useRowPrefetch<string>(prefetchFn, 150));

    act(() => {
      result.current.getRowPrefetchProps('tx-unmount').onPointerEnter({
        pointerType: 'mouse',
      } as PointerEvent);
      vi.advanceTimersByTime(100);
    });

    unmount();

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(prefetchFn).not.toHaveBeenCalled();
  });
});
