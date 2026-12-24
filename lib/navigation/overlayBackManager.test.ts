import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearOverlaysOnRouteChange,
  getActiveOverlayCount,
  registerOverlay,
  resetOverlayBackManagerForTests,
  shouldEnableBackGuard,
  unregisterOverlay,
} from './overlayBackManager';

function mockMatchMedia(matchesMap: Record<string, boolean>) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: Boolean(matchesMap[query]),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('overlayBackManager', () => {
  beforeEach(() => {
    resetOverlayBackManagerForTests();
    window.history.replaceState({ __NA: true, tree: ['root'] }, '', '/purchasing');
  });

  afterEach(() => {
    resetOverlayBackManagerForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('shouldEnableBackGuard', () => {
    it('returns true on mobile viewport (<= 1023px)', () => {
      mockMatchMedia({ '(max-width: 1023px)': true });
      expect(shouldEnableBackGuard()).toBe(true);
    });

    it('returns true on touch tablet without hover (pointer: coarse and hover: none)', () => {
      mockMatchMedia({
        '(max-width: 1023px)': false,
        '(pointer: coarse) and (hover: none)': true,
      });
      expect(shouldEnableBackGuard()).toBe(true);
    });

    it('returns false on desktop browser and desktop standalone PWA', () => {
      mockMatchMedia({
        '(max-width: 1023px)': false,
        '(pointer: coarse) and (hover: none)': false,
        '(display-mode: standalone)': true,
      });
      expect(shouldEnableBackGuard()).toBe(false);
    });
  });

  it('preserves Next.js internal history.state keys when pushing overlay token', () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');

    registerOverlay('ocr-1', () => 'close');

    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(window.history.state).toMatchObject({
      __NA: true,
      tree: ['root'],
      __bmsOverlayId: 'ocr-1',
    });
    expect(getActiveOverlayCount()).toBe(1);
  });

  it('handles LIFO ordering across nested overlays', () => {
    const order: string[] = [];
    registerOverlay('modal-a', () => {
      order.push('a');
      return 'close';
    });
    registerOverlay('lightbox-b', () => {
      order.push('b');
      return 'close';
    });

    expect(getActiveOverlayCount()).toBe(2);

    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(order).toEqual(['b']);
    expect(getActiveOverlayCount()).toBe(1);

    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(order).toEqual(['b', 'a']);
    expect(getActiveOverlayCount()).toBe(0);
  });

  it('re-pushes sentinel token when onBack returns keep', () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');
    const onBack = vi.fn(() => 'keep' as const);

    registerOverlay('ocr-1', onBack);
    expect(pushSpy).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(pushSpy).toHaveBeenCalledTimes(2);
    expect(window.history.state).toMatchObject({
      __NA: true,
      __bmsOverlayId: 'ocr-1',
    });
    expect(getActiveOverlayCount()).toBe(1);
  });

  it('coalesces close -> reopen in the same tick using replaceState (Strict Mode safe)', async () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    registerOverlay('overlay-a', () => 'close');
    unregisterOverlay('overlay-a');
    registerOverlay('overlay-b', () => 'close');

    await Promise.resolve();

    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(replaceSpy).toHaveBeenCalledTimes(1);
    expect(backSpy).not.toHaveBeenCalled();
    expect(window.history.state).toMatchObject({
      __NA: true,
      __bmsOverlayId: 'overlay-b',
    });
    expect(getActiveOverlayCount()).toBe(1);
  });

  it('skips dead/orphaned middle-of-stack overlay slots on subsequent popstate', () => {
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const onBackA = vi.fn(() => 'close' as const);
    const onBackB = vi.fn(() => 'close' as const);

    registerOverlay('overlay-a', onBackA);
    registerOverlay('overlay-b', onBackB);

    // Parent A unmounts while child B is still open
    unregisterOverlay('overlay-a');
    expect(backSpy).not.toHaveBeenCalled();
    expect(getActiveOverlayCount()).toBe(1);

    // User presses Back: closes B
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBackB).toHaveBeenCalledTimes(1);
    expect(getActiveOverlayCount()).toBe(0);

    // Browser lands on orphaned A slot -> automatically skipped via history.back()
    window.history.replaceState({ __NA: true, __bmsOverlayId: 'overlay-a' }, '', '/purchasing');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBackA).not.toHaveBeenCalled();
    expect(backSpy).toHaveBeenCalledTimes(1);
  });

  it('suppresses self-initiated popstate and resets counter on timeout safety net', async () => {
    vi.useFakeTimers();
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    registerOverlay('overlay-a', () => 'close');
    unregisterOverlay('overlay-a');
    await Promise.resolve();

    expect(backSpy).toHaveBeenCalledTimes(1);

    // Simulate WebView swallowing history.back() without firing popstate
    vi.advanceTimersByTime(600);

    const onBackB = vi.fn(() => 'close' as const);
    registerOverlay('overlay-b', onBackB);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBackB).toHaveBeenCalledTimes(1);
  });

  it('preserves active overlays on same-pathname updates and clears on route change without back()', async () => {
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    registerOverlay('filter-modal', () => 'close');

    // Query-param router.replace keeps same pathname -> keep overlay
    clearOverlaysOnRouteChange('/purchasing');
    expect(getActiveOverlayCount()).toBe(1);

    // Route change via <Link> -> clear without calling history.back()
    window.history.replaceState({ __NA: true }, '', '/admin/ocr-settings');
    clearOverlaysOnRouteChange('/admin/ocr-settings');
    unregisterOverlay('filter-modal');
    await Promise.resolve();

    expect(getActiveOverlayCount()).toBe(0);
    expect(backSpy).not.toHaveBeenCalled();
  });

  it('swallows SecurityError thrown by restricted WebView pushState', () => {
    vi.spyOn(window.history, 'pushState').mockImplementation(() => {
      throw new DOMException('SecurityError', 'SecurityError');
    });

    expect(() => registerOverlay('ocr-safe', () => 'close')).not.toThrow();
    expect(getActiveOverlayCount()).toBe(1);
  });
});
