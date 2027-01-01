'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  IconAlertCircle,
  IconBolt,
  IconBoltOff,
  IconCamera,
  IconCameraRotate,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconKeyboard,
  IconQrcode,
  IconRepeat,
  IconScan,
  IconSearch,
  IconVolume,
  IconVolumeOff,
  IconX,
  IconZoomIn,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/Button/Button';
import { Portal } from '@/components/ui/Portal';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';
import { useHaptic } from '@/hooks/useHaptic';
import {
  playScanErrorBeep,
  playScanSuccessBeep,
  unlockScannerAudio,
} from '@/lib/utils/scannerBeep';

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
  onManualInput?: (prefillCode?: string) => void;
  title?: string;
  subtitle?: string;
  defaultMode?: ScannerMode;
  allowModeToggle?: boolean;
  formats?: CameraScanFormat[];
  cooldownMs?: number;
}

interface RecentScanItem {
  code: string;
  message: string;
  count: number;
}

type BannerFeedback =
  | ScanResultFeedback
  | { status: 'processing'; message: string };

const SCANNER_MUTED_STORAGE_KEY = 'scanner_sound_muted';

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
const NATIVE_DETECT_INTERVAL_MS = 33; // ~30 fps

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

function extractZoomRange(caps: unknown): { min: number; max: number } | null {
  if (!caps || typeof caps !== 'object' || !('zoom' in caps)) return null;
  const zoom = (caps as { zoom?: unknown }).zoom;
  if (!zoom || typeof zoom !== 'object') return null;
  const { min, max } = zoom as { min?: unknown; max?: unknown };
  if (typeof max !== 'number' || max < 1.5) return null;
  return {
    min: typeof min === 'number' && min > 0 ? min : 1,
    max,
  };
}

function getFocusCapabilities(caps: unknown): {
  continuous: boolean;
  singleShot: boolean;
  exposureContinuous: boolean;
} {
  if (!caps || typeof caps !== 'object') {
    return { continuous: false, singleShot: false, exposureContinuous: false };
  }
  const c = caps as { focusMode?: unknown; exposureMode?: unknown };
  const focusModes = Array.isArray(c.focusMode) ? c.focusMode : [];
  const exposureModes = Array.isArray(c.exposureMode) ? c.exposureMode : [];
  return {
    continuous: focusModes.includes('continuous'),
    singleShot: focusModes.includes('single-shot'),
    exposureContinuous: exposureModes.includes('continuous'),
  };
}

async function applyOptimalCameraControls(track: MediaStreamTrack): Promise<{
  continuous: boolean;
  singleShot: boolean;
}> {
  try {
    const caps = track.getCapabilities?.();
    const focusCaps = getFocusCapabilities(caps);
    const advanced: Record<string, unknown> = {};
    if (focusCaps.continuous) {
      advanced.focusMode = 'continuous';
    }
    if (focusCaps.exposureContinuous) {
      advanced.exposureMode = 'continuous';
    }
    if (Object.keys(advanced).length > 0 && track.applyConstraints) {
      await track.applyConstraints({
        advanced: [advanced as unknown as MediaTrackConstraintSet],
      });
    }
    return {
      continuous: focusCaps.continuous,
      singleShot: focusCaps.singleShot,
    };
  } catch {
    return { continuous: false, singleShot: false };
  }
}

