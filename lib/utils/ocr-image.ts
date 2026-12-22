import {
  OCR_SUPPORTED_MIME_TYPES,
  type OcrSupportedMimeType,
} from '@/lib/utils/ocr-invoice';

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

export function isSupportedOcrImageFile(file: File): boolean {
  if (OCR_SUPPORTED_MIME_TYPES.includes(file.type as OcrSupportedMimeType)) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp')
  );
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Gagal membaca file gambar "${file.name}"`));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`File "${file.name}" bukan gambar yang valid`));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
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

  const img = await loadImageFromFile(file);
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
