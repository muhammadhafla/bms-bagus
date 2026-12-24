import { supabase } from '@/lib/supabase';

export const LABEL_LOGO_BUCKET = 'logo';
export const LABEL_LOGO_PREFIX = 'label-logos';
export const MAX_LABEL_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_EXTENSIONS = new Set(['bmp', 'png', 'jpg', 'jpeg', 'webp', 'gif']);

export function sanitizeLogoFilename(rawName: string): string {
  const trimmed = rawName.trim().replace(/^.*[\\/]/, '');
  const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'LOGO.bmp';
  }
  return cleaned;
}

export function isAllowedLogoFile(file: File): { valid: boolean; error?: string } {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Format logo harus .bmp, .png, .jpg, .jpeg, .webp, atau .gif.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'File logo kosong.' };
  }
  if (file.size > MAX_LABEL_LOGO_BYTES) {
    return { valid: false, error: 'Ukuran file logo maksimal 2 MB.' };
  }
  return { valid: true };
}

export function getLabelLogoStoragePath(logoName: string): string {
  const safeName = sanitizeLogoFilename(logoName);
  return `${LABEL_LOGO_PREFIX}/${safeName}`;
}

export function getLabelLogoPublicUrl(logoName: string): string {
  const path = getLabelLogoStoragePath(logoName);
  const { data } = supabase.storage.from(LABEL_LOGO_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export interface StoredLabelLogo {
  name: string;
  publicUrl: string;
  updatedAt?: string;
}

export async function listLabelLogos(): Promise<StoredLabelLogo[]> {
  const { data, error } = await supabase.storage
    .from(LABEL_LOGO_BUCKET)
    .list(LABEL_LOGO_PREFIX, {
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
      publicUrl: getLabelLogoPublicUrl(entry.name),
      updatedAt: entry.updated_at ?? undefined,
    }));
}

export async function uploadLabelLogo(
  file: File,
  targetName?: string,
): Promise<{ name: string; publicUrl: string; error?: string }> {
  const check = isAllowedLogoFile(file);
  if (!check.valid) {
    return { name: '', publicUrl: '', error: check.error };
  }

  const safeName = sanitizeLogoFilename(targetName?.trim() || file.name);
  const path = `${LABEL_LOGO_PREFIX}/${safeName}`;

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
    .from(LABEL_LOGO_BUCKET)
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

  const baseUrl = getLabelLogoPublicUrl(safeName);
  return {
    name: safeName,
    publicUrl: `${baseUrl}?v=${Date.now()}`,
  };
}
