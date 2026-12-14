'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  IconAlertCircle,
  IconBolt,
  IconBoltOff,
  IconCamera,
  IconCameraRotate,
  IconCheck,
  IconQrcode,
  IconRepeat,
  IconScan,
  IconX,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/Button/Button';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import { useHaptic } from '@/hooks/useHaptic';
import { playScanErrorBeep, playScanSuccessBeep } from '@/lib/utils/scannerBeep';

export type ScannerMode = 'single' | 'continuous';

export type CameraScanFormat =
  | 'qr_code'
  | 'code_128'
  | 'ean_13'
  | 'ean_8'
  | 'upc_a'
  | 'upc_e'
  | 'code_39';

export interface ScanResultFeedback {
  status: 'success' | 'duplicate' | 'not_found' | 'error';
  message: string;
}

export interface MobileQrScannerModalProps {
  onClose: () => void;
  onScan: (
    decodedText: string,
    mode: ScannerMode,
  ) => Promise<ScanResultFeedback | void> | ScanResultFeedback | void;
  title?: string;
  subtitle?: string;
  defaultMode?: ScannerMode;
  allowModeToggle?: boolean;
  formats?: CameraScanFormat[];
  cooldownMs?: number;
}

interface NativeDetectedBarcode {
  rawValue?: string;
  boundingBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

interface NativeBarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

interface Html5QrcodeInstance {
  isScanning?: boolean;
  start: (
    cameraIdOrConfig: string | { facingMode: string },
    configuration: Record<string, unknown>,
    qrCodeSuccessCallback: (decodedText: string) => void,
    qrCodeErrorCallback: () => void,
  ) => Promise<unknown>;
  stop: () => Promise<unknown>;
  clear: () => void | Promise<void>;
  getRunningTrackCapabilities?: () => Record<string, unknown>;
  applyVideoConstraints?: (constraints: MediaTrackConstraints) => Promise<void>;
}

const DEFAULT_FORMATS: CameraScanFormat[] = ['qr_code'];
const NATIVE_DETECT_INTERVAL_MS = 58; // ~17 fps

function getNativeBarcodeDetectorConstructor(): NativeBarcodeDetectorConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    BarcodeDetector?: NativeBarcodeDetectorConstructor;
  };
  return typeof win.BarcodeDetector === 'function' ? win.BarcodeDetector : null;
}

function isInsideViewfinderRoi(
  box: NativeDetectedBarcode['boundingBox'],
  videoWidth: number,
  videoHeight: number,
): boolean {
  if (!box || videoWidth <= 0 || videoHeight <= 0) return true;
  const cx = (box.x + box.width / 2) / videoWidth;
  const cy = (box.y + box.height / 2) / videoHeight;
  return cx >= 0.12 && cx <= 0.88 && cy >= 0.15 && cy <= 0.85;
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name || '';
  const msg = (err as { message?: string }).message || '';
  return (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    /permission|ditolak|denied/i.test(msg)
  );
}

