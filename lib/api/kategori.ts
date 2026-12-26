import { supabase } from './client';
import { safeSupabaseMutation, safeSupabaseQuery } from './utils';

export interface Kategori {
  id: string;
  nama: string;
  created_at: string | null;
}

export const kategoriApi = {
  async getAll() {
    return safeSupabaseQuery<Kategori[]>(() =>
      supabase.from('kategori').select('*').order('nama'),
    );
  },

  async getByName(nama: string) {
    return safeSupabaseQuery<Kategori>(() =>
      supabase.from('kategori').select('*').eq('nama', nama).maybeSingle(),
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

  async delete(id: string) {
    return safeSupabaseMutation<void>(() => supabase.from('kategori').delete().eq('id', id));
  },

  async getOrCreateCategories(names: string[]) {
    const uniqueNames = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
    if (uniqueNames.length === 0) return { data: [], error: null };

    // Get all existing categories
    const existingRes = await this.getAll();
    if (existingRes.error) return { data: null, error: existingRes.error };

    const existingMap = new Map<string, Kategori>();
    const allCategories = existingRes.data || [];

    allCategories.forEach((c) => {
      existingMap.set(c.nama.toLowerCase(), c);
    });

    const categoriesToReturn: Kategori[] = [];
    const missingNames: string[] = [];
    const seenMissingLower = new Set<string>();

    uniqueNames.forEach((name) => {
      const lowerName = name.toLowerCase();
      if (existingMap.has(lowerName)) {
        categoriesToReturn.push(existingMap.get(lowerName)!);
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
      insertedMap.set(c.nama.toLowerCase(), c);
      categoriesToReturn.push(c);
    });

    const unresolvedNames = missingNames.filter((n) => !insertedMap.has(n.toLowerCase()));
    if (unresolvedNames.length > 0) {
      const refetchRes = await safeSupabaseQuery<Kategori[]>(() =>
        supabase.from('kategori').select('*').in('nama', unresolvedNames),
      );
      if (refetchRes.data) {
        categoriesToReturn.push(...refetchRes.data);
      }
    }

    return { data: categoriesToReturn, error: null };
  },
};
