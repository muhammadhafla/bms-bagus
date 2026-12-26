import { supabase } from './client';
import { safeQuery, safeSupabaseMutation, safeSupabaseQuery } from './utils';
import { validateSupplier } from '@/lib/validation';

export interface Supplier {
  id: string;
  nama: string;
  kontak?: string | null;
  alamat?: string | null;
  is_active: boolean;
  created_at: string | null;
}

export interface SupplierMutationInput {
  nama: string;
  kontak?: string | null;
  alamat?: string | null;
  is_active?: boolean;
}

export interface DeleteSupplierResult {
  deleted: boolean;
  reason?: 'foreign_key';
}

export interface SupplierCanDeleteResult {
  can_delete: boolean;
  pembelian_count: number;
  return_count: number;
}

function validateAndBuildSupplierPayload(data: SupplierMutationInput, defaultActive?: boolean) {
  const validation = validateSupplier(data);
  if (!validation.success) {
    return {
      payload: null,
      error: { message: validation.error.issues[0]?.message || 'Data supplier tidak valid' },
    };
  }
  const { nama, kontak, alamat, is_active } = validation.data;
  const resolvedActive = is_active !== undefined ? is_active : defaultActive;
  return {
    payload: {
      nama,
      ...(kontak !== undefined ? { kontak } : {}),
      ...(alamat !== undefined ? { alamat } : {}),
      ...(resolvedActive !== undefined ? { is_active: resolvedActive } : {}),
    },
    error: null,
  };
}

export const supplierApi = {
  async getAll(options?: { activeOnly?: boolean }) {
    return safeSupabaseQuery<Supplier[]>(() => {
      let query = supabase
        .from('supplier')
        .select('*')
        .order('is_active', { ascending: false })
        .order('nama');

      if (options?.activeOnly) {
        query = query.eq('is_active', true);
      }

      return query;
    });
  },

  async getByName(nama: string) {
    return safeSupabaseQuery<Supplier>(() =>
      supabase.from('supplier').select('*').eq('nama', nama).single(),
    );
  },

  async create(data: SupplierMutationInput) {
    const { payload, error } = validateAndBuildSupplierPayload(data, true);
    if (error || !payload) {
      return { data: null, error };
    }
    return safeSupabaseMutation<Supplier>(() =>
      supabase.from('supplier').insert(payload).select().single(),
    );
  },

  async getOrCreate(nama: string) {
    const existing = await this.getByName(nama);
    if (existing.data) {
      return existing;
    }
    return this.create({ nama });
  },

  async update(id: string, data: SupplierMutationInput) {
    const { payload, error } = validateAndBuildSupplierPayload(data);
    if (error || !payload) {
      return { data: null, error };
    }
    return safeSupabaseMutation<Supplier>(() =>
      supabase.from('supplier').update(payload).eq('id', id).select().single(),
    );
  },

  async setActive(id: string, is_active: boolean) {
    return safeSupabaseMutation<Supplier>(() =>
      supabase.from('supplier').update({ is_active }).eq('id', id).select().single(),
    );
  },

  async checkCanDelete(id: string) {
    return safeSupabaseQuery<SupplierCanDeleteResult>(() =>
      supabase.rpc('check_supplier_can_delete', { p_id: id }),
    );
  },

  async delete(id: string) {
    return safeQuery<DeleteSupplierResult>(
      async () => {
        const result = await supabase.from('supplier').delete().eq('id', id);
        if (result.error) {
          const pgError = result.error as { code?: string; message?: string };
          if (
            pgError.code === '23503' ||
            pgError.message?.toLowerCase().includes('foreign key')
          ) {
            return { data: { deleted: false, reason: 'foreign_key' }, error: null };
          }
          return { data: null, error: result.error as Error };
        }
        return { data: { deleted: true }, error: null };
      },
      { isMutation: true },
    );
  },
};
