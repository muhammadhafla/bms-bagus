import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  html5StartMock,
  html5StopMock,
  html5ClearMock,
  html5GetCamerasMock,
  html5ConstructorSpy,
  html5SuccessCallbackRef,
} = vi.hoisted(() => ({
  html5StartMock: vi.fn(),
  html5StopMock: vi.fn(),
  html5ClearMock: vi.fn(),
  html5GetCamerasMock: vi.fn(),
  html5ConstructorSpy: vi.fn(),
  html5SuccessCallbackRef: { current: null as ((text: string) => void) | null },
}));

vi.mock('html5-qrcode', () => {
  class MockHtml5Qrcode {
    isScanning = true;
    constructor(elementId: string, config?: unknown) {
      html5ConstructorSpy(elementId, config);
    }
    start(
      cameraIdOrConfig: unknown,
      config: unknown,
      onSuccess: (decodedText: string) => void,
    ) {
      html5SuccessCallbackRef.current = onSuccess;
      return html5StartMock(cameraIdOrConfig, config, onSuccess);
    }
    stop() {
      this.isScanning = false;
      return html5StopMock();
    }
    clear() {
      return html5ClearMock();
    }
    getRunningTrackCapabilities() {
      return {};
    }
    static getCameras() {
      return html5GetCamerasMock();
    }
  }

  return {
    Html5Qrcode: MockHtml5Qrcode,
    Html5QrcodeSupportedFormats: {
      QR_CODE: 0,
      CODE_128: 1,
      EAN_13: 2,
      EAN_8: 3,
      UPC_A: 4,
      UPC_E: 5,
      CODE_39: 6,
    },
  };
});

vi.mock('@/hooks/useHaptic', () => ({
  useHaptic: () => ({
    light: vi.fn(),
    medium: vi.fn(),
    heavy: vi.fn(),
    success: vi.fn(),
  }),
}));

vi.mock('@/lib/utils/scannerBeep', () => ({
  unlockScannerAudio: vi.fn(),
  playScanSuccessBeep: vi.fn(),
  playScanErrorBeep: vi.fn(),
}));

import { playScanSuccessBeep } from '@/lib/utils/scannerBeep';
import { MobileQrScannerModal } from './MobileQrScannerModal';

