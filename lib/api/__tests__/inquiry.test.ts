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
});
