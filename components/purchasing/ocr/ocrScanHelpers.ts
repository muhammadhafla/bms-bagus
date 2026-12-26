import { prepareOcrImage } from '@/lib/utils/ocr-image';
import type { OcrInvoiceResult, OcrMode } from '@/lib/utils/ocr-invoice';
import type { OcrHeaderState, OcrReviewRow } from './OcrReviewStep';
import type { OcrPhotoEntry } from './OcrUploadStep';

export function getMaxDimensionForMode(mode: OcrMode): number {
  return mode === 'accurate' ? 2048 : 1800;
}

export function getQualityForMode(mode: OcrMode): number {
  return mode === 'accurate' ? 0.86 : 0.82;
}

export interface RunScanSelectionOptions {
  scanMode?: 'full' | 'append' | 'single_page';
  newPhotos?: OcrPhotoEntry[];
  pageIndex?: number;
}

export function selectPhotosForScan(
  allPhotos: OcrPhotoEntry[],
  scanMode: 'full' | 'append' | 'single_page',
  options: RunScanSelectionOptions,
) {
  if (scanMode === 'append') {
    const photosToSend = options.newPhotos ?? [];
    return {
      photosToSend,
      singlePageIndex: 0,
      appendOffset: Math.max(0, allPhotos.length - photosToSend.length),
    };
  }
  if (scanMode === 'single_page') {
    const singlePageIndex = Math.max(0, Math.min(options.pageIndex ?? 0, allPhotos.length - 1));
    return {
      photosToSend: allPhotos[singlePageIndex] ? [allPhotos[singlePageIndex]] : [],
      singlePageIndex,
      appendOffset: 0,
    };
  }
  return { photosToSend: allPhotos, singlePageIndex: 0, appendOffset: 0 };
}

export async function preparePhotosForTargetMode(
  photosToSend: OcrPhotoEntry[],
  allPhotos: OcrPhotoEntry[],
  targetMode: OcrMode,
  forceSync: boolean,
): Promise<{ preparedToSend: OcrPhotoEntry[]; syncedAll: OcrPhotoEntry[] | null }> {
  const targetMaxDim = getMaxDimensionForMode(targetMode);
  const targetQuality = getQualityForMode(targetMode);
  const reencodedById = new Map<string, OcrPhotoEntry>();
  const preparedToSend: OcrPhotoEntry[] = [];

  for (const photo of photosToSend) {
    if (photo.encodedMaxDim === targetMaxDim && photo.encodedQuality === targetQuality) {
      preparedToSend.push(photo);
      continue;
    }
    const prepared = await prepareOcrImage(photo.file, {
      maxDimension: targetMaxDim,
      quality: targetQuality,
      rotation: photo.rotation,
      highContrast: photo.highContrast,
    });
    const updated: OcrPhotoEntry = {
      ...photo,
      prepared,
      encodedMaxDim: targetMaxDim,
      encodedQuality: targetQuality,
    };
    preparedToSend.push(updated);
    reencodedById.set(photo.id, updated);
  }

  const syncedAll =
    reencodedById.size > 0 || forceSync
      ? allPhotos.map((p) => reencodedById.get(p.id) ?? p)
      : null;

  return { preparedToSend, syncedAll };
}

export function mergeScannedRows(
  scanMode: 'full' | 'append' | 'single_page',
  existingRows: OcrReviewRow[],
  newMappedRows: OcrReviewRow[],
  singlePageIndex: number,
): OcrReviewRow[] {
  if (scanMode === 'append') {
    return [...existingRows, ...newMappedRows];
  }
  if (scanMode === 'single_page') {
    const kept = existingRows.filter((r) => r.page_index !== singlePageIndex);
    return [...kept, ...newMappedRows].sort((a, b) => a.page_index - b.page_index);
  }
  return newMappedRows;
}

export interface OcrCurrentHeaderInput {
  tanggal: string;
  nomorNota: string;
  supplierId: string | null;
  diskonGlobalMode: OcrHeaderState['diskonGlobalMode'];
  diskonGlobalValue: number;
  totalSupplier: number;
}