describe('MobileQrScannerModal', () => {
  const originalBarcodeDetector = (window as unknown as { BarcodeDetector?: unknown })
    .BarcodeDetector;
  const originalMediaDevices = navigator.mediaDevices;
  const originalRaf = window.requestAnimationFrame;
  const originalCancelRaf = window.cancelAnimationFrame;

  let rafCallbacks: Array<(ts: number) => void> = [];
  let trackStopMock: ReturnType<typeof vi.fn>;
  let applyConstraintsMock: ReturnType<typeof vi.fn>;
  let detectMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.removeItem('scanner_sound_muted');
    rafCallbacks = [];
    html5SuccessCallbackRef.current = null;
    html5StartMock.mockResolvedValue(undefined);
    html5StopMock.mockResolvedValue(undefined);
    html5ClearMock.mockResolvedValue(undefined);
    html5GetCamerasMock.mockResolvedValue([{ id: 'cam-1', label: 'Back Camera' }]);

    trackStopMock = vi.fn();
    applyConstraintsMock = vi.fn().mockResolvedValue(undefined);
    detectMock = vi.fn().mockResolvedValue([]);

    Object.defineProperty(HTMLVideoElement.prototype, 'play', {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'pause', {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'readyState', {
      configurable: true,
      get: () => 4,
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
      configurable: true,
      get: () => 1280,
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
      configurable: true,
      get: () => 720,
    });

    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: trackStopMock }],
          getVideoTracks: () => [
            {
              stop: trackStopMock,
              applyConstraints: applyConstraintsMock,
              getSettings: () => ({ deviceId: 'cam-1' }),
              getCapabilities: () => ({
                torch: true,
                zoom: { min: 1, max: 4 },
                focusMode: ['continuous', 'single-shot'],
                exposureMode: ['continuous'],
              }),
            },
          ],
        }),
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: 'videoinput', deviceId: 'cam-1', label: 'Rear' },
          { kind: 'videoinput', deviceId: 'cam-2', label: 'Front' },
        ]),
      },
    });
  });

  afterEach(() => {
    (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector =
      originalBarcodeDetector;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
    window.requestAnimationFrame = originalRaf;
    window.cancelAnimationFrame = originalCancelRaf;
  });

  function installMockBarcodeDetector(supportedFormats = ['qr_code']) {
    class MockBarcodeDetector {
      static getSupportedFormats = vi.fn().mockResolvedValue(supportedFormats);
      detect = detectMock;
    }
    (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector =
      MockBarcodeDetector;
  }

  it('uses native BarcodeDetector, filters out-of-ROI barcodes, and accepts in-ROI barcode in single mode', async () => {
    installMockBarcodeDetector(['qr_code']);
    const onClose = vi.fn();
    const onScan = vi.fn().mockResolvedValue({ status: 'success', message: 'OK' });

    render(<MobileQrScannerModal onClose={onClose} onScan={onScan} defaultMode="single" />);

    await waitFor(() => {
      expect(rafCallbacks.length).toBeGreaterThan(0);
    });

    // First frame: barcode is outside the viewfinder ROI (top-left corner cx=0.05, cy=0.05)
    detectMock.mockResolvedValueOnce([
      {
        rawValue: 'QR-OUTSIDE',
        boundingBox: { x: 20, y: 10, width: 80, height: 80 },
      },
    ]);

    await act(async () => {
      const cb = rafCallbacks.shift();
      cb?.(100);
      await Promise.resolve();
    });

    expect(onScan).not.toHaveBeenCalled();

    // Second frame: barcode center is inside viewfinder ROI (cx=0.5, cy=0.5)
    detectMock.mockResolvedValueOnce([
      {
        rawValue: 'QR-INSIDE',
        boundingBox: { x: 590, y: 310, width: 100, height: 100 },
      },
    ]);

    await act(async () => {
      const cb = rafCallbacks.shift();
      cb?.(200);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(onScan).toHaveBeenCalledWith('QR-INSIDE', 'single');
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(trackStopMock).toHaveBeenCalled();
    expect(html5ConstructorSpy).not.toHaveBeenCalled();
  });

  it('falls back to html5-qrcode when BarcodeDetector is unavailable or unsupported', async () => {
    installMockBarcodeDetector([]); // empty supported formats triggers fallback
    const onClose = vi.fn();
    const onScan = vi.fn();

    render(<MobileQrScannerModal onClose={onClose} onScan={onScan} />);

    await waitFor(() => {
      expect(html5ConstructorSpy).toHaveBeenCalled();
      expect(html5StartMock).toHaveBeenCalled();
    });

    const [, config] = html5ConstructorSpy.mock.calls[0];
    expect(config).toMatchObject({
      formatsToSupport: [0], // QR_CODE
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    });
  });

  it('supports mode toggle, continuous cooldown deduplication, and status banner', async () => {
    delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    const onClose = vi.fn();
    const onScan = vi
      .fn()
      .mockResolvedValueOnce({ status: 'success', message: 'Item A masuk' })
      .mockResolvedValueOnce({ status: 'duplicate', message: 'Item B duplikat' });

    render(
      <MobileQrScannerModal
        onClose={onClose}
        onScan={onScan}
        defaultMode="single"
        allowModeToggle={true}
        cooldownMs={2000}
      />,
    );

    await waitFor(() => {
      expect(html5SuccessCallbackRef.current).not.toBeNull();
    });

    // Switch to continuous mode without restarting camera
    fireEvent.click(screen.getByRole('button', { name: /Scan Beruntun/i }));
    expect(html5StartMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      html5SuccessCallbackRef.current?.('QR-A');
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Item A masuk');
      expect(screen.getByTestId('scanner-scan-count')).toHaveTextContent('1 terpindai');
    });
    expect(onClose).not.toHaveBeenCalled();

    // Same QR within cooldown window should be ignored
    await act(async () => {
      html5SuccessCallbackRef.current?.('QR-A');
    });
    expect(onScan).toHaveBeenCalledTimes(1);

    // Different QR should still be processed
    await act(async () => {
      html5SuccessCallbackRef.current?.('QR-B');
    });

    await waitFor(() => {
      expect(onScan).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('status')).toHaveTextContent('Item B duplikat');
    });
    // Duplicate shouldn't increment scan count
    expect(screen.getByTestId('scanner-scan-count')).toHaveTextContent('1 terpindai');
    expect(screen.getByTestId('recent-scans-tray')).toHaveTextContent('Item A masuk');
    expect(screen.getByTestId('recent-scans-tray')).toHaveTextContent('×1');
  });

  it('toggles quick zoom 1x/2x when supported by native track capabilities', async () => {
    installMockBarcodeDetector(['qr_code']);

    render(<MobileQrScannerModal onClose={vi.fn()} onScan={vi.fn()} />);

    const zoomBtn = await screen.findByRole('button', { name: /Ubah zoom kamera/i });
    expect(zoomBtn).toHaveTextContent('1×');

    fireEvent.click(zoomBtn);

    await waitFor(() => {
      expect(applyConstraintsMock).toHaveBeenCalledWith({
        advanced: [{ zoom: 2 }],
      });
      expect(zoomBtn).toHaveTextContent('2×');
    });
  });

  it('triggers onManualInput from Ketik Manual and from not_found banner Cari action', async () => {
    delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    const onManualInput = vi.fn();
    const onScan = vi
      .fn()
      .mockResolvedValue({ status: 'not_found', message: 'QR "UNKNOWN-99" tidak ditemukan' });

    render(
      <MobileQrScannerModal
        onClose={vi.fn()}
        onScan={onScan}
        onManualInput={onManualInput}
        defaultMode="continuous"
      />,
    );

    await waitFor(() => {
      expect(html5SuccessCallbackRef.current).not.toBeNull();
    });

    await act(async () => {
      html5SuccessCallbackRef.current?.('UNKNOWN-99');
    });

    const cariBtn = await screen.findByRole('button', { name: /Cari/i });
    fireEvent.click(cariBtn);

    await waitFor(() => {
      expect(onManualInput).toHaveBeenCalledWith('UNKNOWN-99');
    });

    fireEvent.click(screen.getByRole('button', { name: /Ketik Manual/i }));
    await waitFor(() => {
      expect(onManualInput).toHaveBeenCalledWith(undefined);
    });
  });

  it('persists mute toggle in localStorage and suppresses beep when muted', async () => {
    delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    const onScan = vi.fn().mockResolvedValue({ status: 'success', message: 'Barang A masuk' });

    render(
      <MobileQrScannerModal
        onClose={vi.fn()}
        onScan={onScan}
        defaultMode="continuous"
      />,
    );

    await waitFor(() => {
      expect(html5SuccessCallbackRef.current).not.toBeNull();
    });

    const muteBtn = screen.getByRole('button', { name: /Matikan suara konfirmasi/i });
    fireEvent.click(muteBtn);

    expect(window.localStorage.getItem('scanner_sound_muted')).toBe('true');
    expect(screen.getByRole('button', { name: /Nyalakan suara konfirmasi/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await act(async () => {
      html5SuccessCallbackRef.current?.('QR-MUTED');
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Barang A masuk');
    });
    expect(playScanSuccessBeep).not.toHaveBeenCalled();
  });

  it('shows immediate "Memproses..." banner before async onScan resolves', async () => {
    delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    let resolveScan!: (val: { status: 'success'; message: string }) => void;
    const onScan = vi.fn(
      () =>
        new Promise<{ status: 'success'; message: string }>((resolve) => {
          resolveScan = resolve;
        }),
    );

    render(
      <MobileQrScannerModal
        onClose={vi.fn()}
        onScan={onScan}
        defaultMode="continuous"
      />,
    );

    await waitFor(() => {
      expect(html5SuccessCallbackRef.current).not.toBeNull();
    });

    act(() => {
      html5SuccessCallbackRef.current?.('QR-FAST');
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Memproses QR-FAST...');
    });
    expect(playScanSuccessBeep).not.toHaveBeenCalled();

    await act(async () => {
      resolveScan({ status: 'success', message: 'Kopi Sachet ditambahkan' });
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Kopi Sachet ditambahkan');
      expect(playScanSuccessBeep).toHaveBeenCalledTimes(1);
    });
  });

  it('applies continuous autofocus on start and triggers single-shot refocus on viewport tap', async () => {
    installMockBarcodeDetector(['qr_code']);

    render(<MobileQrScannerModal onClose={vi.fn()} onScan={vi.fn()} />);

    await waitFor(() => {
      expect(applyConstraintsMock).toHaveBeenCalledWith({
        advanced: [{ focusMode: 'continuous', exposureMode: 'continuous' }],
      });
    });

    const videoEl = document.querySelector('video');
    expect(videoEl).not.toBeNull();

    fireEvent.click(videoEl!.parentElement!, { clientX: 120, clientY: 160 });

    await waitFor(() => {
      expect(screen.getByTestId('tap-to-focus-ring')).toBeInTheDocument();
      expect(applyConstraintsMock).toHaveBeenCalledWith({
        advanced: [{ focusMode: 'single-shot' }],
      });
    });
  });

  it('stops camera stream on visibilitychange hidden and unmount', async () => {
    installMockBarcodeDetector(['qr_code']);
    const onClose = vi.fn();

    const { unmount } = render(
      <MobileQrScannerModal onClose={onClose} onScan={vi.fn()} />,
    );

    await waitFor(() => {
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(trackStopMock).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    unmount();
  });

  it('marks root dialog portal with data-top-layer-overlay and pointer-events-auto', async () => {
    installMockBarcodeDetector(['qr_code']);
    render(<MobileQrScannerModal onClose={vi.fn()} onScan={vi.fn()} />);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('data-top-layer-overlay', 'true');
    expect(dialog.className).toContain('pointer-events-auto');
  });
});
