import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isHeicFile,
  isSupportedOcrImageFile,
  OCR_FILE_INPUT_ACCEPT,
  prepareOcrImage,
} from '@/lib/utils/ocr-image';

const heicToMock = vi.fn();

vi.mock('heic-to/csp', () => ({
  heicTo: (...args: unknown[]) => heicToMock(...args),
}));

function makeFtypFile(brand: string, name = 'photo.bin', type = ''): File {
  const bytes = new Uint8Array(16);
  // [0..3] box size, [4..7] "ftyp", [8..11] major brand
  bytes[3] = 16;
  bytes.set(new TextEncoder().encode('ftyp'), 4);
  bytes.set(new TextEncoder().encode(brand.padEnd(4, '\0')), 8);
  return new File([bytes], name, { type });
}

describe('ocr-image format helpers', () => {
  it('includes HEIC/HEIF MIME types and extensions in file input accept attribute', () => {
    expect(OCR_FILE_INPUT_ACCEPT).toContain('image/jpeg');
    expect(OCR_FILE_INPUT_ACCEPT).toContain('image/png');
    expect(OCR_FILE_INPUT_ACCEPT).toContain('image/webp');
    expect(OCR_FILE_INPUT_ACCEPT).toContain('image/heic');
    expect(OCR_FILE_INPUT_ACCEPT).toContain('image/heif');
    expect(OCR_FILE_INPUT_ACCEPT).toContain('.heic');
    expect(OCR_FILE_INPUT_ACCEPT).toContain('.heif');
  });

  it('accepts standard image formats and HEIC/HEIF variants (including empty MIME)', () => {
    expect(isSupportedOcrImageFile(new File(['a'], 'nota.jpg', { type: 'image/jpeg' }))).toBe(true);
    expect(isSupportedOcrImageFile(new File(['a'], 'nota.png', { type: 'image/png' }))).toBe(true);
    expect(isSupportedOcrImageFile(new File(['a'], 'nota.webp', { type: 'image/webp' }))).toBe(true);
    expect(isSupportedOcrImageFile(new File(['a'], 'IMG_001.HEIC', { type: '' }))).toBe(true);
    expect(isSupportedOcrImageFile(new File(['a'], 'IMG_002.heif', { type: '' }))).toBe(true);
    expect(isSupportedOcrImageFile(new File(['a'], 'nota.bin', { type: 'image/heic' }))).toBe(true);
    expect(isSupportedOcrImageFile(new File(['a'], 'nota.bin', { type: 'image/heif' }))).toBe(true);
    expect(
      isSupportedOcrImageFile(new File(['a'], 'nota.bin', { type: 'image/heic-sequence' })),
    ).toBe(true);
    expect(
      isSupportedOcrImageFile(new File(['a'], 'nota.bin', { type: 'image/heif-sequence' })),
    ).toBe(true);
    expect(
      isSupportedOcrImageFile(new File(['a'], 'nota.heic', { type: 'application/octet-stream' })),
    ).toBe(true);

    expect(isSupportedOcrImageFile(new File(['a'], 'nota.pdf', { type: 'application/pdf' }))).toBe(
      false,
    );
    expect(isSupportedOcrImageFile(new File(['a'], 'nota.csv', { type: 'text/csv' }))).toBe(false);
    expect(isSupportedOcrImageFile(new File(['a'], 'nota.gif', { type: 'image/gif' }))).toBe(false);
  });

  it('detects HEIC files by MIME, extension, and ISO BMFF ftyp magic bytes', async () => {
    expect(await isHeicFile(new File(['x'], 'a.heic', { type: '' }))).toBe(true);
    expect(await isHeicFile(new File(['x'], 'a.HEIF', { type: '' }))).toBe(true);
    expect(await isHeicFile(new File(['x'], 'a.bin', { type: 'IMAGE/HEIC' }))).toBe(true);
    expect(await isHeicFile(makeFtypFile('heic'))).toBe(true);
    expect(await isHeicFile(makeFtypFile('heix'))).toBe(true);
    expect(await isHeicFile(makeFtypFile('mif1'))).toBe(true);
    expect(await isHeicFile(makeFtypFile('msf1'))).toBe(true);
    expect(await isHeicFile(makeFtypFile('hevc'))).toBe(true);
    expect(await isHeicFile(makeFtypFile('hevx'))).toBe(true);
    expect(await isHeicFile(makeFtypFile('isom', 'video.mp4', 'video/mp4'))).toBe(false);
    expect(await isHeicFile(new File(['tiny'], 'a.jpg', { type: 'image/jpeg' }))).toBe(false);
  });
});

