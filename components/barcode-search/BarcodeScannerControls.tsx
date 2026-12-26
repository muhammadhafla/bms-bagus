'use client';

import dynamic from 'next/dynamic';
import { IconCamera } from '@tabler/icons-react';
import { unlockScannerAudio } from '@/lib/utils/scannerBeep';
import type {
  ScannerMode,
  ScanResultFeedback,
} from '@/components/ui/MobileQrScannerModal';
import type { BaseMobileCameraScanConfig } from './useBarcodeScannerShell';

const MobileQrScannerModal = dynamic(
  () => import('@/components/ui/MobileQrScannerModal'),
  { ssr: false },
);

export interface MobileCameraScanButtonProps {
  disabled?: boolean;
  onMouseDown?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpen: () => void;
  className?: string;
  iconSize?: number;
}

export function MobileCameraScanButton({
  disabled = false,
  onMouseDown,
  onOpen,
  className = 'border-brand-200/80 bg-brand-50 text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/60 dark:text-brand-300 absolute top-1/2 right-2.5 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border transition-all active:scale-95 disabled:opacity-50',
  iconSize = 18,
}: MobileCameraScanButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onMouseDown={onMouseDown}
      onPointerDown={() => {
        void import('@/components/ui/MobileQrScannerModal');
      }}
      onClick={() => {
        unlockScannerAudio();
        onOpen();
      }}
      title="Pindai QR dengan kamera"
      aria-label="Pindai QR dengan kamera"
      className={className}
    >
      <IconCamera size={iconSize} />
    </button>
  );
}

export interface MobileScannerPortalProps {
  show: boolean;
  config?: BaseMobileCameraScanConfig;
  onClose: () => void;
  onScan: (
    decodedText: string,
    mode: ScannerMode,
  ) => Promise<ScanResultFeedback> | ScanResultFeedback;
  onManualInput: (prefillCode?: string) => void;
}

export function MobileScannerPortal({
  show,
  config,
  onClose,
  onScan,
  onManualInput,
}: MobileScannerPortalProps) {
  if (!show) return null;

  return (
    <MobileQrScannerModal
      onClose={onClose}
      onScan={onScan}
      onManualInput={onManualInput}
      title={config?.title}
      subtitle={config?.subtitle}
      defaultMode={config?.defaultMode}
      allowModeToggle={config?.allowModeToggle}
    />
  );
}
