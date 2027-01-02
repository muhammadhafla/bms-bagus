import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';
import { createStarterTemplate } from '@/lib/receipt-template/schema';

const { verifyAdminMock, createAdminClientMock } = vi.hoisted(() => ({
  verifyAdminMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyAdmin: verifyAdminMock,
  createAdminClient: createAdminClientMock,
}));

import { GET as getReceiptTemplates, POST as createReceiptTemplate } from '../_handlers/receipt-templates/index';
import { PUT as updateReceiptTemplate, DELETE as deleteReceiptTemplate } from '../_handlers/receipt-templates/by-id';
import { POST as activateReceiptTemplate } from '../_handlers/receipt-templates/activate';

const VALID_UUID = '00000000-0000-4000-8000-000000000101';

describe('API /api/receipt-templates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      profile: { id: 'admin-1', roles: ['admin'], default_gudang_id: null },
      error: null,
    });
  });

  it('rejects non-admin callers with 403', async () => {
    verifyAdminMock.mockResolvedValue({
      user: null,
      profile: null,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });

    const res = await getReceiptTemplates(new Request('http://localhost/api/receipt-templates'));
    expect(res.status).toBe(403);
  });

  it('returns templates, gudangList, and allLogoReferences across active and inactive rows', async () => {
    const saleWithLogo = createStarterTemplate('SALE');
    saleWithLogo.bands[0].elements[0] = {
      type: 'image',
      logo_name: 'toko_cabang.png',
      align: 'center',
      max_width_px: 90,
      threshold: 128,
      fallback: 'store_logo',
    };

    const rows = [
      {
        id: VALID_UUID,
        name: 'Global SALE',
        type: 'SALE',
        gudang_id: null,
        schema_version: 2,
        is_active: true,
        template: createStarterTemplate('SALE'),
      },
      {
        id: '00000000-0000-4000-8000-000000000999',
        name: 'Draft Branch Logo',
        type: 'SALE',
        gudang_id: '11111111-1111-4111-8111-111111111111',
        schema_version: 2,
        is_active: false,
        template: saleWithLogo,
      },
      {
        id: '2934f8d6-d80f-453d-8d83-c486e5cf97cb',
        name: 'Legacy v1',
        type: 'SALE',
        gudang_id: null,
        schema_version: 1,
        is_active: false,
        template: '{}',
      },
    ];

    const gudangs = [{ id: '11111111-1111-4111-8111-111111111111', nama: 'Cabang A', kode_gudang: 'CB-A', is_active: true }];

    createAdminClientMock.mockReturnValue({
      from: (table: string) => {
        if (table === 'receipt_templates') {
          return {
            select: () => ({
              order: () => ({
                order: () => ({
                  order: async () => ({ data: rows, error: null }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            order: async () => ({ data: gudangs, error: null }),
          }),
        };
      },
    });

    const res = await getReceiptTemplates(
      new Request('http://localhost/api/receipt-templates?type=SALE'),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      templates: typeof rows;
      allLogoReferences: string[];
    };
    // Legacy v1 excluded by default
    expect(json.templates).toHaveLength(2);
    // Logo reference from inactive branch draft is STILL included
    expect(json.allLogoReferences).toEqual(['toko_cabang.png']);
  });

  it('inserts inactive then activates atomically via RPC on POST with is_active=true', async () => {
    const insertMock = vi.fn().mockReturnValue({
      select: () => ({
        single: async () => ({
          data: { id: VALID_UUID, is_active: false },
          error: null,
        }),
      }),
    });
    const rpcMock = vi.fn().mockResolvedValue({
      data: { id: VALID_UUID, is_active: true },
      error: null,
    });

    createAdminClientMock.mockReturnValue({
      from: () => ({ insert: insertMock }),
      rpc: rpcMock,
    });

    const res = await createReceiptTemplate(
      new Request('http://localhost/api/receipt-templates', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Struk Baru',
          type: 'SALE',
          gudang_id: null,
          is_active: true,
          template: createStarterTemplate('SALE'),
        }),
      }),
    );

    expect(res.status).toBe(201);
    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ is_active: false }));
    expect(rpcMock).toHaveBeenCalledWith('set_active_receipt_template', {
      p_template_id: VALID_UUID,
    });
  });

  it('blocks editing legacy v1 rows on PUT and deleting active rows on DELETE', async () => {
    createAdminClientMock.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: { id: VALID_UUID, type: 'SALE', gudang_id: null, schema_version: 1, is_active: false },
              error: null,
            }),
          }),
        }),
      }),
    });

    const putRes = await updateReceiptTemplate(
      new Request(`http://localhost/api/receipt-templates/${VALID_UUID}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: 'Edit Legacy',
          type: 'SALE',
          gudang_id: null,
          is_active: false,
          template: createStarterTemplate('SALE'),
        }),
      }),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(putRes.status).toBe(400);

    createAdminClientMock.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({
              data: { id: VALID_UUID, is_active: true, schema_version: 2 },
              error: null,
            }),
          }),
        }),
      }),
    });

    const delRes = await deleteReceiptTemplate(
      new Request(`http://localhost/api/receipt-templates/${VALID_UUID}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(delRes.status).toBe(400);
  });

  it('calls set_active_receipt_template RPC on POST /activate', async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: { id: VALID_UUID, is_active: true },
      error: null,
    });
    createAdminClientMock.mockReturnValue({ rpc: rpcMock });

    const res = await activateReceiptTemplate(
      new Request(`http://localhost/api/receipt-templates/${VALID_UUID}/activate`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(res.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith('set_active_receipt_template', {
      p_template_id: VALID_UUID,
    });
  });
});
