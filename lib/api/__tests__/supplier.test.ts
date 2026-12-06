import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fromMock, rpcMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
}));

vi.mock('../client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

import { supplierApi } from '../supplier';

describe('supplierApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getAll orders by is_active desc then nama asc and filters activeOnly when requested', async () => {
    const eqMock = vi.fn().mockResolvedValue({
      data: [{ id: 's-1', nama: 'PT Aktif', is_active: true, created_at: null }],
      error: null,
    });
    const orderNamaMock = vi.fn().mockReturnValue({ eq: eqMock });
    const orderActiveMock = vi.fn().mockReturnValue({ order: orderNamaMock });
    fromMock.mockReturnValue({
      select: () => ({ order: orderActiveMock }),
    });

    const res = await supplierApi.getAll({ activeOnly: true });
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(1);
    expect(orderActiveMock).toHaveBeenCalledWith('is_active', { ascending: false });
    expect(orderNamaMock).toHaveBeenCalledWith('nama');
    expect(eqMock).toHaveBeenCalledWith('is_active', true);
  });

  it('create validates input, defaults is_active to true, and inserts trimmed values', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: 's-new',
        nama: 'PT Sumber Jaya',
        kontak: null,
        alamat: null,
        is_active: true,
        created_at: '2026-12-06T00:00:00',
      },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    fromMock.mockReturnValue({ insert: insertMock });

    const res = await supplierApi.create({
      nama: '  PT Sumber Jaya  ',
      kontak: null,
      alamat: null,
    });

    expect(res.error).toBeNull();
    expect(insertMock).toHaveBeenCalledWith({
      nama: 'PT Sumber Jaya',
      kontak: null,
      alamat: null,
      is_active: true,
    });
  });

  it('update allows clearing kontak and alamat with null', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: 's-1',
        nama: 'PT Sumber Jaya',
        kontak: null,
        alamat: null,
        is_active: true,
        created_at: '2026-12-06T00:00:00',
      },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const eqMock = vi.fn().mockReturnValue({ select: selectMock });
    const updateMock = vi.fn().mockReturnValue({ eq: eqMock });
    fromMock.mockReturnValue({ update: updateMock });

    const res = await supplierApi.update('s-1', {
      nama: 'PT Sumber Jaya',
      kontak: null,
      alamat: null,
      is_active: true,
    });

    expect(res.error).toBeNull();
    expect(updateMock).toHaveBeenCalledWith({
      nama: 'PT Sumber Jaya',
      kontak: null,
      alamat: null,
      is_active: true,
    });
  });

  it('setActive updates only is_active column', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: { id: 's-1', nama: 'PT A', is_active: false, created_at: null },
      error: null,
    });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const eqMock = vi.fn().mockReturnValue({ select: selectMock });
    const updateMock = vi.fn().mockReturnValue({ eq: eqMock });
    fromMock.mockReturnValue({ update: updateMock });

    const res = await supplierApi.setActive('s-1', false);
    expect(res.error).toBeNull();
    expect(res.data?.is_active).toBe(false);
    expect(updateMock).toHaveBeenCalledWith({ is_active: false });
    expect(eqMock).toHaveBeenCalledWith('id', 's-1');
  });

  it('checkCanDelete invokes check_supplier_can_delete RPC', async () => {
    rpcMock.mockResolvedValue({
      data: { can_delete: false, pembelian_count: 3, return_count: 1 },
      error: null,
    });

    const res = await supplierApi.checkCanDelete('s-1');
    expect(res.error).toBeNull();
    expect(rpcMock).toHaveBeenCalledWith('check_supplier_can_delete', { p_id: 's-1' });
    expect(res.data).toEqual({ can_delete: false, pembelian_count: 3, return_count: 1 });
  });

  it('delete returns { deleted: false, reason: "foreign_key" } on Postgres 23503 error', async () => {
    const eqMock = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: '23503',
        message: 'update or delete on table "supplier" violates foreign key constraint',
      },
    });
    fromMock.mockReturnValue({ delete: () => ({ eq: eqMock }) });

    const res = await supplierApi.delete('s-1');
    expect(res.error).toBeNull();
    expect(res.data).toEqual({ deleted: false, reason: 'foreign_key' });
  });

  it('delete returns { deleted: true } when deletion succeeds', async () => {
    const eqMock = vi.fn().mockResolvedValue({ data: null, error: null });
    fromMock.mockReturnValue({ delete: () => ({ eq: eqMock }) });

    const res = await supplierApi.delete('s-1');
    expect(res.error).toBeNull();
    expect(res.data).toEqual({ deleted: true });
  });
});