describe('prepareOcrImage with HEIC fallback', () => {
  const originalImage = globalThis.Image;
  const originalCreateElement = document.createElement.bind(document);
  let failOnHeicDataUrl = true;

  beforeEach(() => {
    vi.clearAllMocks();
    failOnHeicDataUrl = true;

    const mockCtx = {
      fillStyle: '#FFFFFF',
      fillRect: vi.fn(),
      save: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      drawImage: vi.fn(),
      restore: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(16) })),
      putImageData: vi.fn(),
    };

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: vi.fn(() => mockCtx),
          toDataURL: vi.fn(() => 'data:image/jpeg;base64,ZmFrZUpwZWc='),
        } as unknown as HTMLCanvasElement;
      }
      return originalCreateElement(tagName);
    });

    class MockImage {
      naturalWidth = 1200;
      naturalHeight = 1600;
      width = 1200;
      height = 1600;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(value: string) {
        queueMicrotask(() => {
          if (failOnHeicDataUrl && value.includes('image/heic')) {
            this.onerror?.();
          } else if (value.includes('application/octet-stream') || value.includes('text/plain')) {
            this.onerror?.();
          } else {
            this.onload?.();
          }
        });
      }
    }

    globalThis.Image = MockImage as unknown as typeof Image;
  });

  afterEach(() => {
    globalThis.Image = originalImage;
    vi.restoreAllMocks();
  });

  it('converts HEIC via heic-to/csp when native decode fails and caches result for rotations', async () => {
    const convertedJpeg = new Blob(['jpeg-bytes'], { type: 'image/jpeg' });
    heicToMock.mockResolvedValue(convertedJpeg);

    const heicFile = new File(['raw-heic'], 'IMG_1234.HEIC', { type: 'image/heic' });
    const first = await prepareOcrImage(heicFile, { rotation: 0 });
    expect(first.mimeType).toBe('image/jpeg');
    expect(first.dataUrl).toBe('data:image/jpeg;base64,ZmFrZUpwZWc=');
    expect(heicToMock).toHaveBeenCalledTimes(1);
    expect(heicToMock).toHaveBeenCalledWith({
      blob: heicFile,
      type: 'image/jpeg',
      quality: 0.92,
    });

    // Second call (e.g. rotating photo or toggling B/W) must reuse cached converted JPEG
    const rotated = await prepareOcrImage(heicFile, { rotation: 90, highContrast: true });
    expect(rotated.mimeType).toBe('image/jpeg');
    expect(heicToMock).toHaveBeenCalledTimes(1);
  });

  it('skips heic-to/csp when browser decodes HEIC natively (e.g. Safari)', async () => {
    failOnHeicDataUrl = false;
    const heicFile = new File(['native-heic'], 'IMG_5678.heic', { type: 'image/heic' });
    const res = await prepareOcrImage(heicFile);
    expect(res.mimeType).toBe('image/jpeg');
    expect(heicToMock).not.toHaveBeenCalled();
  });

  it('does not invoke heic-to/csp for invalid non-HEIC files', async () => {
    const badFile = new File(['not-an-image'], 'rusak.txt', { type: 'text/plain' });
    await expect(prepareOcrImage(badFile)).rejects.toThrow(/bukan gambar yang valid/i);
    expect(heicToMock).not.toHaveBeenCalled();
  });

  it('surfaces a clear Indonesian error when HEIC conversion fails and allows retry', async () => {
    heicToMock.mockRejectedValueOnce(new Error('decoder boom'));
    const heicFile = new File(['corrupt-heic'], 'IMG_BAD.HEIC', { type: 'image/heic' });
    await expect(prepareOcrImage(heicFile)).rejects.toThrow(
      /Gagal mengonversi file HEIC "IMG_BAD\.HEIC"/i,
    );

    heicToMock.mockResolvedValueOnce(new Blob(['jpeg-ok'], { type: 'image/jpeg' }));
    const retry = await prepareOcrImage(heicFile);
    expect(retry.mimeType).toBe('image/jpeg');
    expect(heicToMock).toHaveBeenCalledTimes(2);
  });
});
