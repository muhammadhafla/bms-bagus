'use client';

import React from 'react';
import {
  MobileQrScannerModal,
  type CameraScanFormat,
} from '@/components/ui/MobileQrScannerModal';

interface SuratJalanCameraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void;
}

const SURAT_JALAN_FORMATS: CameraScanFormat[] = [
  'qr_code',
  'code_128',
  'ean_13',
  'ean_8',
  'code_39',
];

export function SuratJalanCameraScannerModal({
  isOpen,
  onClose,
  onScanSuccess,
}: SuratJalanCameraScannerModalProps) {
  if (!isOpen) return null;

  return (
    <MobileQrScannerModal
      onClose={onClose}
      onScan={(decodedText) => {
        onScanSuccess(decodedText);
      }}
      title="Pindai Barcode Surat Jalan"
      subtitle="Arahkan ke Barcode atau QR Code"
      defaultMode="single"
      allowModeToggle={false}
      formats={SURAT_JALAN_FORMATS}
    />
  );
}

export default SuratJalanCameraScannerModal;
