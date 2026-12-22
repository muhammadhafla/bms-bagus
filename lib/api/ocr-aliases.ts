import { supabase } from './client';
import { normalizeOcrAlias } from '@/lib/utils/ocr-invoice';

export interface SupplierOcrAlias {
  id: string;
  supplier_id: string;
  raw_alias: string;
  normalized_alias: string;
  inventory_id: string;
  usage_count: number;
  created_at: string;
  updated_at: string;
  inventory?: {
    id: string;
    nama_barang: string;
    kode_barcode: string | null;
    is_discontinued: boolean | null;
  } | null;
  supplier?: {
    id: string;
    nama: string;
  } | null;
}

export interface SupplierOcrContext {
  customNote: string;
  aliases: SupplierOcrAlias[];
}

export interface UpsertSupplierOcrAliasInput {
  raw_alias: string;
  inventory_id: string;
}

// Type helper because local types/supabase.ts is synced after prod migration
type UntypedSupabaseClient = {
  from: (table: string) => {
    select: (cols: string) => UntypedQuery;
    insert: (payload: Record<string, unknown>) => UntypedQuery;
    update: (payload: Record<string, unknown>) => UntypedQuery;
    delete: () => UntypedQuery;
  };
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};

interface UntypedQuery {
  eq: (col: string, val: unknown) => UntypedQuery;
  order: (col: string, opts?: { ascending?: boolean }) => UntypedQuery;
  limit: (n: number) => UntypedQuery;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
  single: () => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }>;
  select: (cols: string) => UntypedQuery;
  then: PromiseLike<{ data: unknown; error: { message: string } | null }>['then'];
}

const db = supabase as unknown as UntypedSupabaseClient;

export const ocrAliasesApi = {
  async getSupplierOcrContext(supplierId: string): Promise<SupplierOcrContext> {
    if (!supplierId) return { customNote: '', aliases: [] };

    const [supRes, aliasRes] = await Promise.all([
      db.from('supplier').select('ocr_custom_note').eq('id', supplierId).maybeSingle(),
      db
        .from('supplier_ocr_aliases')
        .select(
          'id, supplier_id, raw_alias, normalized_alias, inventory_id, usage_count, created_at, updated_at, inventory:inventory_id(id, nama_barang, kode_barcode, is_discontinued)',
        )
        .eq('supplier_id', supplierId)
        .order('usage_count', { ascending: false })
        .limit(200),
    ]);

    const customNote =
      !supRes.error && typeof supRes.data?.ocr_custom_note === 'string'
        ? supRes.data.ocr_custom_note
        : '';

    const aliases =
      !aliasRes.error && Array.isArray(aliasRes.data)
        ? (aliasRes.data as SupplierOcrAlias[])
        : [];

    return { customNote, aliases };
  },

  async updateSupplierOcrCustomNote(
    supplierId: string,
    customNote: string,
  ): Promise<{ error: { message: string } | null }> {
    const { error } = await db.rpc('update_supplier_ocr_custom_note', {
      p_supplier_id: supplierId,
      p_custom_note: customNote.trim().slice(0, 500),
    });
    return { error };
  },

  async upsertSupplierOcrAliases(
    supplierId: string,
    entries: UpsertSupplierOcrAliasInput[],
  ): Promise<{ count: number; error: { message: string } | null }> {
    if (!supplierId || entries.length === 0) return { count: 0, error: null };

    const prepared = entries
      .map((e) => ({
        raw_alias: e.raw_alias.trim().slice(0, 200),
        normalized_alias: normalizeOcrAlias(e.raw_alias).slice(0, 200),
        inventory_id: e.inventory_id,
      }))
      .filter((e) => e.normalized_alias.length >= 2 && Boolean(e.inventory_id));

    if (prepared.length === 0) return { count: 0, error: null };

    const { data, error } = await db.rpc('upsert_supplier_ocr_aliases', {
      p_supplier_id: supplierId,
      p_entries: prepared,
    });
    return { count: typeof data === 'number' ? data : 0, error };
  },

  async listAliases(params?: {
    supplierId?: string;
    limit?: number;
  }): Promise<{ data: SupplierOcrAlias[]; error: { message: string } | null }> {
    let query = db
      .from('supplier_ocr_aliases')
      .select(
        'id, supplier_id, raw_alias, normalized_alias, inventory_id, usage_count, created_at, updated_at, inventory:inventory_id(id, nama_barang, kode_barcode, is_discontinued), supplier:supplier_id(id, nama)',
      )
      .order('updated_at', { ascending: false })
      .limit(params?.limit ?? 200);

    if (params?.supplierId) {
      query = query.eq('supplier_id', params.supplierId);
    }

    const res = await query;
    return {
      data: Array.isArray(res.data) ? (res.data as SupplierOcrAlias[]) : [],
      error: res.error,
    };
  },

  async deleteAlias(id: string): Promise<{ error: { message: string } | null }> {
    const res = await db.from('supplier_ocr_aliases').delete().eq('id', id);
    return { error: res.error };
  },

  async updateAliasTarget(
    id: string,
    rawAlias: string,
    inventoryId: string,
  ): Promise<{ error: { message: string } | null }> {
    const normalized = normalizeOcrAlias(rawAlias);
    if (normalized.length < 2) {
      return { error: { message: 'Singkatan alias minimal 2 karakter.' } };
    }
    const res = await db
      .from('supplier_ocr_aliases')
      .update({
        raw_alias: rawAlias.trim().slice(0, 200),
        normalized_alias: normalized.slice(0, 200),
        inventory_id: inventoryId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
    return { error: res.error };
  },
};