export function mergeScannedHeader(params: {
  scanMode: 'full' | 'append' | 'single_page';
  extracted: OcrInvoiceResult;
  prevHeader: OcrHeaderState;
  currentHeader: OcrCurrentHeaderInput;
  lockTanggal: boolean;
  matchedSupplierId: string | null;
  manualFields: Set<keyof OcrHeaderState>;
}): OcrHeaderState {
  const {
    scanMode,
    extracted,
    prevHeader,
    currentHeader,
    lockTanggal,
    matchedSupplierId,
    manualFields,
  } = params;

  const extractedDiskonVal = extracted.diskon_global_value || 0;
  const extractedTotalNota = extracted.total_nota ?? 0;

  if (scanMode === 'full') {
    return {
      tanggal: lockTanggal ? currentHeader.tanggal : extracted.tanggal || currentHeader.tanggal,
      applyTanggal: lockTanggal ? false : Boolean(extracted.tanggal && !currentHeader.tanggal),
      nomorNota: extracted.nomor_nota || '',
      applyNomorNota: Boolean(extracted.nomor_nota && !currentHeader.nomorNota.trim()),
      supplierId: matchedSupplierId || currentHeader.supplierId || '',
      applySupplier: Boolean(matchedSupplierId && !currentHeader.supplierId),
      diskonGlobalMode: extracted.diskon_global_mode || 'rp',
      diskonGlobalValue: extractedDiskonVal,
      applyDiskonGlobal: Boolean(extractedDiskonVal > 0 && currentHeader.diskonGlobalValue <= 0),
      totalSupplier: extractedTotalNota,
      applyTotalSupplier: Boolean(extractedTotalNota > 0 && currentHeader.totalSupplier <= 0),
    };
  }

  const pickIdentity = (prevVal: string, extractedVal: string | null | undefined, field: keyof OcrHeaderState) =>
    prevVal || manualFields.has(field) ? prevVal : extractedVal || prevVal;

  const shouldUpdateDiskon = !manualFields.has('diskonGlobalValue') && extractedDiskonVal > 0;
  const shouldUpdateTotal = !manualFields.has('totalSupplier') && extractedTotalNota > 0;

  return {
    tanggal: lockTanggal
      ? prevHeader.tanggal
      : pickIdentity(prevHeader.tanggal, extracted.tanggal, 'tanggal'),
    applyTanggal: lockTanggal
      ? false
      : prevHeader.applyTanggal || Boolean(!prevHeader.tanggal && extracted.tanggal),
    nomorNota: pickIdentity(prevHeader.nomorNota, extracted.nomor_nota, 'nomorNota'),
    applyNomorNota:
      prevHeader.applyNomorNota ||
      Boolean(!prevHeader.nomorNota && extracted.nomor_nota && !currentHeader.nomorNota.trim()),
    supplierId: pickIdentity(prevHeader.supplierId, matchedSupplierId, 'supplierId'),
    applySupplier:
      prevHeader.applySupplier ||
      Boolean(!prevHeader.supplierId && matchedSupplierId && !currentHeader.supplierId),
    diskonGlobalMode: shouldUpdateDiskon
      ? extracted.diskon_global_mode || 'rp'
      : prevHeader.diskonGlobalMode,
    diskonGlobalValue: shouldUpdateDiskon ? extractedDiskonVal : prevHeader.diskonGlobalValue,
    applyDiskonGlobal:
      prevHeader.applyDiskonGlobal ||
      Boolean(shouldUpdateDiskon && currentHeader.diskonGlobalValue <= 0),
    totalSupplier: shouldUpdateTotal ? extractedTotalNota : prevHeader.totalSupplier,
    applyTotalSupplier:
      prevHeader.applyTotalSupplier ||
      Boolean(shouldUpdateTotal && currentHeader.totalSupplier <= 0),
  };
}
