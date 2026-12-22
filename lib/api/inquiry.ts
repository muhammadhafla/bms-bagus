import { supabase } from './client';
import { safeQuery } from './utils';
import { sanitizeSearchQuery } from '@/lib/utils';
import {
  buildOverdueCutoff,
  getInquiryAgingDays,
  INQUIRY_OVERDUE_WARNING_DAYS,
} from '@/lib/utils/inquiry';
import type { Database } from '@/types/supabase';
import type {
  ActiveInquiryRef,
  ConvertInquiryResult,
  InquiryFilterOptions,
  InquiryGroupedDraft,
  InquiryItemStatus,
  InquiryStatus,
  InquiryStatusCounts,
  ItemSupplierHistory,
  SupplierInquiry,
  SupplierInquiryItem,
} from '@/types/inquiry';

function normalizeInquiryRow(raw: any): SupplierInquiry {
  const items = Array.isArray(raw.items)
    ? (raw.items as any[]).map(normalizeInquiryItemRow)
    : undefined;

  return {
    ...raw,
    supplier: raw.supplier || null,
    gudang: raw.gudang || null,
    items,
    item_count: items ? items.length : Number(raw.items?.[0]?.count ?? raw.item_count ?? 0),
  } as SupplierInquiry;
}

function normalizeInquiryItemRow(raw: any): SupplierInquiryItem {
  return {
    ...raw,
    qty_minta: Number(raw.qty_minta ?? 0),
    harga_referensi: raw.harga_referensi !== null && raw.harga_referensi !== undefined ? Number(raw.harga_referensi) : null,
    harga_penawaran: raw.harga_penawaran !== null && raw.harga_penawaran !== undefined ? Number(raw.harga_penawaran) : null,
    qty_tersedia: raw.qty_tersedia !== null && raw.qty_tersedia !== undefined ? Number(raw.qty_tersedia) : null,
  } as SupplierInquiryItem;
}

