import { getLocalDateString } from '@/lib/utils';
import { supabase } from './client';
import { Database } from '@/types/supabase';

export type LedgerTipe = Database['public']['Enums']['ledger_tipe'];
export type LedgerSumber = Database['public']['Enums']['ledger_sumber'];

export type PengeluaranOperasional = Database['public']['Tables']['pengeluaran_operasional']['Row'];
export type BukuBesar = Database['public']['Tables']['buku_besar']['Row'];

export interface LedgerPaginatedItem {
  id: string;
  tanggal: string;
  tipe_transaksi: string;
  sumber: string;
  referensi_id: string | null;
  keterangan: string;
  nominal: number;
  created_by: string | null;
  created_at: string;
  gudang_id: string | null;
  profiles: { nama: string | null } | null;
  gudang: { id: string | null; nama: string | null; kode_gudang: string | null } | null;
  saldo_berjalan: number;
}

export interface LedgerPaginatedResult {
  items: LedgerPaginatedItem[];
  total_count: number;
  total_pemasukan: number;
  total_pengeluaran: number;
  opening_balance: number;
  net_balance: number;
  closing_balance: number;
  page: number;
  limit: number;
}

export const ledgerApi = {
  // Mengambil daftar Pengeluaran Operasional (dibatasi agar tidak unbounded)
  async getPengeluaranOperasional(
    startDate?: string,
    endDate?: string,
    kategori?: string,
    gudangId?: string,
    options?: { limit?: number; offset?: number },
  ) {
    const limit = Math.max(1, Math.min(1000, options?.limit ?? 500));
    const offset = Math.max(0, options?.offset ?? 0);

    let query = supabase
      .from('pengeluaran_operasional')
      .select(
        'id, tanggal, kategori, nominal, keterangan, metode_pembayaran, gudang_id, created_by, created_at, updated_at, profiles(nama), gudang:gudang_id(id, nama, kode_gudang)',
      )
      .order('tanggal', { ascending: false })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (startDate) query = query.gte('tanggal', startDate);
    if (endDate) query = query.lte('tanggal', endDate);
    if (kategori) query = query.eq('kategori', kategori);
    if (gudangId) query = query.eq('gudang_id', gudangId);

    const { data, error } = await query;
    if (error) throw error;
    return data;
  },

  // Menambahkan Pengeluaran Operasional Baru
  async insertPengeluaranOperasional(
    payload: Omit<PengeluaranOperasional, 'id' | 'created_at' | 'updated_at' | 'created_by'>
  ) {
    let targetGudangId = payload.gudang_id;
    if (!targetGudangId) {
      const { data: defGudang } = await supabase
        .from('gudang')
        .select('id')
        .eq('is_default', true)
        .maybeSingle();
      targetGudangId = defGudang?.id || null;
    }

    const { data, error } = await supabase
      .from('pengeluaran_operasional')
      .insert([{ ...payload, gudang_id: targetGudangId }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Mengubah Pengeluaran Operasional
  async updatePengeluaranOperasional(
    id: string,
    payload: Partial<Omit<PengeluaranOperasional, 'id' | 'created_at' | 'updated_at' | 'created_by'>>
  ) {
    const { data, error } = await supabase
      .from('pengeluaran_operasional')
      .update(payload)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Menghapus Pengeluaran Operasional (koreksi)
  async deletePengeluaranOperasional(id: string) {
    const { data, error } = await supabase
      .from('pengeluaran_operasional')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return data;
  },

  // Mengambil Saldo Awal Kumulatif sebelum tanggal tertentu
  async getOpeningBalance(startDate?: string, gudangId?: string): Promise<number> {
    if (!startDate) return 0;

    const { data, error } = await supabase.rpc('get_ledger_opening_balance', {
      p_start_date: startDate,
      p_gudang_id: gudangId ?? undefined,
    });

    if (error) {
      console.error('Error fetching ledger opening balance:', error);
      throw error;
    }
    return Number(data) || 0;
  },

  // Mengambil Data Buku Besar terpaginasi + ringkasan agregat dari server
  async getBukuBesarPaginated(params: {
    startDate?: string;
    endDate?: string;
    tipe?: LedgerTipe;
    sumber?: LedgerSumber;
    search?: string;
    gudangId?: string;
    page?: number;
    limit?: number;
  }): Promise<LedgerPaginatedResult> {
    const { data, error } = await supabase.rpc('get_ledger_paginated', {
      p_start_date: params.startDate || undefined,
      p_end_date: params.endDate || undefined,
      p_tipe: params.tipe || undefined,
      p_sumber: params.sumber || undefined,
      p_search: params.search || undefined,
      p_gudang_id: params.gudangId || undefined,
      p_page: params.page || 1,
      p_limit: params.limit || 50,
    });

    if (error) throw error;
    return data as unknown as LedgerPaginatedResult;
  },

  // Mengambil Data Buku Besar dengan filter lengkap
  async getBukuBesar(
    startDate?: string,
    endDate?: string,
    tipe?: LedgerTipe,
    sumber?: LedgerSumber,
    search?: string,
    gudangId?: string
  ) {
    const { data, error } = await supabase.rpc('get_ledger_with_balance', {
      p_start_date: startDate || undefined,
      p_end_date: endDate || undefined,
      p_tipe: tipe || undefined,
      p_sumber: sumber || undefined,
      p_search: search || undefined,
      p_gudang_id: gudangId || undefined,
    });

    if (error) throw error;
    return data;
  },

  // Penyesuaian Saldo Kas Manual (Dua Arah: Tambah Modal / Tarik Modal / Selisih Kas)
  async insertPenyesuaianSaldo(params: {
    nominal: number;
    tipe: LedgerTipe;
    sumber?: LedgerSumber;
    keterangan: string;
    tanggal?: string;
    gudang_id?: string;
  }) {
    let targetGudangId: string | null | undefined = params.gudang_id;
    if (!targetGudangId) {
      const { data: defGudang } = await supabase
        .from('gudang')
        .select('id')
        .eq('is_default', true)
        .maybeSingle();
      targetGudangId = defGudang?.id || null;
    }

    const { data, error } = await supabase
      .from('buku_besar')
      .insert([{
        tipe_transaksi: params.tipe,
        sumber: params.sumber || 'MODAL',
        nominal: params.nominal,
        keterangan: params.keterangan,
        tanggal: params.tanggal || getLocalDateString(),
        gudang_id: targetGudangId,
      }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Set Saldo Awal Buku Besar (Backward compatibility)
  async insertSaldoAwalBukuBesar(nominal: number, keterangan: string, gudang_id?: string) {
    return this.insertPenyesuaianSaldo({
      nominal,
      tipe: 'PEMASUKAN',
      sumber: 'MODAL',
      keterangan,
      gudang_id,
    });
  }
};