export function MobileQrScannerModal({
  onClose,
  onScan,
  onManualInput,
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
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [activeEngine, setActiveEngine] = useState<'native' | 'html5' | null>(null);
  const [scanCount, setScanCount] = useState(0);
  const [isProcessingScan, setIsProcessingScan] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<BannerFeedback | null>(null);
  const [lastRawCode, setLastRawCode] = useState<string | null>(null);
  const [recentScans, setRecentScans] = useState<RecentScanItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(SCANNER_MUTED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const modeRef = useRef<ScannerMode>(defaultMode);
  const isMutedRef = useRef(isMuted);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const onManualInputRef = useRef(onManualInput);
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
  const hasAutoSwitchedLensRef = useRef(false);
  const focusCapabilitiesRef = useRef<{ continuous: boolean; singleShot: boolean }>({
    continuous: false,
    singleShot: false,
  });
  const lastScannedAtRef = useRef<Map<string, number>>(new Map());
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusRingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refocusRestoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  onScanRef.current = onScan;
  onCloseRef.current = onClose;
  onManualInputRef.current = onManualInput;
  hapticRef.current = haptic;
  formatsRef.current = formats;
  isMutedRef.current = isMuted;

  const isQrOnly = formats.length === 1 && formats[0] === 'qr_code';

  const handleModeChange = useCallback((nextMode: ScannerMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      try {
        window.localStorage.setItem(SCANNER_MUTED_STORAGE_KEY, String(next));
      } catch {
        // ignore storage failures
      }
      if (!next) {
        unlockScannerAudio();
      }
      return next;
    });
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
        setZoomRange(null);
        setIsZoomed(false);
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
      hapticRef.current.light();
      setIsProcessingScan(true);
      setLastRawCode(code);
      setLastFeedback({
        status: 'processing',
        message: `Memproses ${code}...`,
      });

      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }

      try {
        const result = await onScanRef.current(code, currentMode);
        if (!isMountedRef.current) return;

        const feedback: ScanResultFeedback = result ?? {
          status: 'success',
          message: `Terpindai: ${code}`,
        };

        if (feedback.status === 'success') {
          hapticRef.current.success();
          if (!isMutedRef.current) {
            playScanSuccessBeep();
          }
          setScanCount((prev) => prev + 1);
          setRecentScans((prev) => {
            const existing = prev.find((item) => item.code === code);
            if (existing) {
              const updated: RecentScanItem = {
                code,
                message: feedback.message,
                count: existing.count + 1,
              };
              return [updated, ...prev.filter((item) => item.code !== code)].slice(0, 5);
            }
            return [{ code, message: feedback.message, count: 1 }, ...prev].slice(0, 5);
          });
        } else {
          hapticRef.current.heavy();
          if (!isMutedRef.current) {
            playScanErrorBeep();
          }
        }

        setLastRawCode(code);
        setLastFeedback(feedback);

        if (currentMode === 'single') {
          setIsProcessingScan(false);
          await stopScanner();
          if (isMountedRef.current) {
            onCloseRef.current();
          }
          return;
        }

        feedbackTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setLastFeedback(null);
            setLastRawCode(null);
          }
        }, 2600);
      } catch (err) {
        if (!isMountedRef.current) return;
        hapticRef.current.heavy();
        if (!isMutedRef.current) {
          playScanErrorBeep();
        }
        setLastRawCode(code);
        setLastFeedback({
          status: 'error',
          message: err instanceof Error ? err.message : 'Gagal memproses hasil scan.',
        });
      } finally {
        isHandlingRef.current = false;
        if (isMountedRef.current) {
          setIsProcessingScan(false);
        }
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
          frameRate: { ideal: 30 },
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
        if (isMountedRef.current) {
          setHasTorch(Boolean(caps && 'torch' in caps));
          setZoomRange(extractZoomRange(caps));
        }
      } catch {
        if (isMountedRef.current) {
          setHasTorch(false);
          setZoomRange(null);
        }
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
                frameRate: { ideal: 30 },
              }
            : {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { ideal: 30 },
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
      let currentDeviceId = cameraId || '';
      if (videoTrack) {
        try {
          const settings = videoTrack.getSettings?.();
          if (settings?.deviceId) {
            currentDeviceId = settings.deviceId;
            if (isMountedRef.current) {
              setSelectedCameraId(settings.deviceId);
            }
          }
          const caps = videoTrack.getCapabilities?.() as
            | (MediaTrackCapabilities & { torch?: boolean; zoom?: unknown })
            | undefined;
          if (caps && isMountedRef.current) {
            if ('torch' in caps) {
              setHasTorch(Boolean(caps.torch));
            }
            setZoomRange(extractZoomRange(caps));
          }
          focusCapabilitiesRef.current = await applyOptimalCameraControls(videoTrack);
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

          if (
            !cameraId &&
            !focusCapabilitiesRef.current.continuous &&
            !hasAutoSwitchedLensRef.current &&
            videoInputs.length > 1
          ) {
            const preferredMainRear = videoInputs.find(
              (d) =>
                d.id !== currentDeviceId &&
                /back|rear|environment/i.test(d.label) &&
                !/front|user|wide|ultra|macro|depth|tele/i.test(d.label),
            );
            if (preferredMainRear) {
              hasAutoSwitchedLensRef.current = true;
              stream.getTracks().forEach((t) => t.stop());
              mediaStreamRef.current = null;
              return startNativeScanner(runSeq, preferredMainRear.id);
            }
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

  const applyVideoConstraint = useCallback(
    async (constraint: Record<string, unknown>): Promise<boolean> => {
      if (activeEngine === 'native' && mediaStreamRef.current) {
        const track = mediaStreamRef.current.getVideoTracks()[0];
        if (track?.applyConstraints) {
          await track.applyConstraints({
            advanced: [constraint as unknown as MediaTrackConstraintSet],
          });
          return true;
        }
      } else if (html5ScannerRef.current?.applyVideoConstraints) {
        await html5ScannerRef.current.applyVideoConstraints({
          advanced: [constraint as unknown as MediaTrackConstraintSet],
        });
        return true;
      }
      return false;
    },
    [activeEngine],
  );

  const toggleTorch = async () => {
    if (!hasTorch) return;
    const nextState = !isTorchOn;
    try {
      const applied = await applyVideoConstraint({ torch: nextState });
      if (applied) {
        setIsTorchOn(nextState);
      }
    } catch (err) {
      console.warn('Torch toggle failed:', err);
    }
  };

  const toggleZoom = async () => {
    if (!zoomRange) return;
    const nextZoomed = !isZoomed;
    const targetZoom = nextZoomed ? Math.min(2, zoomRange.max) : zoomRange.min;
    try {
      const applied = await applyVideoConstraint({ zoom: targetZoom });
      if (applied) {
        setIsZoomed(nextZoomed);
      }
    } catch (err) {
      console.warn('Zoom toggle failed:', err);
    }
  };

  const handleViewportTap = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isInitializing || cameraError) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button')) return;

      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.max(24, Math.min(rect.width - 24, e.clientX - rect.left));
      const y = Math.max(24, Math.min(rect.height - 24, e.clientY - rect.top));
      setFocusPoint({ x, y });

      if (focusRingTimerRef.current) {
        clearTimeout(focusRingTimerRef.current);
      }
      focusRingTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setFocusPoint(null);
        }
      }, 650);

      if (activeEngine === 'native' && mediaStreamRef.current) {
        const track = mediaStreamRef.current.getVideoTracks()[0];
        if (!track?.applyConstraints) return;

        const { singleShot, continuous } = focusCapabilitiesRef.current;
        if (singleShot) {
          void track
            .applyConstraints({
              advanced: [
                { focusMode: 'single-shot' } as unknown as MediaTrackConstraintSet,
              ],
            })
            .catch(() => {});

          if (refocusRestoreTimerRef.current) {
            clearTimeout(refocusRestoreTimerRef.current);
          }
          if (continuous) {
            refocusRestoreTimerRef.current = setTimeout(() => {
              if (!isMountedRef.current || !mediaStreamRef.current) return;
              const liveTrack = mediaStreamRef.current.getVideoTracks()[0];
              void liveTrack
                ?.applyConstraints?.({
                  advanced: [
                    { focusMode: 'continuous' } as unknown as MediaTrackConstraintSet,
                  ],
                })
                .catch(() => {});
            }, 300);
          }
        } else if (continuous) {
          void track
            .applyConstraints({
              advanced: [
                { focusMode: 'continuous' } as unknown as MediaTrackConstraintSet,
              ],
            })
            .catch(() => {});
        }
      }
    },
    [activeEngine, cameraError, isInitializing],
  );

  const handleManualInput = useCallback(
    (prefillCode?: string) => {
      if (!onManualInputRef.current) return;
      runSeqRef.current += 1;
      void stopScanner().finally(() => {
        onManualInputRef.current?.(prefillCode);
      });
    },
    [stopScanner],
  );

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

  useBackButtonGuard(true, {
    onBack: () => {
      handleClose();
      return 'close';
    },
  });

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
      if (focusRingTimerRef.current) {
        clearTimeout(focusRingTimerRef.current);
      }
      if (refocusRestoreTimerRef.current) {
        clearTimeout(refocusRestoreTimerRef.current);
      }
      void stopScanner();
    };
  }, [handleClose, startScanner, stopScanner]);

  const feedbackBannerClasses = (() => {
    if (!lastFeedback) return '';
    switch (lastFeedback.status) {
      case 'processing':
        return 'border-brand-400/50 bg-neutral-900/90 text-brand-200';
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
    <Portal>
      <div
        data-top-layer-overlay="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-qr-scanner-title"
        className="animate-fade-in pointer-events-auto fixed inset-0 z-[150] flex flex-col bg-neutral-950 sm:items-center sm:justify-center sm:bg-black/85 sm:p-4 sm:backdrop-blur-sm"
      >
        <div className="relative flex h-full w-full flex-col overflow-hidden bg-neutral-950 text-white sm:h-auto sm:max-h-[90vh] sm:max-w-md sm:rounded-3xl sm:border sm:border-neutral-800 sm:bg-neutral-900 sm:shadow-2xl">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-800/90 px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5 sm:px-5 sm:pt-3.5">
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
                      className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300 tabular-nums"
                    >
                      {scanCount} terpindai
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-neutral-400">{subtitle}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={isMuted}
                aria-label={
                  isMuted ? 'Nyalakan suara konfirmasi' : 'Matikan suara konfirmasi'
                }
                title={isMuted ? 'Nyalakan suara' : 'Matikan suara'}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors active:scale-95 ${
                  isMuted
                    ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {isMuted ? <IconVolumeOff size={18} /> : <IconVolume size={18} />}
              </button>

              <button
                type="button"
                onClick={handleClose}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/20 active:scale-95"
                aria-label="Tutup pemindai kamera"
              >
                <IconX size={20} />
              </button>
            </div>
          </div>

          {/* Mode Toggle Bar */}
          {allowModeToggle && (
            <div className="shrink-0 border-b border-neutral-800/80 bg-neutral-950/90 px-4 py-2.5 sm:px-5">
              <div
                role="group"
                aria-label="Pilih mode scan"
                className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/5 p-1"
              >
                <button
                  type="button"
                  onClick={() => handleModeChange('single')}
                  aria-pressed={mode === 'single'}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    mode === 'single'
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <IconScan size={15} className="shrink-0" />
                  <span>Sekali Scan</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('continuous')}
                  aria-pressed={mode === 'continuous'}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    mode === 'continuous'
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <IconRepeat size={15} className="shrink-0" />
                  <span>Scan Beruntun</span>
                </button>
              </div>
            </div>
          )}

          {/* Camera Viewport */}
          <div
            onClick={handleViewportTap}
            className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-black sm:min-h-[340px] sm:flex-none"
          >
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
                  className={`h-full w-full object-cover sm:h-[340px] ${
                    activeEngine === 'html5' ? 'hidden' : 'block'
                  }`}
                />

                {/* Lazy html5-qrcode fallback mount */}
                <div
                  id={readerId}
                  className={`w-full ${
                    activeEngine === 'html5' ? 'h-full min-h-[340px]' : 'hidden'
                  }`}
                />

                {/* Viewfinder Reticle Overlay */}
                {!isInitializing && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div
                      className={`relative rounded-2xl border-2 shadow-[0_0_0_9999px_rgba(0,0,0,0.48)] transition-all duration-150 ${
                        isProcessingScan
                          ? 'scale-[1.02] border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.45),0_0_0_9999px_rgba(0,0,0,0.48)]'
                          : 'border-brand-400/85'
                      } ${isQrOnly ? 'h-56 w-56 sm:h-60 sm:w-60' : 'h-44 w-64'}`}
                    >
                      <div className="bg-brand-400 absolute inset-x-2 top-0 h-0.5 animate-pulse shadow-[0_0_8px_#38bdf8] transition-all" />
                      <div className="absolute -top-1 -left-1 h-4 w-4 rounded-tl border-t-2 border-l-2 border-white" />
                      <div className="absolute -top-1 -right-1 h-4 w-4 rounded-tr border-t-2 border-r-2 border-white" />
                      <div className="absolute -bottom-1 -left-1 h-4 w-4 rounded-bl border-b-2 border-l-2 border-white" />
                      <div className="absolute -right-1 -bottom-1 h-4 w-4 rounded-br border-r-2 border-b-2 border-white" />
                    </div>
                  </div>
                )}

                {/* Tap-to-Focus Indicator Ring */}
                {focusPoint && (
                  <div
                    data-testid="tap-to-focus-ring"
                    style={{ left: focusPoint.x, top: focusPoint.y }}
                    className="pointer-events-none absolute z-10 h-14 w-14 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-amber-300/90"
                  />
                )}

                {/* Live Feedback Banner (Top of viewport so it never collides with bottom floating pills) */}
                {lastFeedback && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`absolute inset-x-4 top-4 z-10 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md ${
                      lastFeedback.status === 'not_found' && onManualInput && lastRawCode
                        ? 'pointer-events-auto'
                        : 'pointer-events-none'
                    } ${feedbackBannerClasses}`}
                  >
                    {lastFeedback.status === 'processing' ? (
                      <div className="border-brand-400 h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-t-transparent" />
                    ) : lastFeedback.status === 'success' ? (
                      <IconCheck size={16} className="shrink-0" />
                    ) : (
                      <IconAlertCircle size={16} className="shrink-0" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{lastFeedback.message}</span>
                    {lastFeedback.status === 'not_found' &&
                      onManualInput &&
                      lastRawCode && (
                        <button
                          type="button"
                          onClick={() => handleManualInput(lastRawCode)}
                          className="flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-white/25 active:scale-95"
                        >
                          <IconSearch size={12} />
                          <span>Cari</span>
                        </button>
                      )}
                  </div>
                )}

                {/* Floating Camera Controls (Switch Camera, Torch, Quick Zoom) */}
                {!isInitializing && (cameras.length > 1 || hasTorch || zoomRange) && (
                  <div className="absolute inset-x-4 bottom-4 z-10 flex flex-wrap items-center justify-center gap-2">
                    {cameras.length > 1 && (
                      <button
                        type="button"
                        onClick={switchCamera}
                        className="flex items-center gap-1.5 rounded-full border border-white/20 bg-black/65 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/80 active:scale-95"
                      >
                        <IconCameraRotate size={16} className="shrink-0" />
                        <span>Ganti Kamera</span>
                      </button>
                    )}

                    {hasTorch && (
                      <button
                        type="button"
                        onClick={() => {
                          void toggleTorch();
                        }}
                        className={`flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold backdrop-blur-md transition-colors active:scale-95 ${
                          isTorchOn
                            ? 'border-amber-400 bg-amber-500 text-neutral-950 hover:bg-amber-400'
                            : 'border-white/20 bg-black/65 text-white hover:bg-black/80'
                        }`}
                      >
                        {isTorchOn ? (
                          <IconBoltOff size={16} className="shrink-0" />
                        ) : (
                          <IconBolt size={16} className="shrink-0" />
                        )}
                        <span>{isTorchOn ? 'Matikan Senter' : 'Nyalakan Senter'}</span>
                      </button>
                    )}

                    {zoomRange && (
                      <button
                        type="button"
                        aria-label="Ubah zoom kamera"
                        aria-pressed={isZoomed}
                        onClick={() => {
                          void toggleZoom();
                        }}
                        className={`flex items-center gap-1 rounded-full border px-3.5 py-2 text-xs font-semibold tabular-nums backdrop-blur-md transition-colors active:scale-95 ${
                          isZoomed
                            ? 'border-brand-400 bg-brand-600 text-white hover:bg-brand-500'
                            : 'border-white/20 bg-black/65 text-white hover:bg-black/80'
                        }`}
                      >
                        <IconZoomIn size={16} className="shrink-0" />
                        <span>{isZoomed ? '2×' : '1×'}</span>
                      </button>
                    )}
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

          {/* Continuous Mode Mini Recent-Scans Tray */}
          {mode === 'continuous' && recentScans.length > 0 && (
            <div
              data-testid="recent-scans-tray"
              className="shrink-0 border-t border-neutral-800/80 bg-neutral-900/95 px-4 py-2 sm:px-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">
                  Terbaru Terpindai
                </span>
                {recentScans.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowHistory((prev) => !prev)}
                    className="flex items-center gap-1 text-[11px] font-medium text-neutral-300 hover:text-white"
                  >
                    <span>{showHistory ? 'Ringkas' : `Lihat semua (${recentScans.length})`}</span>
                    {showHistory ? <IconChevronDown size={13} /> : <IconChevronUp size={13} />}
                  </button>
                )}
              </div>
              <div className="mt-1 space-y-1">
                {(showHistory ? recentScans : recentScans.slice(0, 1)).map((item) => (
                  <div
                    key={item.code}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1 text-xs"
                  >
                    <span className="truncate font-medium text-neutral-100">
                      {item.message}
                    </span>
                    <span className="shrink-0 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300 tabular-nums">
                      ×{item.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer Action */}
          <div className="shrink-0 border-t border-neutral-800/90 bg-neutral-950 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:bg-neutral-900/95 sm:px-5 sm:pb-3.5">
            <div className="flex items-center gap-2.5">
              {onManualInput && (
                <button
                  type="button"
                  onClick={() => handleManualInput()}
                  className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 active:scale-[0.99]"
                >
                  <IconKeyboard size={17} className="shrink-0" />
                  <span>Ketik Manual</span>
                </button>
              )}

              {mode === 'continuous' ? (
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleClose}
                  className="flex-1 justify-center text-sm font-semibold"
                >
                  {scanCount > 0 ? `Selesai (${scanCount})` : 'Selesai'}
                </Button>
              ) : (
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/25 active:scale-[0.99]"
                >
                  Batal
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}

export default MobileQrScannerModal;