export const supplierInquiryApi = {
  async list(options: InquiryFilterOptions = {}) {
    const page = options.page || 1;
    const limit = options.limit || 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    return safeQuery<{ items: SupplierInquiry[]; total: number }>(async () => {
      let query = supabase
        .from('supplier_inquiries')
        .select(
          `
            *,
            supplier:supplier_id(id, nama, kontak, alamat),
            gudang:gudang_id(id, nama, kode_gudang),
            items:supplier_inquiry_items(id, nama_barang, item_status)
          `,
          { count: 'exact' },
        );

      if (options.sortBy === 'oldest') {
        query = query
          .order('tanggal', { ascending: true })
          .order('created_at', { ascending: true });
      } else {
        query = query.order('created_at', { ascending: false });
      }

      if (options.overdueOnly) {
        const overdueDays = options.overdueDays ?? INQUIRY_OVERDUE_WARNING_DAYS;
        const { cutoffDate, cutoffIso } = buildOverdueCutoff(overdueDays);
        query = query
          .eq('status', 'sent')
          .or(`sent_at.lte.${cutoffIso},and(sent_at.is.null,tanggal.lte.${cutoffDate})`);
      } else if (options.statuses && options.statuses.length > 0) {
        query = query.in('status', options.statuses);
      } else if (options.status && options.status !== 'all') {
        query = query.eq('status', options.status);
      }

      if (options.startDate) {
        query = query.gte('tanggal', options.startDate);
      }

      if (options.endDate) {
        query = query.lte('tanggal', options.endDate);
      }

      if (options.supplierIds && options.supplierIds.length > 0) {
        const hasUmum = options.supplierIds.includes('__UMUM__');
        const realIds = options.supplierIds.filter((id) => id !== '__UMUM__');
        if (hasUmum && realIds.length > 0) {
          query = query.or(`supplier_id.is.null,supplier_id.in.(${realIds.join(',')})`);
        } else if (hasUmum) {
          query = query.is('supplier_id', null);
        } else if (realIds.length > 0) {
          query = query.in('supplier_id', realIds);
        }
      }

      if (options.gudangId && options.gudangId !== 'all') {
        query = query.eq('gudang_id', options.gudangId);
      }

      if (options.groupId) {
        query = query.eq('inquiry_group_id', options.groupId);
      }

      if (options.search && options.search.trim()) {
        const clean = sanitizeSearchQuery(options.search);
        if (clean) {
          const orClauses = [
            `nomor_inquiry.ilike.%${clean}%`,
            `catatan.ilike.%${clean}%`,
          ];

          const [supplierMatchRes, itemMatchRes] = await Promise.all([
            supabase
              .from('supplier')
              .select('id')
              .ilike('nama', `%${clean}%`)
              .limit(100),
            supabase
              .from('supplier_inquiry_items')
              .select('inquiry_id')
              .ilike('nama_barang', `%${clean}%`)
              .limit(100),
          ]);

          const matchedSupplierIds = Array.from(
            new Set((supplierMatchRes.data || []).map((s) => s.id).filter(Boolean)),
          );
          if (matchedSupplierIds.length > 0) {
            orClauses.push(`supplier_id.in.(${matchedSupplierIds.join(',')})`);
          }

          const matchedInquiryIds = Array.from(
            new Set((itemMatchRes.data || []).map((it) => it.inquiry_id).filter(Boolean)),
          );
          if (matchedInquiryIds.length > 0) {
            orClauses.push(`id.in.(${matchedInquiryIds.join(',')})`);
          }

          query = query.or(orClauses.join(','));
        }
      }

      const result = await query.range(from, to);
      if (result.error) {
        return { data: null, error: result.error as Error };
      }

      const rows = (result.data || []) as any[];
      const groupCounts = new Map<string, number>();
      const groupIds = Array.from(
        new Set(rows.map((r) => r.inquiry_group_id).filter(Boolean) as string[]),
      );
      if (groupIds.length > 0) {
        const groupRes = await supabase
          .from('supplier_inquiries')
          .select('inquiry_group_id')
          .in('inquiry_group_id', groupIds);
        if (!groupRes.error && groupRes.data) {
          for (const g of groupRes.data) {
            if (g.inquiry_group_id) {
              groupCounts.set(
                g.inquiry_group_id,
                (groupCounts.get(g.inquiry_group_id) || 0) + 1,
              );
            }
          }
        }
      }

      const items = rows.map((row) => ({
        ...normalizeInquiryRow(row),
        item_count: Array.isArray(row.items) ? row.items.length : 0,
        group_size: row.inquiry_group_id ? groupCounts.get(row.inquiry_group_id) || 1 : 1,
      }));

      return {
        data: { items, total: result.count || 0 },
        error: null,
      };
    });
  },

  async getStatusCounts(gudangId?: string | null) {
    return safeQuery<InquiryStatusCounts>(async () => {
      let query = supabase.from('supplier_inquiries').select('status, sent_at, tanggal');
      if (gudangId && gudangId !== 'all') {
        query = query.eq('gudang_id', gudangId);
      }
      const res = await query;
      if (res.error) return { data: null, error: res.error as Error };

      const counts: InquiryStatusCounts = {
        draft: 0,
        sent: 0,
        quoted: 0,
        partial: 0,
        converted: 0,
        cancelled: 0,
        overdue_sent: 0,
      };
      const now = new Date();
      for (const row of res.data || []) {
        const st = row.status as InquiryStatus;
        if (st in counts) counts[st] += 1;
        if (st === 'sent') {
          const agingDays = getInquiryAgingDays(
            { status: st, sent_at: row.sent_at ?? null, tanggal: row.tanggal },
            now,
          );
          if (agingDays !== null && agingDays > INQUIRY_OVERDUE_WARNING_DAYS) {
            counts.overdue_sent += 1;
          }
        }
      }
      return { data: counts, error: null };
    });
  },

  async getById(id: string) {
    return safeQuery<SupplierInquiry>(async () => {
      const result = await supabase
        .from('supplier_inquiries')
        .select(
          `
            *,
            supplier:supplier_id(id, nama, kontak, alamat),
            gudang:gudang_id(id, nama, kode_gudang),
            items:supplier_inquiry_items(*)
          `,
        )
        .eq('id', id)
        .single();

      if (result.error) return { data: null, error: result.error as Error };
      const normalized = normalizeInquiryRow(result.data);
      normalized.items = (normalized.items || []).sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      );
      return { data: normalized, error: null };
    });
  },

  async getGroupById(groupId: string) {
    return safeQuery<SupplierInquiry[]>(async () => {
      const result = await supabase
        .from('supplier_inquiries')
        .select(
          `
            *,
            supplier:supplier_id(id, nama, kontak, alamat),
            gudang:gudang_id(id, nama, kode_gudang),
            items:supplier_inquiry_items(*)
          `,
        )
        .eq('inquiry_group_id', groupId)
        .order('created_at', { ascending: true });

      if (result.error) return { data: null, error: result.error as Error };
      const list = (result.data || []).map((row: any) => {
        const normalized = normalizeInquiryRow(row);
        normalized.items = (normalized.items || []).sort((a, b) =>
          a.created_at.localeCompare(b.created_at),
        );
        return normalized;
      });
      return { data: list, error: null };
    });
  },

  async createBatchFromGroups(
    groups: InquiryGroupedDraft[],
    meta: { gudangId: string | null; tanggal: string; catatan?: string | null },
  ) {
    return safeQuery<SupplierInquiry[]>(
      async () => {
        if (groups.length === 0) {
          return { data: null, error: new Error('Minimal 1 barang diperlukan untuk membuat inquiry') };
        }

        const {
          data: { user },
        } = await supabase.auth.getUser();
        const actorId = user?.id ?? null;
        const groupId = groups.length > 1 ? crypto.randomUUID() : null;
        const created: SupplierInquiry[] = [];

        for (const group of groups) {
          if (group.items.length === 0) continue;

          const { data: nomorInquiry, error: nomorErr } = await supabase.rpc(
            'generate_nomor_inquiry',
          );
          if (nomorErr || !nomorInquiry) {
            return {
              data: null,
              error: (nomorErr as Error) || new Error('Gagal membuat nomor inquiry'),
            };
          }

          const { data: header, error: headerErr } = await supabase
            .from('supplier_inquiries')
            .insert({
              nomor_inquiry: nomorInquiry,
              inquiry_group_id: groupId,
              supplier_id: group.supplierId,
              gudang_id: meta.gudangId,
              tanggal: meta.tanggal,
              status: 'draft',
              catatan: meta.catatan?.trim() || null,
              created_by: actorId,
              updated_by: actorId,
            })
            .select(
              `
                *,
                supplier:supplier_id(id, nama, kontak, alamat),
                gudang:gudang_id(id, nama, kode_gudang)
              `,
            )
            .single();

          if (headerErr || !header) {
            return { data: null, error: (headerErr as Error) || new Error('Gagal menyimpan inquiry') };
          }

          const itemPayloads = group.items.map((item) => ({
            inquiry_id: header.id,
            inventory_id: item.inventory_id,
            kode_barcode: item.kode_barcode,
            nama_barang: item.nama_barang,
            unit: item.unit || 'pcs',
            qty_minta: item.qty_minta,
            harga_referensi: item.harga_referensi,
            catatan_item: item.catatan_item,
            item_status: 'pending' as const,
          }));

          const { data: insertedItems, error: itemsErr } = await supabase
            .from('supplier_inquiry_items')
            .insert(itemPayloads)
            .select('*');

          if (itemsErr) {
            return { data: null, error: itemsErr as Error };
          }

          created.push({
            ...normalizeInquiryRow(header),
            items: (insertedItems || []).map(normalizeInquiryItemRow),
          });
        }

        return { data: created, error: null };
      },
      { isMutation: true },
    );
  },

  async updateHeader(
    id: string,
    patch: Partial<{
      supplier_id: string | null;
      gudang_id: string | null;
      tanggal: string;
      status: InquiryStatus;
      catatan: string | null;
      sent_at: string | null;
      quoted_at: string | null;
    }>,
  ) {
    return safeQuery<SupplierInquiry>(
      async () => {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const { data, error } = await supabase
          .from('supplier_inquiries')
          .update({
            ...patch,
            ...(user?.id ? { updated_by: user.id } : {}),
          })
          .eq('id', id)
          .select(
            `
              *,
              supplier:supplier_id(id, nama, kontak, alamat),
              gudang:gudang_id(id, nama, kode_gudang),
              items:supplier_inquiry_items(*)
            `,
          )
          .single();

        if (error) return { data: null, error: error as Error };
        return { data: normalizeInquiryRow(data), error: null };
      },
      { isMutation: true },
    );
  },

  async addItem(
    inquiryId: string,
    item: {
      inventory_id: string | null;
      kode_barcode?: string | null;
      nama_barang: string;
      unit?: string | null;
      qty_minta: number;
      harga_referensi?: number | null;
      catatan_item?: string | null;
    },
  ) {
    return safeQuery<SupplierInquiryItem>(
      async () => {
        const { data, error } = await supabase
          .from('supplier_inquiry_items')
          .insert({
            inquiry_id: inquiryId,
            inventory_id: item.inventory_id,
            kode_barcode: item.kode_barcode?.trim() || null,
            nama_barang: item.nama_barang.trim(),
            unit: item.unit?.trim() || 'pcs',
            qty_minta: item.qty_minta,
            harga_referensi: item.harga_referensi ?? null,
            catatan_item: item.catatan_item?.trim() || null,
            item_status: 'pending',
          })
          .select('*')
          .single();

        if (error) return { data: null, error: error as Error };
        return { data: normalizeInquiryItemRow(data), error: null };
      },
      { isMutation: true },
    );
  },

  async updateItemReplies(
    updates: Array<{
      id: string;
      inquiry_id: string;
      qty_minta?: number;
      harga_penawaran: number | null;
      qty_tersedia: number | null;
      catatan_item?: string | null;
      item_status?: InquiryItemStatus;
    }>,
  ) {
    return safeQuery<boolean>(
      async () => {
        const touchedInquiryIds = new Set<string>();

        for (const u of updates) {
          const hasReply = u.harga_penawaran !== null || u.qty_tersedia !== null;
          const nextStatus: InquiryItemStatus | undefined =
            u.item_status && u.item_status !== 'pending'
              ? u.item_status
              : hasReply
                ? 'quoted'
                : u.item_status;

          const payload: Database['public']['Tables']['supplier_inquiry_items']['Update'] = {
            harga_penawaran: u.harga_penawaran,
            qty_tersedia: u.qty_tersedia,
          };
          if (u.qty_minta !== undefined) payload.qty_minta = u.qty_minta;
          if (u.catatan_item !== undefined) payload.catatan_item = u.catatan_item;
          if (nextStatus !== undefined) payload.item_status = nextStatus;

          const { error } = await supabase
            .from('supplier_inquiry_items')
            .update(payload)
            .eq('id', u.id);

          if (error) return { data: null, error: error as Error };
          if (nextStatus === 'quoted') touchedInquiryIds.add(u.inquiry_id);
        }

        if (touchedInquiryIds.size > 0) {
          const nowIso = new Date().toISOString();
          await supabase
            .from('supplier_inquiries')
            .update({ status: 'quoted', quoted_at: nowIso })
            .in('id', Array.from(touchedInquiryIds))
            .in('status', ['draft', 'sent']);
        }

        return { data: true, error: null };
      },
      { isMutation: true },
    );
  },

  async deleteItem(itemId: string) {
    return safeQuery<boolean>(
      async () => {
        const { error } = await supabase
          .from('supplier_inquiry_items')
          .delete()
          .eq('id', itemId);
        if (error) return { data: null, error: error as Error };
        return { data: true, error: null };
      },
      { isMutation: true },
    );
  },

  async linkInventoryItem(
    itemId: string,
    inventory: { id: string; kode_barcode: string; nama_barang: string; unit?: string | null },
  ) {
    return safeQuery<SupplierInquiryItem>(
      async () => {
        const { data, error } = await supabase
          .from('supplier_inquiry_items')
          .update({
            inventory_id: inventory.id,
            kode_barcode: inventory.kode_barcode,
            nama_barang: inventory.nama_barang,
            ...(inventory.unit ? { unit: inventory.unit } : {}),
          })
          .eq('id', itemId)
          .select('*')
          .single();

        if (error) return { data: null, error: error as Error };
        return { data: normalizeInquiryItemRow(data), error: null };
      },
      { isMutation: true },
    );
  },

  async getSupplierHistory(inventoryIds: string[], days = 180) {
    return safeQuery<ItemSupplierHistory[]>(async () => {
      const uniqueIds = Array.from(new Set(inventoryIds.filter(Boolean)));
      if (uniqueIds.length === 0) return { data: [], error: null };

      const { data, error } = await supabase.rpc('get_item_supplier_history', {
        p_inventory_ids: uniqueIds,
        p_days: days,
      });

      if (error) return { data: null, error: error as Error };
      return {
        data: (data || []).map((row: any) => ({
          ...row,
          last_harga_final: Number(row.last_harga_final ?? 0),
          last_harga_beli: Number(row.last_harga_beli ?? 0),
          last_qty: Number(row.last_qty ?? 0),
          purchase_count: Number(row.purchase_count ?? 0),
        })) as ItemSupplierHistory[],
        error: null,
      };
    });
  },

  async getActiveInquiryRefs(gudangId?: string | null) {
    return safeQuery<ActiveInquiryRef[]>(async () => {
      const { data, error } = await supabase.rpc('get_active_inquiry_inventory_ids', {
        p_gudang_id: gudangId && gudangId !== 'all' ? gudangId : undefined,
      });
      if (error) return { data: null, error: error as Error };
      return {
        data: (data || []).map((row: any) => ({
          inventory_id: row.inventory_id,
          active_count: Number(row.active_count ?? 0),
          nomor_inquiries: Array.isArray(row.nomor_inquiries) ? row.nomor_inquiries : [],
        })) as ActiveInquiryRef[],
        error: null,
      };
    });
  },

  async markItemsConverted(
    inquiryId: string,
    inquiryItemIds: string[],
    pembelianId: string,
  ) {
    return safeQuery<ConvertInquiryResult>(
      async () => {
        const { data, error } = await supabase.rpc('convert_inquiry_items_to_pembelian', {
          p_inquiry_id: inquiryId,
          p_inquiry_item_ids: inquiryItemIds,
          p_pembelian_id: pembelianId,
        });
        if (error) return { data: null, error: error as Error };
        return { data: data as unknown as ConvertInquiryResult, error: null };
      },
      { isMutation: true },
    );
  },

  async deleteInquiry(id: string) {
    return safeQuery<boolean>(
      async () => {
        const { error } = await supabase.from('supplier_inquiries').delete().eq('id', id);
        if (error) return { data: null, error: error as Error };
        return { data: true, error: null };
      },
      { isMutation: true },
    );
  },
};
