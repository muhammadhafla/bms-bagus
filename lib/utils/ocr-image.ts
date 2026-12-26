import {
  OCR_SUPPORTED_MIME_TYPES,
  type OcrSupportedMimeType,
} from '@/lib/utils/ocr-invoice';

export const OCR_HEIC_MIME_TYPES = [
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
] as const;

export const OCR_FILE_INPUT_ACCEPT = [
  ...OCR_SUPPORTED_MIME_TYPES,
  'image/heic',
  'image/heif',
  '.heic',
  '.heif',
].join(',');

const HEIC_FTYP_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']);

// Cache hasil konversi HEIC -> JPEG per File agar rotasi, B/W, dan rescan
// tidak mendekode ulang file HEIC yang berat. WeakMap otomatis melepas memori.
const decodedHeicCache = new WeakMap<File, Promise<Blob>>();

export interface PrepareOcrImageOptions {
  maxDimension?: number;
  quality?: number;
  rotation?: number; // 0, 90, 180, 270
  highContrast?: boolean; // default false (Full Color menjaga warna stabilo!)
}

export interface PreparedOcrImage {
  mimeType: 'image/jpeg';
  base64: string;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

function hasHeicExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.heic') || lower.endsWith('.heif');
}

function hasHeicMimeType(fileType: string): boolean {
  const normalized = fileType.toLowerCase();
  return (OCR_HEIC_MIME_TYPES as readonly string[]).includes(normalized);
}

export function isSupportedOcrImageFile(file: File): boolean {
  const normalizedType = file.type.toLowerCase();
  if (OCR_SUPPORTED_MIME_TYPES.includes(normalizedType as OcrSupportedMimeType)) {
    return true;
  }
  if (hasHeicMimeType(normalizedType)) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp') ||
    hasHeicExtension(lower)
  );
}

export async function isHeicFile(file: File): Promise<boolean> {
  if (hasHeicMimeType(file.type) || hasHeicExtension(file.name)) {
    return true;
  }
  if (file.size < 12) {
    return false;
  }
  try {
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const boxType = String.fromCharCode(header[4], header[5], header[6], header[7]);
    if (boxType !== 'ftyp') {
      return false;
    }
    const brand = String.fromCharCode(header[8], header[9], header[10], header[11])
      .replace(/\0/g, ' ')
      .trim()
      .toLowerCase();
    return HEIC_FTYP_BRANDS.has(brand);
  } catch {
    return false;
  }
}

function convertHeicToJpegBlob(file: File): Promise<Blob> {
  const cached = decodedHeicCache.get(file);
  if (cached) {
    return cached;
  }
  const conversionPromise = (async () => {
    try {
      const { heicTo } = await import('heic-to/csp');
      return await heicTo({
        blob: file,
        type: 'image/jpeg',
        quality: 0.92,
      });
    } catch (err) {
      decodedHeicCache.delete(file);
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      throw new Error(
        `Gagal mengonversi file HEIC "${file.name}"${detail}. Coba ekspor ulang sebagai JPG/PNG atau gunakan foto lain.`,
      );
    }
  })();
  decodedHeicCache.set(file, conversionPromise);
  return conversionPromise;
}

function loadImageFromBlob(blob: Blob, displayName: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Gagal membaca file gambar "${displayName}"`));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`File "${displayName}" bukan gambar yang valid`));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(blob);
  });
}

async function loadOcrSourceImage(file: File): Promise<HTMLImageElement> {
  // Jika sudah pernah dikonversi dari HEIC sebelumnya, langsung pakai cache JPEG
  // agar rotasi, B/W, dan rescan instan tanpa error decode native berulang.
  const cachedHeic = decodedHeicCache.get(file);
  if (cachedHeic) {
    const jpegBlob = await cachedHeic;
    return loadImageFromBlob(jpegBlob, file.name);
  }

  try {
    return await loadImageFromBlob(file, file.name);
  } catch (nativeErr) {
    if (await isHeicFile(file)) {
      const jpegBlob = await convertHeicToJpegBlob(file);
      return loadImageFromBlob(jpegBlob, file.name);
    }
    throw nativeErr;
  }
}

function applyHighContrastGrayscale(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const contrast = 1.45;
  const intercept = 128 * (1 - contrast);

  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const adjusted = Math.max(0, Math.min(255, Math.round(gray * contrast + intercept)));
    data[i] = adjusted;
    data[i + 1] = adjusted;
    data[i + 2] = adjusted;
  }

  ctx.putImageData(imageData, 0, 0);
}

function estimateDataUrlBytes(base64: string): number {
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Mengompresi dan memutar foto nota di memory browser menggunakan <canvas>.
 * Preview dikembalikan sebagai data URL (`data:image/jpeg;base64,...`) agar aman CSP
 * (`img-src 'self' data: https:`) tanpa memakai `blob:`.
 *
 * Default `highContrast: false` (Full Color) agar warna stabilo/highlight tidak hilang.
 */
export async function prepareOcrImage(
  file: File,
  options: PrepareOcrImageOptions = {},
): Promise<PreparedOcrImage> {
  const {
    maxDimension = 1800,
    quality = 0.82,
    rotation = 0,
    highContrast = false,
  } = options;

  const img = await loadOcrSourceImage(file);
  const normalizedRotation = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  const swapAxes = normalizedRotation === 90 || normalizedRotation === 270;

  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  const maxSide = Math.max(srcWidth, srcHeight, 1);
  const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;

  const drawWidth = Math.max(1, Math.round(srcWidth * scale));
  const drawHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = swapAxes ? drawHeight : drawWidth;
  canvas.height = swapAxes ? drawWidth : drawHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar Canvas.');
  }

  // Background putih agar PNG transparan tidak jadi hitam saat di-export ke JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normalizedRotation * Math.PI) / 180);
  ctx.drawImage(img, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();

  if (highContrast) {
    applyHighContrastGrayscale(ctx, canvas.width, canvas.height);
  }

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

  return {
    mimeType: 'image/jpeg',
    base64,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    sizeBytes: estimateDataUrlBytes(base64),
  };
}