export function MobileQrScannerModal({
  onClose,
  onScan,
  title = 'Pindai QR Code',
  subtitle = 'Arahkan kamera ke QR Code pada label',
  defaultMode = 'single',
  allowModeToggle = true,
  formats = DEFAULT_FORMATS,
  cooldownMs = 1800,
}: MobileQrScannerModalProps) {
  useBodyScrollLock(true);

  const rawId = useId();
  const readerId = `qr-reader-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const haptic = useHaptic();

  const [mode, setMode] = useState<ScannerMode>(defaultMode);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [hasTorch, setHasTorch] = useState(false);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [activeEngine, setActiveEngine] = useState<'native' | 'html5' | null>(null);
  const [scanCount, setScanCount] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<ScanResultFeedback | null>(null);

  const modeRef = useRef<ScannerMode>(defaultMode);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const hapticRef = useRef(haptic);
  const formatsRef = useRef(formats);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const html5ScannerRef = useRef<Html5QrcodeInstance | null>(null);

  const isMountedRef = useRef(true);
  const isStoppingRef = useRef(false);
  const isHandlingRef = useRef(false);
  const runSeqRef = useRef(0);
  const lastScannedAtRef = useRef<Map<string, number>>(new Map());
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  onScanRef.current = onScan;
  onCloseRef.current = onClose;
  hapticRef.current = haptic;
  formatsRef.current = formats;

  const isQrOnly = formats.length === 1 && formats[0] === 'qr_code';

  const handleModeChange = useCallback((nextMode: ScannerMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const stopScanner = useCallback(async () => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;

    try {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore track stop failure
          }
        });
        mediaStreamRef.current = null;
      }

      if (videoRef.current) {
        try {
          videoRef.current.pause();
          videoRef.current.srcObject = null;
        } catch {
          // ignore cleanup failure
        }
      }

      if (html5ScannerRef.current) {
        const scanner = html5ScannerRef.current;
        html5ScannerRef.current = null;
        if (scanner.isScanning) {
          await scanner.stop();
        }
        await scanner.clear();
      }
    } catch (err) {
      console.debug('Error stopping scanner:', err);
    } finally {
      isStoppingRef.current = false;
      if (isMountedRef.current) {
        setIsTorchOn(false);
        setHasTorch(false);
      }
    }
  }, []);

  const handleDecodedText = useCallback(
    async (rawText: string) => {
      const code = rawText.trim();
      if (!code || !isMountedRef.current || isHandlingRef.current) return;

      const currentMode = modeRef.current;
      if (currentMode === 'continuous') {
        const prevTime = lastScannedAtRef.current.get(code);
        if (prevTime !== undefined && Date.now() - prevTime < cooldownMs) {
          return;
        }
      }

      isHandlingRef.current = true;
      lastScannedAtRef.current.set(code, Date.now());

      try {
        const result = await onScanRef.current(code, currentMode);
        if (!isMountedRef.current) return;

        const feedback: ScanResultFeedback = result ?? {
          status: 'success',
          message: `Terpindai: ${code}`,
        };

        if (feedback.status === 'success') {
          hapticRef.current.success();
          playScanSuccessBeep();
          setScanCount((prev) => prev + 1);
        } else {
          hapticRef.current.heavy();
          playScanErrorBeep();
        }

        setLastFeedback(feedback);

        if (feedbackTimerRef.current) {
          clearTimeout(feedbackTimerRef.current);
        }

        if (currentMode === 'single') {
          await stopScanner();
          if (isMountedRef.current) {
            onCloseRef.current();
          }
          return;
        }

        feedbackTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setLastFeedback(null);
          }
        }, 2600);
      } catch (err) {
        if (!isMountedRef.current) return;
        hapticRef.current.heavy();
        playScanErrorBeep();
        setLastFeedback({
          status: 'error',
          message: err instanceof Error ? err.message : 'Gagal memproses hasil scan.',
        });
      } finally {
        isHandlingRef.current = false;
      }
    },
    [cooldownMs, stopScanner],
  );

  const startHtml5Scanner = useCallback(
    async (runSeq: number, cameraId?: string) => {
      const mod = await import('html5-qrcode');
      if (!isMountedRef.current || runSeq !== runSeqRef.current) return;

      const { Html5Qrcode, Html5QrcodeSupportedFormats } = mod;
      if (!Html5Qrcode) {
        throw new Error('Gagal memuat pustaka scanner kamera.');
      }

      const formatMap: Record<CameraScanFormat, number | undefined> = {
        qr_code: Html5QrcodeSupportedFormats?.QR_CODE,
        code_128: Html5QrcodeSupportedFormats?.CODE_128,
        ean_13: Html5QrcodeSupportedFormats?.EAN_13,
        ean_8: Html5QrcodeSupportedFormats?.EAN_8,
        upc_a: Html5QrcodeSupportedFormats?.UPC_A,
        upc_e: Html5QrcodeSupportedFormats?.UPC_E,
        code_39: Html5QrcodeSupportedFormats?.CODE_39,
      };

      const formatsToSupport = formatsRef.current
        .map((fmt) => formatMap[fmt])
        .filter((val): val is number => typeof val === 'number');

      const scanner = new Html5Qrcode(readerId, {
        formatsToSupport: formatsToSupport.length > 0 ? formatsToSupport : undefined,
        verbose: false,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      }) as unknown as Html5QrcodeInstance;

      html5ScannerRef.current = scanner;
      setActiveEngine('html5');

      const qrOnlyMode =
        formatsRef.current.length === 1 && formatsRef.current[0] === 'qr_code';

      const scanConfig: Record<string, unknown> = {
        fps: 15,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
          if (qrOnlyMode) {
            const size = Math.max(160, Math.floor(minEdge * 0.7));
            return { width: size, height: size };
          }
          return {
            width: Math.max(200, Math.floor(minEdge * 0.85)),
            height: Math.max(120, Math.floor(minEdge * 0.55)),
          };
        },
        aspectRatio: 1.0,
        videoConstraints: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: 'environment' }),
        },
      };

      const onSuccess = (decodedText: string) => {
        void handleDecodedText(decodedText);
      };

      if (cameraId) {
        await scanner.start(cameraId, scanConfig, onSuccess, () => {});
        if (isMountedRef.current) setSelectedCameraId(cameraId);
      } else {
        try {
          await scanner.start({ facingMode: 'environment' }, scanConfig, onSuccess, () => {});
        } catch {
          const devices = await Html5Qrcode.getCameras();
          if (!devices || devices.length === 0) {
            throw new Error('Tidak ada perangkat kamera yang terdeteksi.');
          }
          await scanner.start(devices[0].id, scanConfig, onSuccess, () => {});
          if (isMountedRef.current) setSelectedCameraId(devices[0].id);
        }
      }

      if (!isMountedRef.current || runSeq !== runSeqRef.current) {
        await stopScanner();
        return;
      }

      try {
        const devices = await Html5Qrcode.getCameras();
        if (isMountedRef.current && devices && devices.length > 0) {
          setCameras(devices.map((d) => ({ id: d.id, label: d.label || 'Kamera' })));
        }
      } catch {
        // ignore secondary camera enumeration failure
      }

      try {
        const caps = scanner.getRunningTrackCapabilities?.();
        if (isMountedRef.current && caps && 'torch' in caps) {
          setHasTorch(true);
        }
      } catch {
        if (isMountedRef.current) setHasTorch(false);
      }
    },
    [handleDecodedText, readerId, stopScanner],
  );

  const startNativeScanner = useCallback(
    async (runSeq: number, cameraId?: string): Promise<boolean> => {
      const DetectorCtor = getNativeBarcodeDetectorConstructor();
      if (
        !DetectorCtor ||
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        return false;
      }

      let supportedFormats: string[] = [];
      if (typeof DetectorCtor.getSupportedFormats === 'function') {
        try {
          supportedFormats = await DetectorCtor.getSupportedFormats();
        } catch {
          return false;
        }
      } else {
        supportedFormats = ['qr_code'];
      }

      const usableFormats = formatsRef.current.filter((fmt) =>
        supportedFormats.includes(fmt),
      );
      if (usableFormats.length === 0) {
        return false;
      }

      let detector: NativeBarcodeDetectorInstance;
      try {
        detector = new DetectorCtor({ formats: usableFormats });
      } catch {
        return false;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: cameraId
            ? {
                deviceId: { exact: cameraId },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
          audio: false,
        });
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          throw err;
        }
        return false;
      }

      if (!isMountedRef.current || runSeq !== runSeqRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return true;
      }

      mediaStreamRef.current = stream;
      setActiveEngine('native');

      const videoEl = videoRef.current;
      if (!videoEl) {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        return false;
      }

      videoEl.srcObject = stream;
      try {
        await videoEl.play();
      } catch {
        // Some mobile browsers auto-play with muted+playsInline even if play() rejects in tests
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        try {
          const settings = videoTrack.getSettings?.();
          if (settings?.deviceId && isMountedRef.current) {
            setSelectedCameraId(settings.deviceId);
          }
          const caps = videoTrack.getCapabilities?.() as
            | (MediaTrackCapabilities & { torch?: boolean })
            | undefined;
          if (caps && 'torch' in caps && isMountedRef.current) {
            setHasTorch(Boolean(caps.torch));
          }
        } catch {
          // ignore capability read failure
        }
      }

      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = allDevices
            .filter((d) => d.kind === 'videoinput')
            .map((d, idx) => ({
              id: d.deviceId,
              label: d.label || `Kamera ${idx + 1}`,
            }));
          if (isMountedRef.current && videoInputs.length > 0) {
            setCameras(videoInputs);
          }
        } catch {
          // ignore enumerateDevices failure
        }
      }

      let lastDetectAt = 0;
      let detectInFlight = false;
      let hasSucceededOnce = false;

      const detectLoop = (timestamp: number) => {
        if (
          !isMountedRef.current ||
          runSeq !== runSeqRef.current ||
          !mediaStreamRef.current
        ) {
          return;
        }

        if (
          !detectInFlight &&
          !isHandlingRef.current &&
          videoEl.readyState >= 2 &&
          videoEl.videoWidth > 0 &&
          timestamp - lastDetectAt >= NATIVE_DETECT_INTERVAL_MS
        ) {
          lastDetectAt = timestamp;
          detectInFlight = true;

          void detector
            .detect(videoEl)
            .then((barcodes) => {
              hasSucceededOnce = true;
              if (!isMountedRef.current || runSeq !== runSeqRef.current) return;

              const match = barcodes.find(
                (b) =>
                  typeof b.rawValue === 'string' &&
                  b.rawValue.trim().length > 0 &&
                  isInsideViewfinderRoi(
                    b.boundingBox,
                    videoEl.videoWidth,
                    videoEl.videoHeight,
                  ),
              );

              if (match?.rawValue) {
                void handleDecodedText(match.rawValue);
              }
            })
            .catch(async () => {
              if (!hasSucceededOnce && isMountedRef.current && runSeq === runSeqRef.current) {
                // Native BarcodeDetector failed on first frame -> seamless fallback
                await stopScanner();
                try {
                  await startHtml5Scanner(runSeq, cameraId);
                } catch (fallbackErr) {
                  if (isMountedRef.current) {
                    setCameraError(
                      fallbackErr instanceof Error
                        ? fallbackErr.message
                        : 'Gagal memulai kamera.',
                    );
                  }
                }
              }
            })
            .finally(() => {
              detectInFlight = false;
            });
        }

        rafIdRef.current = requestAnimationFrame(detectLoop);
      };

      rafIdRef.current = requestAnimationFrame(detectLoop);
      return true;
    },
    [handleDecodedText, startHtml5Scanner, stopScanner],
  );

  const startScanner = useCallback(
    async (cameraId?: string) => {
      const runSeq = ++runSeqRef.current;
      if (!isMountedRef.current) return;

      setIsInitializing(true);
      setCameraError(null);

      try {
        await stopScanner();
        if (!isMountedRef.current || runSeq !== runSeqRef.current) return;

        const startedNative = await startNativeScanner(runSeq, cameraId);
        if (!startedNative) {
          await startHtml5Scanner(runSeq, cameraId);
        }
      } catch (err) {
        if (!isMountedRef.current || runSeq !== runSeqRef.current) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Izin kamera ditolak atau kamera sedang digunakan aplikasi lain.';
        setCameraError(msg);
      } finally {
        if (isMountedRef.current && runSeq === runSeqRef.current) {
          setIsInitializing(false);
        }
      }
    },
    [startHtml5Scanner, startNativeScanner, stopScanner],
  );

  const toggleTorch = async () => {
    if (!hasTorch) return;
    const nextState = !isTorchOn;
    try {
      if (activeEngine === 'native' && mediaStreamRef.current) {
        const track = mediaStreamRef.current.getVideoTracks()[0];
        if (track?.applyConstraints) {
          await track.applyConstraints({
            advanced: [
              { torch: nextState } as unknown as MediaTrackConstraintSet,
            ],
          });
          setIsTorchOn(nextState);
        }
      } else if (html5ScannerRef.current?.applyVideoConstraints) {
        await html5ScannerRef.current.applyVideoConstraints({
          advanced: [{ torch: nextState } as unknown as MediaTrackConstraintSet],
        });
        setIsTorchOn(nextState);
      }
    } catch (err) {
      console.warn('Torch toggle failed:', err);
    }
  };

  const switchCamera = () => {
    if (cameras.length <= 1) return;
    const currentIndex = cameras.findIndex((c) => c.id === selectedCameraId);
    const nextIndex = (currentIndex + 1) % cameras.length;
    const nextCamera = cameras[nextIndex];
    setSelectedCameraId(nextCamera.id);
    void startScanner(nextCamera.id);
  };

  const handleClose = useCallback(() => {
    runSeqRef.current += 1;
    void stopScanner().finally(() => {
      onCloseRef.current();
    });
  }, [stopScanner]);

  useEffect(() => {
    isMountedRef.current = true;
    void startScanner();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      isMountedRef.current = false;
      runSeqRef.current += 1;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('keydown', handleKeyDown);
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
      void stopScanner();
    };
  }, [handleClose, startScanner, stopScanner]);

  const feedbackBannerClasses = (() => {
    if (!lastFeedback) return '';
    switch (lastFeedback.status) {
      case 'success':
        return 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200';
      case 'duplicate':
        return 'border-amber-500/40 bg-amber-950/90 text-amber-200';
      case 'not_found':
      case 'error':
      default:
        return 'border-rose-500/40 bg-rose-950/90 text-rose-200';
    }
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-qr-scanner-title"
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-neutral-800 bg-neutral-900 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-neutral-800 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="bg-brand-600/20 text-brand-400 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
              <IconQrcode size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="mobile-qr-scanner-title"
                  className="truncate text-sm font-bold text-white"
                >
                  {title}
                </h2>
                {mode === 'continuous' && scanCount > 0 && (
                  <span
                    data-testid="scanner-scan-count"
                    className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300 tabular-nums"
                  >
                    {scanCount} terpindai
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-neutral-400">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="shrink-0 rounded-xl p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
            aria-label="Tutup pemindai kamera"
          >
            <IconX size={20} />
          </button>
        </div>

        {/* Mode Toggle Bar */}
        {allowModeToggle && (
          <div className="flex items-center justify-between gap-2 border-b border-neutral-800/80 bg-neutral-950/60 px-4 py-2">
            <span className="text-[11px] font-medium text-neutral-400">Mode Scan:</span>
            <div
              role="group"
              aria-label="Pilih mode scan"
              className="inline-flex rounded-xl border border-neutral-800 bg-neutral-900 p-0.5"
            >
              <button
                type="button"
                onClick={() => handleModeChange('single')}
                aria-pressed={mode === 'single'}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  mode === 'single'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <IconScan size={13} />
                <span>Sekali Scan</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('continuous')}
                aria-pressed={mode === 'continuous'}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  mode === 'continuous'
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <IconRepeat size={13} />
                <span>Scan Beruntun</span>
              </button>
            </div>
          </div>
        )}

        {/* Camera Viewport */}
        <div className="relative flex min-h-[320px] flex-col items-center justify-center overflow-hidden bg-black">
          {cameraError ? (
            <div className="flex flex-col items-center justify-center p-6 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
                <IconAlertCircle size={28} />
              </div>
              <p className="mb-1 text-sm font-semibold text-rose-200">
                Gagal Mengakses Kamera
              </p>
              <p className="mb-4 max-w-xs text-xs text-neutral-400">{cameraError}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void startScanner(selectedCameraId || undefined);
                }}
                leftIcon={<IconCamera size={14} />}
              >
                Coba Akses Lagi
              </Button>
            </div>
          ) : (
            <>
              {/* Native BarcodeDetector video surface */}
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`h-[320px] w-full object-cover ${
                  activeEngine === 'html5' ? 'hidden' : 'block'
                }`}
              />

              {/* Lazy html5-qrcode fallback mount */}
              <div
                id={readerId}
                className={`w-full ${
                  activeEngine === 'html5' ? 'min-h-[320px]' : 'hidden'
                }`}
              />

              {/* Viewfinder Reticle Overlay */}
              {!isInitializing && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className={`border-brand-400/80 relative rounded-2xl border-2 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] ${
                      isQrOnly ? 'h-56 w-56' : 'h-44 w-64'
                    }`}
                  >
                    <div className="bg-brand-400 absolute inset-x-2 top-0 h-0.5 animate-pulse shadow-[0_0_8px_#38bdf8] transition-all" />
                    <div className="absolute -top-1 -left-1 h-4 w-4 rounded-tl border-t-2 border-l-2 border-white" />
                    <div className="absolute -top-1 -right-1 h-4 w-4 rounded-tr border-t-2 border-r-2 border-white" />
                    <div className="absolute -bottom-1 -left-1 h-4 w-4 rounded-bl border-b-2 border-l-2 border-white" />
                    <div className="absolute -right-1 -bottom-1 h-4 w-4 rounded-br border-r-2 border-b-2 border-white" />
                  </div>
                </div>
              )}

              {/* Live Feedback Banner */}
              {lastFeedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold shadow-lg backdrop-blur-md ${feedbackBannerClasses}`}
                >
                  {lastFeedback.status === 'success' ? (
                    <IconCheck size={16} className="shrink-0" />
                  ) : (
                    <IconAlertCircle size={16} className="shrink-0" />
                  )}
                  <span className="truncate">{lastFeedback.message}</span>
                </div>
              )}

              {/* Loading Indicator */}
              {isInitializing && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75">
                  <div className="border-brand-500 h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
                  <span className="mt-3 text-xs font-medium text-neutral-300">
                    Menyiapkan kamera...
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800 bg-neutral-900/90 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {cameras.length > 1 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={switchCamera}
                leftIcon={<IconCameraRotate size={15} />}
                className="border-neutral-700 bg-neutral-800 text-xs whitespace-nowrap text-neutral-200 hover:bg-neutral-700"
              >
                Ganti Kamera
              </Button>
            )}

            {hasTorch && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void toggleTorch();
                }}
                leftIcon={
                  isTorchOn ? <IconBoltOff size={15} /> : <IconBolt size={15} />
                }
                className={`text-xs whitespace-nowrap ${
                  isTorchOn
                    ? 'bg-amber-500 text-neutral-950 hover:bg-amber-400'
                    : 'border-neutral-700 bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
                }`}
              >
                {isTorchOn ? 'Matikan Senter' : 'Nyalakan Senter'}
              </Button>
            )}
          </div>

          <Button
            variant={mode === 'continuous' ? 'primary' : 'subtle'}
            size="sm"
            onClick={handleClose}
            className={
              mode === 'continuous'
                ? 'ml-auto text-xs font-semibold whitespace-nowrap'
                : 'ml-auto border-neutral-700 bg-neutral-800/80 text-xs whitespace-nowrap text-neutral-300 hover:bg-neutral-800 hover:text-white'
            }
          >
            {mode === 'continuous' ? 'Selesai' : 'Batal'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default MobileQrScannerModal;
