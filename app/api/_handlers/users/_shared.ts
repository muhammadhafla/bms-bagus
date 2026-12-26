import { z } from 'zod';

export const ALLOWED_USER_ROLES = [
  'admin',
  'kepala_cabang',
  'kepala_gudang',
  'staff_gudang',
  'kasir',
  'finance',
] as const;

export const userNamaSchema = z
  .string()
  .trim()
  .min(1, { message: 'Nama wajib diisi' })
  .max(120, { message: 'Nama terlalu panjang' });

export const defaultGudangIdSchema = z
  .union([z.uuid(), z.literal(''), z.null()])
  .optional()
  .transform((val) => (val === undefined ? undefined : val || null));

export function normalizeUsername(username: string | null | undefined): string | null {
  if (!username) return null;
  return username.toLowerCase().replace(/[^a-z0-9_.]/g, '') || null;
}
