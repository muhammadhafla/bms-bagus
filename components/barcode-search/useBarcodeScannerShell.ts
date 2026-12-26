'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { inventoryApi } from '@/lib/api';
import type { InventoryItem } from '@/types/inventory';
import { useIsMobileScannerDevice } from '@/hooks/useIsMobileScannerDevice';
import { unlockScannerAudio } from '@/lib/utils/scannerBeep';
import type { ScannerMode } from '@/components/ui/MobileQrScannerModal';

export interface BaseMobileCameraScanConfig {
  enabled: boolean;
  defaultMode?: ScannerMode;
  allowModeToggle?: boolean;
  title?: string;
  subtitle?: string;
}

export interface UseBarcodeScannerShellOptions {
  mobileCameraScan?: BaseMobileCameraScanConfig;
  disabled?: boolean;
  loading?: boolean;
  activeIndex: number;
  getOptionElementId: (index: number) => string;
}

export function useBarcodeScannerShell({
  mobileCameraScan,
  disabled = false,
  loading = false,
  activeIndex,
  getOptionElementId,
}: UseBarcodeScannerShellOptions) {
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isMobileScanner = useIsMobileScannerDevice();
  const showCameraButton = Boolean(mobileCameraScan?.enabled && isMobileScanner);

  const focusInput = useCallback(() => {
    setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const openCameraScanner = useCallback(() => {
    if (showCameraButton && !disabled && !loading) {
      unlockScannerAudio();
      setIsScannerOpen(true);
    } else {
      focusInput();
    }
  }, [showCameraButton, disabled, loading, focusInput]);

  useEffect(() => {
    if (activeIndex >= 0) {
      const el = document.getElementById(getOptionElementId(activeIndex));
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, getOptionElementId]);

  return {
    inputRef,
    focusInput,
    showCameraButton,
    isScannerOpen,
    setIsScannerOpen,
    openCameraScanner,
  };
}

export interface FindByBarcodeOptions {
  fuzzyLimit?: number;
  filterPredicate?: (item: InventoryItem) => boolean;
}

export async function findInventoryItemByBarcode(
  normalized: string,
  options: FindByBarcodeOptions = {},
): Promise<(InventoryItem & { similarity?: number }) | null> {
  const { fuzzyLimit, filterPredicate } = options;

  const exactResult = await inventoryApi.getByExactBarcode(normalized);
  if (exactResult.data && (!filterPredicate || filterPredicate(exactResult.data))) {
    return exactResult.data;
  }

  const fuzzyResult =
    fuzzyLimit !== undefined
      ? await inventoryApi.fuzzySearch(normalized, [], fuzzyLimit)
      : await inventoryApi.fuzzySearch(normalized, []);

  if (!fuzzyResult.data || fuzzyResult.data.length === 0) return null;

  const candidates = filterPredicate
    ? fuzzyResult.data.filter(filterPredicate)
    : fuzzyResult.data;

  return candidates.find((item) => item.similarity === 100) ?? null;
}
