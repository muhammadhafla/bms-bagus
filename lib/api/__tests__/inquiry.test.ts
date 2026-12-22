import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../client';
import { supplierInquiryApi } from '../inquiry';

vi.mock('../client', () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } }) },
  },
}));

describe('supplierInquiryApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips RPC when inventoryIds is empty for getSupplierHistory', async () => {
    const res = await supplierInquiryApi.getSupplierHistory([]);
    expect(res.data).toEqual([]);
    expect(res.error).toBeNull();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('calls get_item_supplier_history RPC with deduplicated ids and numeric coercion', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: [
        {
          inventory_id: 'inv-1',
          supplier_id: 'sup-1',
          supplier_nama: 'PT A',
          supplier_kontak: '0811',
          last_harga_final: '12500',
          last_harga_beli: '13000',
          last_tanggal: '2026-12-01',
          last_qty: '10',
          purchase_count: '3',
          has_global_discount: false,
          is_within_window: true,
          is_recommended: true,
        },
      ],
      error: null,
    } as any);

    const res = await supplierInquiryApi.getSupplierHistory(['inv-1', 'inv-1'], 180);
    expect(supabase.rpc).toHaveBeenCalledWith('get_item_supplier_history', {
      p_inventory_ids: ['inv-1'],
      p_days: 180,
    });
    expect(res.data?.[0].last_harga_final).toBe(12500);
    expect(res.data?.[0].purchase_count).toBe(3);
  });

  it('calls convert_inquiry_items_to_pembelian RPC cleanly', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: {
        updated_count: 1,
        skipped_sibling_count: 2,
        inquiry_status: 'partial',
        affected_inquiry_ids: ['inq-1', 'inq-2'],
      },
      error: null,
    } as any);

    const res = await supplierInquiryApi.markItemsConverted('inq-1', ['it-1'], 'pb-1');
    expect(supabase.rpc).toHaveBeenCalledWith('convert_inquiry_items_to_pembelian', {
      p_inquiry_id: 'inq-1',
      p_inquiry_item_ids: ['it-1'],
      p_pembelian_id: 'pb-1',
    });
    expect(res.data?.skipped_sibling_count).toBe(2);
    expect(res.data?.inquiry_status).toBe('partial');
  });

  it('filters list with multi-status, date range, and expanded supplier/item search', async () => {
    const chain: Record<string, any> = {};
    for (const method of ['select', 'order', 'eq', 'in', 'gte', 'lte', 'or', 'ilike', 'limit']) {
      chain[method] = vi.fn().mockReturnValue(chain);
    }
    chain.range = vi.fn().mockResolvedValue({ data: [], count: 0, error: null });

    const supplierChain: Record<string, any> = {};
    supplierChain.select = vi.fn().mockReturnValue(supplierChain);
    supplierChain.ilike = vi.fn().mockReturnValue(supplierChain);
    supplierChain.limit = vi.fn().mockResolvedValue({ data: [{ id: 'sup-99' }], error: null });

    const itemChain: Record<string, any> = {};
    itemChain.select = vi.fn().mockReturnValue(itemChain);
    itemChain.ilike = vi.fn().mockReturnValue(itemChain);
    itemChain.limit = vi.fn().mockResolvedValue({ data: [{ inquiry_id: 'inq-42' }], error: null });

    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'supplier') return supplierChain as any;
      if (table === 'supplier_inquiry_items') return itemChain as any;
      return chain as any;
    });

    await supplierInquiryApi.list({
      statuses: ['partial', 'converted'],
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      search: 'beras',
      sortBy: 'oldest',
    });

    expect(chain.order).toHaveBeenCalledWith('tanggal', { ascending: true });
    expect(chain.in).toHaveBeenCalledWith('status', ['partial', 'converted']);
    expect(chain.gte).toHaveBeenCalledWith('tanggal', '2026-12-01');
    expect(chain.lte).toHaveBeenCalledWith('tanggal', '2026-12-31');
    expect(chain.or).toHaveBeenCalledWith(
      'nomor_inquiry.ilike.%beras%,catatan.ilike.%beras%,supplier_id.in.(sup-99),id.in.(inq-42)',
    );
  });

  it('applies overdue filter and counts overdue_sent inquiries', async () => {
    const listChain: Record<string, any> = {};
    for (const method of ['select', 'order', 'eq', 'or']) {
      listChain[method] = vi.fn().mockReturnValue(listChain);
    }
    listChain.range = vi.fn().mockResolvedValue({ data: [], count: 0, error: null });

    vi.mocked(supabase.from).mockReturnValueOnce(listChain as any);
    await supplierInquiryApi.list({ overdueOnly: true, overdueDays: 3 });
    expect(listChain.eq).toHaveBeenCalledWith('status', 'sent');
    expect(listChain.or).toHaveBeenCalledWith(expect.stringContaining('sent_at.lte.'));

    const oldDate = new Date();
    oldDate.setUTCDate(oldDate.getUTCDate() - 6);
    const recentDate = new Date();
    recentDate.setUTCDate(recentDate.getUTCDate() - 1);

    const countChain: Record<string, any> = {
      select: vi.fn().mockResolvedValue({
        data: [
          { status: 'draft', sent_at: null, tanggal: oldDate.toISOString().slice(0, 10) },
          { status: 'sent', sent_at: oldDate.toISOString(), tanggal: oldDate.toISOString().slice(0, 10) },
          { status: 'sent', sent_at: recentDate.toISOString(), tanggal: recentDate.toISOString().slice(0, 10) },
          { status: 'partial', sent_at: null, tanggal: recentDate.toISOString().slice(0, 10) },
          { status: 'converted', sent_at: null, tanggal: recentDate.toISOString().slice(0, 10) },
        ],
        error: null,
      }),
    };
    vi.mocked(supabase.from).mockReturnValueOnce(countChain as any);
    const countsRes = await supplierInquiryApi.getStatusCounts('all');
    expect(countsRes.data).toEqual({
      draft: 1,
      sent: 2,
      quoted: 0,
      partial: 1,
      converted: 1,
      cancelled: 0,
      overdue_sent: 1,
    });
  });
});
