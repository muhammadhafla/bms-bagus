import { supabase } from './client';
import { safeSupabaseMutation, safeSupabaseQuery } from './utils';

export interface Kategori {
  id: string;
  nama: string;
  is_default: boolean;
  created_at: string | null;
}

/**
 * Mengembalikan kategori yang secara eksplisit ditandai `is_default === true`.
 * Tidak melakukan fallback ke nama 'umum' maupun elemen pertama.
 */
export function resolveDefaultKategori<T extends { is_default?: boolean }>(
  categories: T[] | null | undefined,
): T | null {
  if (!categories || categories.length === 0) return null;
  return categories.find((c) => c.is_default === true) ?? null;
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export const kategoriApi = {
  async getAll() {
    return safeSupabaseQuery<Kategori[]>(() =>
      supabase
        .from('kategori')
        .select('*')
        .order('is_default', { ascending: false })
        .order('nama'),
    );
  },

  async getByName(nama: string) {
    const trimmed = nama.trim();
    if (!trimmed) {
      return { data: null, error: null };
    }
    return safeSupabaseQuery<Kategori>(() =>
      supabase
        .from('kategori')
        .select('*')
        .ilike('nama', escapeIlikePattern(trimmed))
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
  },

  async create(nama: string) {
    return safeSupabaseMutation<Kategori>(() =>
      supabase.from('kategori').insert({ nama: nama.trim() }).select().single(),
    );
  },

  async getOrCreate(nama: string) {
    const existing = await this.getByName(nama);
    if (existing.data) {
      return existing;
    }
    return this.create(nama);
  },

  async update(id: string, nama: string) {
    return safeSupabaseMutation<Kategori>(() =>
      supabase.from('kategori').update({ nama: nama.trim() }).eq('id', id).select().single(),
    );
  },

  async setDefault(id: string) {
    return safeSupabaseMutation<Kategori>(() =>
      supabase.rpc('set_default_kategori', { p_kategori_id: id }).single(),
    );
  },

  async delete(id: string) {
    return safeSupabaseMutation<void>(() => supabase.from('kategori').delete().eq('id', id));
  },

  async getOrCreateCategories(names: string[], preloadedCategories?: Kategori[]) {
    const uniqueNames = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
    if (uniqueNames.length === 0) return { data: preloadedCategories ?? [], error: null };

    // Reuse preloaded categories when provided to avoid duplicate fetches
    let allCategories = preloadedCategories;
    if (!allCategories) {
      const existingRes = await this.getAll();
      if (existingRes.error) return { data: null, error: existingRes.error };
      allCategories = existingRes.data || [];
    }

    const existingMap = new Map<string, Kategori>();
    allCategories.forEach((c) => {
      existingMap.set(c.nama.trim().toLowerCase(), c);
    });

    const categoriesToReturn: Kategori[] = [];
    const seenReturnIds = new Set<string>();
    const missingNames: string[] = [];
    const seenMissingLower = new Set<string>();

    uniqueNames.forEach((name) => {
      const lowerName = name.toLowerCase();
      if (existingMap.has(lowerName)) {
        const match = existingMap.get(lowerName)!;
        if (!seenReturnIds.has(match.id)) {
          seenReturnIds.add(match.id);
          categoriesToReturn.push(match);
        }
      } else if (!seenMissingLower.has(lowerName)) {
        seenMissingLower.add(lowerName);
        missingNames.push(name);
      }
    });

    if (missingNames.length === 0) {
      return { data: categoriesToReturn, error: null };
    }

    const batchRes = await safeSupabaseMutation<Kategori[]>(() =>
      supabase
        .from('kategori')
        .upsert(
          missingNames.map((nama) => ({ nama })),
          { onConflict: 'nama', ignoreDuplicates: true },
        )
        .select(),
    );

    if (batchRes.error) {
      return { data: null, error: batchRes.error };
    }

    const insertedList = batchRes.data || [];
    const insertedMap = new Map<string, Kategori>();
    insertedList.forEach((c) => {
      insertedMap.set(c.nama.trim().toLowerCase(), c);
      if (!seenReturnIds.has(c.id)) {
        seenReturnIds.add(c.id);
        categoriesToReturn.push(c);
      }
    });

    const unresolvedNames = missingNames.filter((n) => !insertedMap.has(n.toLowerCase()));
    if (unresolvedNames.length > 0) {
      const refetchRes = await safeSupabaseQuery<Kategori[]>(() =>
        supabase.from('kategori').select('*').in('nama', unresolvedNames),
      );
      if (refetchRes.data) {
        refetchRes.data.forEach((c) => {
          if (!seenReturnIds.has(c.id)) {
            seenReturnIds.add(c.id);
            categoriesToReturn.push(c);
          }
        });
      }
    }

    return { data: categoriesToReturn, error: null };
  },
};
