import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpcMock, fromMock, getUserMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  getUserMock: vi.fn(),
}));

vi.mock('../client', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
    auth: { getUser: getUserMock },
  },
}));

import { stockOpnameApi } from '../stockOpname';

describe('stockOpnameApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'admin-1' } } });
  });

  it('calls approve_and_process_opname RPC via safeQuery', async () => {
    rpcMock.mockResolvedValue({
      data: { success: true, processed_items: 5, opname_id: 'op-1' },
      error: null,
    });

    const res = await stockOpnameApi.approve('op-1');
    expect(res.error).toBeNull();
    expect(res.data).toEqual({ success: true, processed_items: 5, opname_id: 'op-1' });
    expect(rpcMock).toHaveBeenCalledWith('approve_and_process_opname', { p_opname_id: 'op-1' });
  });

  it('returns error when reject is called without an authenticated user', async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });

    const res = await stockOpnameApi.reject('op-1', 'Data tidak sesuai');
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe('User not authenticated');
  });

  it('returns inventory lookup failure cleanly in addItem without throwing unhandled exception', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'stock_opname') {
        return {
          select: () => ({
            eq: () => ({ single: vi.fn().mockResolvedValue({ data: { gudang_id: null }, error: null }) }),
          }),
        };
      }
      if (table === 'inventory') {
        return {
          select: () => ({
            eq: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: null }) }),
          }),
        };
      }
      return {};
    });

    const res = await stockOpnameApi.addItem('op-1', 'missing-inv');
    expect(res.data).toBeNull();
    expect(res.error?.message).toBe('Inventory not found');
  });

  describe('bulkUpdateItems', () => {
    it('returns early with updated_count 0 when items list is empty', async () => {
      const res = await stockOpnameApi.bulkUpdateItems('op-1', []);
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ success: true, updated_count: 0 });
      expect(rpcMock).not.toHaveBeenCalled();
    });

    it('calls bulk_update_opname_items RPC with p_opname_id and p_items', async () => {
      rpcMock.mockResolvedValue({
        data: { success: true, updated_count: 2 },
        error: null,
      });

      const payload = [
        { id: 'item-1', physical_stock: 10, reason: 'selisih', note: 'rak A' },
        { id: 'item-2', physical_stock: 0, reason: null, note: null },
      ];
      const res = await stockOpnameApi.bulkUpdateItems('op-1', payload);

      expect(res.error).toBeNull();
      expect(res.data).toEqual({ success: true, updated_count: 2 });
      expect(rpcMock).toHaveBeenCalledWith('bulk_update_opname_items', {
        p_opname_id: 'op-1',
        p_items: payload,
      });
    });
  });

  describe('submitForApproval', () => {
    it('updates status to pending even when an item has difference != 0 without reason', async () => {
      const updateMaybeSingleMock = vi.fn().mockResolvedValue({
        data: { id: 'op-1', status: 'pending' },
        error: null,
      });
      const statusEqMock = vi.fn().mockReturnValue({
        select: () => ({ maybeSingle: updateMaybeSingleMock }),
      });
      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname') {
          return {
            update: () => ({
              eq: () => ({
                eq: statusEqMock,
              }),
            }),
          };
        }
        return {};
      });

      const res = await stockOpnameApi.submitForApproval('op-1');
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ id: 'op-1', status: 'pending' });
      expect(statusEqMock).toHaveBeenCalledWith('status', 'draft');
    });

    it('updates status to pending when all differences have reasons', async () => {
      const updateMaybeSingleMock = vi.fn().mockResolvedValue({
        data: { id: 'op-1', status: 'pending' },
        error: null,
      });
      const statusEqMock = vi.fn().mockReturnValue({
        select: () => ({ maybeSingle: updateMaybeSingleMock }),
      });
      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname_items') {
          return {
            select: () => ({
              eq: vi.fn().mockResolvedValue({
                data: [{ difference: -2, reason: 'rusak' }],
                error: null,
              }),
            }),
          };
        }
        if (table === 'stock_opname') {
          return {
            update: () => ({
              eq: () => ({
                eq: statusEqMock,
              }),
            }),
          };
        }
        return {};
      });

      const res = await stockOpnameApi.submitForApproval('op-1');
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ id: 'op-1', status: 'pending' });
      expect(statusEqMock).toHaveBeenCalledWith('status', 'draft');
    });

    it('returns error when opname status is no longer draft', async () => {
      const updateMaybeSingleMock = vi.fn().mockResolvedValue({
        data: null,
        error: null,
      });
      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname_items') {
          return {
            select: () => ({
              eq: vi.fn().mockResolvedValue({
                data: [{ difference: 0, reason: null }],
                error: null,
              }),
            }),
          };
        }
        if (table === 'stock_opname') {
          return {
            update: () => ({
              eq: () => ({
                eq: () => ({
                  select: () => ({ maybeSingle: updateMaybeSingleMock }),
                }),
              }),
            }),
          };
        }
        return {};
      });

      const res = await stockOpnameApi.submitForApproval('op-1');
      expect(res.data).toBeNull();
      expect(res.error?.message).toBe(
        'Stock opname sudah disubmit atau bukan berstatus draft lagi. Silakan muat ulang halaman.',
      );
    });
  });

  describe('create & addItem branch stock resolution', () => {
    it('resolves gudang_id from profile default or default gudang when omitted in create()', async () => {
      const insertMock = vi.fn().mockReturnValue({
        select: () => ({
          single: vi.fn().mockResolvedValue({ data: { id: 'op-new', gudang_id: 'g-def' }, error: null }),
        }),
      });
      fromMock.mockImplementation((table: string) => {
        if (table === 'profiles') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { default_gudang_id: null } }) }),
            }),
          };
        }
        if (table === 'gudang') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'g-def' } }) }),
            }),
          };
        }
        if (table === 'stock_opname') {
          return { insert: insertMock };
        }
        return {};
      });

      const res = await stockOpnameApi.create({ opname_date: '2026-11-30', note: 'Bulanan' });
      expect(res.error).toBeNull();
      expect(insertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          gudang_id: 'g-def',
          status: 'draft',
          opname_date: '2026-11-30',
        }),
      );
    });

    it('uses branch inventory_stocks.stok when opname has gudang_id in addItem()', async () => {
      const insertItemMock = vi.fn().mockReturnValue({
        select: () => ({
          single: vi.fn().mockResolvedValue({
            data: { id: 'item-new', system_stock: 15, physical_stock: 15 },
            error: null,
          }),
        }),
      });
      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname') {
          return {
            select: () => ({
              eq: () => ({ single: vi.fn().mockResolvedValue({ data: { gudang_id: 'g-1' }, error: null }) }),
            }),
          };
        }
        if (table === 'inventory') {
          return {
            select: () => ({
              eq: () => ({
                single: vi.fn().mockResolvedValue({
                  data: { id: 'inv-1', nama_barang: 'Kertas', stok: 99, kode_barcode: 'K1', unit: 'rim' },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'inventory_stocks') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { stok: 15 }, error: null }) }),
              }),
            }),
          };
        }
        if (table === 'stock_opname_items') {
          return { insert: insertItemMock };
        }
        return {};
      });

      const res = await stockOpnameApi.addItem('op-1', 'inv-1');
      expect(res.error).toBeNull();
      expect(insertItemMock).toHaveBeenCalledWith(
        expect.objectContaining({
          system_stock: 15,
          physical_stock: 15,
        }),
      );
    });

    it('fetches existing item and sets alreadyExists on unique violation (23505)', async () => {
      const invData = {
        id: 'inv-dup',
        nama_barang: 'Gula Pasir',
        stok: 20,
        kode_barcode: '123',
        unit: 'kg',
      };
      const existingRow = {
        id: 'item-existing',
        stock_opname_id: 'op-1',
        inventory_id: 'inv-dup',
        system_stock: 20,
        physical_stock: 18,
        difference: -2,
        adjusted: false,
        reason: null,
        note: null,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
      };

      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname') {
          return {
            select: () => ({
              eq: () => ({
                single: vi.fn().mockResolvedValue({ data: { gudang_id: null }, error: null }),
              }),
            }),
          };
        }
        if (table === 'inventory') {
          return {
            select: () => ({
              eq: () => ({
                single: vi.fn().mockResolvedValue({ data: invData, error: null }),
              }),
            }),
          };
        }
        if (table === 'stock_opname_items') {
          return {
            insert: () => ({
              select: () => ({
                single: vi.fn().mockResolvedValue({
                  data: null,
                  error: {
                    code: '23505',
                    message:
                      'duplicate key value violates unique constraint "stock_opname_items_opname_inventory_unique"',
                  },
                }),
              }),
            }),
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({ data: existingRow, error: null }),
                }),
              }),
            }),
          };
        }
        return {};
      });

      const res = await stockOpnameApi.addItem('op-1', 'inv-dup');
      expect(res.error).toBeNull();
      expect(res).toEqual({
        data: { ...existingRow, inventory: invData },
        error: null,
        alreadyExists: true,
      });
    });

    it('skips redundant stock_opname and inventory queries when prefetched data is passed to addItem()', async () => {
      const insertItemMock = vi.fn().mockReturnValue({
        select: () => ({
          single: vi.fn().mockResolvedValue({
            data: { id: 'item-fast', system_stock: 25, physical_stock: 25 },
            error: null,
          }),
        }),
      });

      const queriedTables: string[] = [];
      fromMock.mockImplementation((table: string) => {
        queriedTables.push(table);
        if (table === 'inventory_stocks') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({ data: { stok: 25 }, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === 'stock_opname_items') {
          return { insert: insertItemMock };
        }
        return {};
      });

      const prefetchedInv = {
        id: 'inv-fast',
        nama_barang: 'Teh Kotak',
        stok: 50,
        kode_barcode: 'TK-1',
        unit: 'pcs',
      };

      const res = await stockOpnameApi.addItem('op-1', 'inv-fast', {
        gudangId: 'g-1',
        inventory: prefetchedInv,
      });

      expect(res.error).toBeNull();
      expect(res.alreadyExists).toBe(false);
      expect(queriedTables).toEqual(['inventory_stocks', 'stock_opname_items']);
      expect(insertItemMock).toHaveBeenCalledWith(
        expect.objectContaining({
          inventory_id: 'inv-fast',
          system_stock: 25,
          physical_stock: 25,
        }),
      );
    });
  });

  describe('bulkDeleteItems', () => {
    it('returns early with deleted_count 0 when itemIds is empty', async () => {
      const res = await stockOpnameApi.bulkDeleteItems('op-1', []);
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ deleted_count: 0 });
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('deletes selected items scoped by stock_opname_id and id list', async () => {
      const inMock = vi.fn().mockResolvedValue({ data: null, error: null });
      const eqMock = vi.fn().mockReturnValue({ in: inMock });
      const deleteMock = vi.fn().mockReturnValue({ eq: eqMock });

      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname_items') {
          return { delete: deleteMock };
        }
        return {};
      });

      const res = await stockOpnameApi.bulkDeleteItems('op-1', ['item-1', 'item-2']);
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ deleted_count: 2 });
      expect(fromMock).toHaveBeenCalledWith('stock_opname_items');
      expect(deleteMock).toHaveBeenCalledTimes(1);
      expect(eqMock).toHaveBeenCalledWith('stock_opname_id', 'op-1');
      expect(inMock).toHaveBeenCalledWith('id', ['item-1', 'item-2']);
    });
  });

  describe('uncounted audit & bulkAddItems & createFollowUpOpname', () => {
    it('calls get_uncounted_opname_items RPC with normalized parameters', async () => {
      const mockResponse = {
        summary: {
          total_eligible: 10,
          counted_count: 8,
          uncounted_count: 2,
          total_uncounted_qty: 15,
          total_estimated_value: 250000,
        },
        filtered_total: 2,
        items: [],
        limit: 50,
        offset: 0,
      };
      rpcMock.mockResolvedValue({ data: mockResponse, error: null });

      const res = await stockOpnameApi.getUncountedItems({
        gudangId: 'gdg-1',
        opnameId: 'op-1',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-14',
        excludeOtherSessions: true,
        includeNegative: true,
        includeDiscontinued: false,
        excludeCreatedAfterDateTo: true,
        search: '  kopi  ',
      });

      expect(res.error).toBeNull();
      expect(res.data).toEqual(mockResponse);
      expect(rpcMock).toHaveBeenCalledWith('get_uncounted_opname_items', {
        p_gudang_id: 'gdg-1',
        p_opname_id: 'op-1',
        p_date_from: '2026-12-01',
        p_date_to: '2026-12-14',
        p_exclude_other_sessions: true,
        p_include_negative: true,
        p_include_discontinued: false,
        p_exclude_created_after_date_to: true,
        p_kategori_id: undefined,
        p_search: 'kopi',
        p_limit: 50,
        p_offset: 0,
      });
    });

    it('calls bulk_add_opname_items RPC with mode, reason, and note', async () => {
      rpcMock.mockResolvedValue({
        data: { success: true, inserted_count: 2, skipped_count: 1 },
        error: null,
      });

      const res = await stockOpnameApi.bulkAddItems({
        opnameId: 'op-1',
        inventoryIds: ['inv-1', 'inv-2', 'inv-3'],
        mode: 'zero_physical',
        reason: 'hilang',
        note: 'Tidak ada di rak',
      });

      expect(res.error).toBeNull();
      expect(res.data).toEqual({ success: true, inserted_count: 2, skipped_count: 1 });
      expect(rpcMock).toHaveBeenCalledWith('bulk_add_opname_items', {
        p_opname_id: 'op-1',
        p_inventory_ids: ['inv-1', 'inv-2', 'inv-3'],
        p_mode: 'zero_physical',
        p_reason: 'hilang',
        p_note: 'Tidak ada di rak',
      });
    });

    it('creates follow-up draft opname and bulk-adds items in createFollowUpOpname()', async () => {
      const insertMock = vi.fn().mockReturnValue({
        select: () => ({
          single: vi.fn().mockResolvedValue({
            data: { id: 'op-followup', gudang_id: 'gdg-1', status: 'draft' },
            error: null,
          }),
        }),
      });
      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname') {
          return { insert: insertMock };
        }
        return {};
      });
      rpcMock.mockResolvedValue({
        data: { success: true, inserted_count: 3, skipped_count: 0 },
        error: null,
      });

      const res = await stockOpnameApi.createFollowUpOpname({
        gudangId: 'gdg-1',
        opnameDate: '2026-12-14',
        note: 'Audit susulan',
        inventoryIds: ['inv-1', 'inv-2', 'inv-3'],
        mode: 'zero_physical',
        reason: 'hilang',
      });

      expect(res.error).toBeNull();
      expect(res.data).toEqual({
        opname: { id: 'op-followup', gudang_id: 'gdg-1', status: 'draft' },
        inserted_count: 3,
        skipped_count: 0,
      });
      expect(rpcMock).toHaveBeenCalledWith('bulk_add_opname_items', {
        p_opname_id: 'op-followup',
        p_inventory_ids: ['inv-1', 'inv-2', 'inv-3'],
        p_mode: 'zero_physical',
        p_reason: 'hilang',
        p_note: undefined,
      });
    });

    it('propagates error when create() fails in createFollowUpOpname()', async () => {
      const insertMock = vi.fn().mockReturnValue({
        select: () => ({
          single: vi.fn().mockResolvedValue({
            data: null,
            error: new Error('Create failed'),
          }),
        }),
      });
      fromMock.mockImplementation((table: string) => {
        if (table === 'stock_opname') {
          return { insert: insertMock };
        }
        return {};
      });

      const res = await stockOpnameApi.createFollowUpOpname({
        gudangId: 'gdg-1',
        inventoryIds: ['inv-1'],
      });

      expect(res.data).toBeNull();
      expect(res.error?.message).toBe('Create failed');
      expect(rpcMock).not.toHaveBeenCalled();
    });
  });
});
