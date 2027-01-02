import { supabase } from '@/lib/supabase';
import { ALLOWED_LOGO_EXTENSIONS } from './schema';

export const RECEIPT_LOGO_BUCKET = 'logo';
export const RECEIPT_LOGO_PREFIX = 'receipt-logos';
export const MAX_RECEIPT_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

export function sanitizeReceiptLogoFilename(rawName: string): string {
  const trimmed = rawName.trim().replace(/^.*[\\/]/, '');
  const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'LOGO.png';
  }
  return cleaned;
}

export function isAllowedReceiptLogoFile(file: File): { valid: boolean; error?: string } {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_LOGO_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Format logo harus .png, .jpg, .jpeg, .webp, .gif, atau .bmp.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'File logo kosong.' };
  }
  if (file.size > MAX_RECEIPT_LOGO_BYTES) {
    return { valid: false, error: 'Ukuran file logo maksimal 2 MB.' };
  }
  return { valid: true };
}

export function getReceiptLogoStoragePath(logoName: string): string {
  const safeName = sanitizeReceiptLogoFilename(logoName);
  return `${RECEIPT_LOGO_PREFIX}/${safeName}`;
}

export function getReceiptLogoPublicUrl(logoName: string, updatedAt?: string): string {
  const path = getReceiptLogoStoragePath(logoName);
  const { data } = supabase.storage.from(RECEIPT_LOGO_BUCKET).getPublicUrl(path);
  if (updatedAt) {
    return `${data.publicUrl}?v=${encodeURIComponent(updatedAt)}`;
  }
  return data.publicUrl;
}

export interface StoredReceiptLogo {
  name: string;
  publicUrl: string;
  updatedAt?: string;
}

export async function listReceiptLogos(): Promise<StoredReceiptLogo[]> {
  const { data, error } = await supabase.storage
    .from(RECEIPT_LOGO_BUCKET)
    .list(RECEIPT_LOGO_PREFIX, {
      limit: 100,
      sortBy: { column: 'name', order: 'asc' },
    });

  if (error || !data) {
    return [];
  }

  return data
    .filter((entry) => entry.name && !entry.name.startsWith('.'))
    .map((entry) => ({
      name: entry.name,
      publicUrl: getReceiptLogoPublicUrl(entry.name, entry.updated_at ?? undefined),
      updatedAt: entry.updated_at ?? undefined,
    }));
}

export async function uploadReceiptLogo(
  file: File,
  targetName?: string,
): Promise<{ name: string; publicUrl: string; updatedAt?: string; error?: string }> {
  const check = isAllowedReceiptLogoFile(file);
  if (!check.valid) {
    return { name: '', publicUrl: '', error: check.error };
  }

  const safeName = sanitizeReceiptLogoFilename(targetName?.trim() || file.name);
  const path = `${RECEIPT_LOGO_PREFIX}/${safeName}`;
  const ext = safeName.split('.').pop()?.toLowerCase() ?? '';
  const contentType =
    file.type ||
    (ext === 'bmp'
      ? 'image/bmp'
      : ext === 'png'
        ? 'image/png'
        : ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
              ? 'image/gif'
              : 'application/octet-stream');

  const { error } = await supabase.storage
    .from(RECEIPT_LOGO_BUCKET)
    .upload(path, file, {
      upsert: true,
      cacheControl: '3600',
      contentType,
    });

  if (error) {
    return {
      name: '',
      publicUrl: '',
      error: error.message || 'Gagal mengunggah logo ke Storage.',
    };
  }

  const updatedAt = new Date().toISOString();
  return {
    name: safeName,
    publicUrl: getReceiptLogoPublicUrl(safeName, updatedAt),
    updatedAt,
  };
}

export async function deleteReceiptLogo(
  logoName: string,
): Promise<{ success: boolean; error?: string }> {
  const safeName = sanitizeReceiptLogoFilename(logoName);
  const path = `${RECEIPT_LOGO_PREFIX}/${safeName}`;
  const { error } = await supabase.storage.from(RECEIPT_LOGO_BUCKET).remove([path]);
  if (error) {
    return { success: false, error: error.message || 'Gagal menghapus logo.' };
  }
  return { success: true };
}
