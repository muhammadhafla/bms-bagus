import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBackButtonGuard } from './useBackButtonGuard';
import {
  getActiveOverlayCount,
  resetOverlayBackManagerForTests,
} from '@/lib/navigation/overlayBackManager';

function mockMobileMatchMedia() {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === '(max-width: 1023px)',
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

function Harness({ open, onBack }: { open: boolean; onBack: () => 'close' | 'keep' | void }) {
  useBackButtonGuard(open, { onBack });
  return null;
}

describe('useBackButtonGuard', () => {
  beforeEach(() => {
    resetOverlayBackManagerForTests();
    mockMobileMatchMedia();
    window.history.replaceState({ __NA: true }, '', '/purchasing');
  });

  afterEach(() => {
    resetOverlayBackManagerForTests();
    vi.restoreAllMocks();
  });

  it('does not re-push or call history.back() when inline onBack changes across re-renders', async () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    const { rerender, unmount } = render(<Harness open={true} onBack={() => 'close'} />);
    expect(pushSpy).toHaveBeenCalledTimes(1);

    rerender(<Harness open={true} onBack={() => 'close'} />);
    rerender(<Harness open={true} onBack={() => 'keep'} />);
    await Promise.resolve();

    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(backSpy).not.toHaveBeenCalled();
    expect(getActiveOverlayCount()).toBe(1);

    unmount();
    await Promise.resolve();
    expect(backSpy).toHaveBeenCalledTimes(1);
  });

  it('calls the latest onBack callback on popstate without re-registering', async () => {
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const first = vi.fn(() => 'close' as const);
    const second = vi.fn(() => 'close' as const);

    const { rerender } = render(<Harness open={true} onBack={first} />);
    rerender(<Harness open={true} onBack={second} />);

    window.dispatchEvent(new PopStateEvent('popstate'));
    await Promise.resolve();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(backSpy).not.toHaveBeenCalled();
    expect(getActiveOverlayCount()).toBe(0);
  });
});
