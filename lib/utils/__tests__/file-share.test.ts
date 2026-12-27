import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { downloadOrShareFile } from '../file-share';

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(() => 'toast-1'),
    success: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  },
}));

describe('downloadOrShareFile', () => {
  const originalFetch = global.fetch;
  const originalMatchMedia = window.matchMedia;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalShare = navigator.share;
  const originalCanShare = navigator.canShare;

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: vi.fn().mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' })),
    }) as unknown as typeof fetch;
    URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: true }),
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: originalMatchMedia,
    });
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: originalShare,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: originalCanShare,
    });
    vi.restoreAllMocks();
  });

  it('falls back to download when navigator.share throws NotAllowedError and emits single custom toast', async () => {
    const shareErr = new Error('Gesture expired');
    shareErr.name = 'NotAllowedError';
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn(() => true),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn().mockRejectedValue(shareErr),
    });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onAction = vi.fn();

    const ok = await downloadOrShareFile(
      '/api/export/purchasing/inquiry/1',
      'Inquiry_INQ-1_PT-Maju.pdf',
      'INQ/1',
      'application/pdf',
      {
        successMessage: 'PDF INQ/1 siap dikirim.',
        duration: 15000,
        successAction: { label: 'Tandai Terkirim', onClick: onAction },
      },
    );

    expect(ok).toBe(true);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('PDF INQ/1 siap dikirim.', {
      id: 'toast-1',
      duration: 15000,
      action: { label: 'Tandai Terkirim', onClick: onAction },
    });
    warnSpy.mockRestore();
  });

  it('returns false without error toast or download when user aborts share sheet', async () => {
    const abortErr = new Error('Cancelled');
    abortErr.name = 'AbortError';
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn(() => true),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn().mockRejectedValue(abortErr),
    });

    const ok = await downloadOrShareFile(
      '/api/export/purchasing/inquiry/1',
      'Inquiry_INQ-1_PT-Maju.pdf',
      'INQ/1',
    );

    expect(ok).toBe(false);
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('rejects cross-origin and protocol-relative URLs without calling fetch', async () => {
    const okExternal = await downloadOrShareFile(
      'https://evil.example.com/report.pdf',
      'report.pdf',
      'Report',
    );
    const okProtoRel = await downloadOrShareFile(
      '//evil.example.com/report.pdf',
      'report.pdf',
      'Report',
    );

    expect(okExternal).toBe(false);
    expect(okProtoRel).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(2);
  });
});
