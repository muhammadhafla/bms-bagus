import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

const { verifyRolesMock, verifyAdminMock, createAdminClientMock } = vi.hoisted(() => ({
  verifyRolesMock: vi.fn(),
  verifyAdminMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyRoles: verifyRolesMock,
  verifyAdmin: verifyAdminMock,
  createAdminClient: createAdminClientMock,
}));

import { POST as createPrintJob } from '../_handlers/print/create';
import { GET as getPrintHistory } from '../_handlers/print/history';
import { GET as getPendingPrintJobs } from '../_handlers/print/jobs-pending';
import { PATCH as updatePrintJob } from '../_handlers/print/job-by-id';
import { GET as getTemplates, POST as createTemplate } from '../_handlers/templates/index';
import { PUT as updateTemplate, DELETE as deleteTemplate } from '../_handlers/templates/by-id';

const VALID_UUID = '123e4567-e89b-42d3-a456-426614174000';

describe('API /api/print & /api/templates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      profile: { id: 'admin-1', roles: ['admin'], default_gudang_id: null },
      error: null,
    });
    verifyRolesMock.mockResolvedValue({
      user: { id: 'kasir-1' },
      profile: { id: 'kasir-1', roles: ['kasir'], default_gudang_id: VALID_UUID },
      error: null,
    });
  });

  describe('POST /api/print', () => {
    it('rejects non-admin users who have no default_gudang_id with 403', async () => {
      verifyRolesMock.mockResolvedValue({
        user: { id: 'kasir-1' },
        profile: { id: 'kasir-1', roles: ['kasir'], default_gudang_id: null },
        error: null,
      });

      const res = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            payload_json: { barcode: '123' },
          }),
        }),
      );
      expect(res.status).toBe(403);
    });

    it('rejects non-UUID template_id with 400', async () => {
      const res = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: 'invalid-uuid',
            payload_json: { a: 1 },
          }),
        }),
      );
      expect(res.status).toBe(400);
    });

    it('rejects cross-branch gudang_id for non-admin with 403 and creates job on valid request', async () => {
      const otherBranch = '999e4567-e89b-42d3-a456-426614174999';
      const forbiddenRes = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            payload_json: { barcode: '123' },
            gudang_id: otherBranch,
          }),
        }),
      );
      expect(forbiddenRes.status).toBe(403);

      const insertMock = vi.fn().mockReturnValue({
        select: () => ({
          single: vi.fn().mockResolvedValue({
            data: { id: 'job-1', gudang_id: VALID_UUID, status: 'Pending' },
            error: null,
          }),
        }),
      });
      createAdminClientMock.mockReturnValue({
        from: () => ({ insert: insertMock }),
      });

      const okRes = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            payload_json: { barcode: '123' },
          }),
        }),
      );
      expect(okRes.status).toBe(200);
      expect(insertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          template_id: VALID_UUID,
          gudang_id: VALID_UUID,
          status: 'Pending',
        }),
      );
    });

    it('rejects requests that provide neither or both items and payload_json', async () => {
      const neitherRes = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({ template_id: VALID_UUID }),
        }),
      );
      expect(neitherRes.status).toBe(400);

      const bothRes = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            items: [{ inventory_id: VALID_UUID, qty: 1 }],
            payload_json: [{ name: 'A' }],
          }),
        }),
      );
      expect(bothRes.status).toBe(400);
    });

    it('resolves authoritative promo price on server when items array is provided', async () => {
      const itemPromoId = '11111111-1111-4111-8111-111111111111';
      const itemFallbackId = '22222222-2222-4222-8222-222222222222';
      const insertMock = vi.fn().mockReturnValue({
        select: () => ({
          single: vi.fn().mockResolvedValue({
            data: { id: 'job-promo', gudang_id: VALID_UUID, status: 'Pending' },
            error: null,
          }),
        }),
      });

      const promoBuilder = {
        select: () => promoBuilder,
        eq: () => promoBuilder,
        lte: () => promoBuilder,
        gte: () => promoBuilder,
        gt: () => promoBuilder,
        in: () =>
          Promise.resolve({
            data: [
              { inventory_id: itemPromoId, diskon_nominal: 20900 },
              { inventory_id: itemPromoId, diskon_nominal: 10000 },
              { inventory_id: itemFallbackId, diskon_nominal: 0 },
            ],
            error: null,
          }),
      };

      createAdminClientMock.mockReturnValue({
        from: (table: string) => {
          if (table === 'inventory') {
            return {
              select: () => ({
                in: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: itemPromoId,
                        nama_barang: 'Ando Almare 37/41',
                        kode_barcode: 'SE-RU5SJF5C',
                        harga_jual: 219900,
                        diskon: 0,
                        is_discontinued: false,
                      },
                      {
                        id: itemFallbackId,
                        nama_barang: 'Barang Diskon Bawaan',
                        kode_barcode: 'BRG-002',
                        harga_jual: 50000,
                        diskon: 5000,
                        is_discontinued: false,
                      },
                    ],
                    error: null,
                  }),
              }),
            };
          }
          if (table === 'promosi_items') {
            return promoBuilder;
          }
          return { insert: insertMock };
        },
      });

      const res = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            items: [
              { inventory_id: itemPromoId, qty: 2 },
              { inventory_id: itemFallbackId, qty: 1 },
            ],
          }),
        }),
      );

      expect(res.status).toBe(200);
      const inserted = insertMock.mock.calls[0][0] as {
        payload_json: Array<{ name: string; price: string; barcode: string }>;
      };
      expect(inserted.payload_json).toHaveLength(3);
      expect(inserted.payload_json[0].price.replace(/\u00a0/g, ' ')).toBe('Rp 199.000');
      expect(inserted.payload_json[1].price.replace(/\u00a0/g, ' ')).toBe('Rp 199.000');
      expect(inserted.payload_json[2].price.replace(/\u00a0/g, ' ')).toBe('Rp 45.000');
    });

    it('fails closed with 503 when promo query fails and never inserts print_jobs', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const insertMock = vi.fn();

      const promoBuilder = {
        select: () => promoBuilder,
        eq: () => promoBuilder,
        lte: () => promoBuilder,
        gte: () => promoBuilder,
        gt: () => promoBuilder,
        in: () => Promise.resolve({ data: null, error: new Error('db timeout') }),
      };

      createAdminClientMock.mockReturnValue({
        from: (table: string) => {
          if (table === 'inventory') {
            return {
              select: () => ({
                in: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: VALID_UUID,
                        nama_barang: 'Item A',
                        kode_barcode: 'A1',
                        harga_jual: 10000,
                        diskon: 0,
                        is_discontinued: false,
                      },
                    ],
                    error: null,
                  }),
              }),
            };
          }
          if (table === 'promosi_items') {
            return promoBuilder;
          }
          return { insert: insertMock };
        },
      });

      const res = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            items: [{ inventory_id: VALID_UUID, qty: 1 }],
          }),
        }),
      );

      expect(res.status).toBe(503);
      expect(insertMock).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('rejects discontinued items (400), missing items (404), and excessive total qty (400)', async () => {
      const promoBuilder = {
        select: () => promoBuilder,
        eq: () => promoBuilder,
        lte: () => promoBuilder,
        gte: () => promoBuilder,
        gt: () => promoBuilder,
        in: () => Promise.resolve({ data: [], error: null }),
      };

      createAdminClientMock.mockReturnValue({
        from: (table: string) => {
          if (table === 'inventory') {
            return {
              select: () => ({
                in: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: VALID_UUID,
                        nama_barang: 'Barang Lama',
                        kode_barcode: 'OLD-1',
                        harga_jual: 10000,
                        diskon: 0,
                        is_discontinued: true,
                      },
                    ],
                    error: null,
                  }),
              }),
            };
          }
          if (table === 'promosi_items') return promoBuilder;
          return { insert: vi.fn() };
        },
      });

      const discRes = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            items: [{ inventory_id: VALID_UUID, qty: 1 }],
          }),
        }),
      );
      expect(discRes.status).toBe(400);

      const missingRes = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            items: [{ inventory_id: '33333333-3333-4333-8333-333333333333', qty: 1 }],
          }),
        }),
      );
      expect(missingRes.status).toBe(404);

      const overLimitRes = await createPrintJob(
        new Request('http://localhost/api/print', {
          method: 'POST',
          body: JSON.stringify({
            template_id: VALID_UUID,
            items: Array.from({ length: 6 }, () => ({ inventory_id: VALID_UUID, qty: 1000 })),
          }),
        }),
      );
      expect(overLimitRes.status).toBe(400);
    });
  });

  describe('PATCH /api/print/jobs/[id]', () => {
    it('returns 400 for non-UUID job id or invalid status', async () => {
      const badIdRes = await updatePrintJob(
        new Request('http://localhost/api/print/jobs/not-uuid', {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Done' }),
        }),
        { params: Promise.resolve({ id: 'not-uuid' }) },
      );
      expect(badIdRes.status).toBe(400);

      const badBodyRes = await updatePrintJob(
        new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'UnknownStatus' }),
        }),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(badBodyRes.status).toBe(400);
    });

    it('returns 404 when print job does not exist and 403 on cross-branch update', async () => {
      const maybeSingleMock = vi.fn().mockResolvedValue({ data: null, error: null });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: maybeSingleMock,
            }),
          }),
        }),
      });

      const notFoundRes = await updatePrintJob(
        new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Done' }),
        }),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(notFoundRes.status).toBe(404);

      maybeSingleMock.mockResolvedValue({
        data: { id: VALID_UUID, gudang_id: '999e4567-e89b-42d3-a456-426614174999', status: 'Pending' },
        error: null,
      });
      const forbiddenRes = await updatePrintJob(
        new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Done' }),
        }),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(forbiddenRes.status).toBe(403);
    });

    it('updates job to Done with printed_at and resets fields when reverted to Pending', async () => {
      const updateMock = vi.fn().mockReturnValue({
        eq: () => ({
          select: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: VALID_UUID, status: 'Done' },
              error: null,
            }),
          }),
        }),
      });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: VALID_UUID, gudang_id: VALID_UUID, status: 'Printing' },
                error: null,
              }),
            }),
          }),
          update: updateMock,
        }),
      });

      const doneRes = await updatePrintJob(
        new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Done', device_name: 'Thermal-1' }),
        }),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(doneRes.status).toBe(200);
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'Done',
          device_name: 'Thermal-1',
          printed_at: expect.any(String),
        }),
      );

      updateMock.mockClear();
      const pendingRes = await updatePrintJob(
        new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Pending' }),
        }),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(pendingRes.status).toBe(200);
      expect(updateMock).toHaveBeenCalledWith({
        status: 'Pending',
        device_name: null,
        error_message: null,
        printed_at: null,
      });
    });

    it('cancels Pending or Printing jobs atomically with default error_message and claimed_at null', async () => {
      for (const initialStatus of ['Pending', 'Printing'] as const) {
        const maybeSingleUpdateMock = vi.fn().mockResolvedValue({
          data: { id: VALID_UUID, status: 'Cancelled', error_message: 'Dibatalkan oleh pengguna' },
          error: null,
        });
        const selectUpdateMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleUpdateMock });
        const inMock = vi.fn().mockReturnValue({ select: selectUpdateMock });
        const updateMock = vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ in: inMock }),
        });

        createAdminClientMock.mockReturnValue({
          from: () => ({
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: VALID_UUID, gudang_id: VALID_UUID, status: initialStatus },
                  error: null,
                }),
              }),
            }),
            update: updateMock,
          }),
        });

        const res = await updatePrintJob(
          new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'Cancelled' }),
          }),
          { params: Promise.resolve({ id: VALID_UUID }) },
        );

        expect(res.status).toBe(200);
        expect(updateMock).toHaveBeenCalledWith({
          status: 'Cancelled',
          claimed_at: null,
          error_message: 'Dibatalkan oleh pengguna',
        });
        expect(inMock).toHaveBeenCalledWith('status', ['Pending', 'Printing']);
      }
    });

    it('returns 409 when cancelling non-cancellable status or on concurrent race', async () => {
      for (const nonCancellable of ['Done', 'Failed', 'Cancelled'] as const) {
        createAdminClientMock.mockReturnValue({
          from: () => ({
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: VALID_UUID, gudang_id: VALID_UUID, status: nonCancellable },
                  error: null,
                }),
              }),
            }),
          }),
        });

        const res = await updatePrintJob(
          new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'Cancelled' }),
          }),
          { params: Promise.resolve({ id: VALID_UUID }) },
        );
        expect(res.status).toBe(409);
      }

      // Concurrent race: existing job was Pending/Printing on SELECT, but changed before UPDATE
      const inMock = vi.fn().mockReturnValue({
        select: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: VALID_UUID, gudang_id: VALID_UUID, status: 'Printing' },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: () => ({ in: inMock }),
          }),
        }),
      });

      const raceRes = await updatePrintJob(
        new Request(`http://localhost/api/print/jobs/${VALID_UUID}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Cancelled' }),
        }),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(raceRes.status).toBe(409);
      const raceJson = await raceRes.json();
      expect(raceJson.error).toMatch(/tidak dapat dibatalkan/);
    });
  });

  describe('GET /api/print/history & /api/print/jobs/pending', () => {
    it('validates history filters, isolates non-admin branch, and returns paginated history', async () => {
      const badDate = await getPrintHistory(
        new Request('http://localhost/api/print/history?startDate=01-01-2026'),
      );
      expect(badDate.status).toBe(400);

      const crossBranch = await getPrintHistory(
        new Request(
          'http://localhost/api/print/history?gudang_id=999e4567-e89b-42d3-a456-426614174999',
        ),
      );
      expect(crossBranch.status).toBe(403);

      const rangeMock = vi.fn().mockResolvedValue({
        data: [{ id: 'job-1', status: 'Done' }],
        error: null,
        count: 1,
      });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              order: () => ({ range: rangeMock }),
            }),
          }),
        }),
      });

      const okRes = await getPrintHistory(new Request('http://localhost/api/print/history'));
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toMatchObject({
        history: [{ id: 'job-1', status: 'Done' }],
        pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
      });

      const cancelledRangeMock = vi.fn().mockResolvedValue({
        data: [{ id: 'job-2', status: 'Cancelled' }],
        error: null,
        count: 1,
      });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({ range: cancelledRangeMock }),
              }),
            }),
          }),
        }),
      });

      const cancelledRes = await getPrintHistory(
        new Request('http://localhost/api/print/history?status=Cancelled'),
      );
      expect(cancelledRes.status).toBe(200);
      expect(await cancelledRes.json()).toMatchObject({
        history: [{ id: 'job-2', status: 'Cancelled' }],
      });
    });

    it('rejects invalid gudang_id and returns pending jobs for authorized branch', async () => {
      const badRes = await getPendingPrintJobs(
        new Request('http://localhost/api/print/jobs/pending?gudang_id=bad'),
      );
      expect(badRes.status).toBe(400);

      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: vi.fn().mockResolvedValue({
                  data: [{ id: 'job-pending', status: 'Pending' }],
                  error: null,
                }),
              }),
            }),
          }),
        }),
      });

      const okRes = await getPendingPrintJobs(new Request('http://localhost/api/print/jobs/pending'));
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toEqual({ jobs: [{ id: 'job-pending', status: 'Pending' }] });
    });
  });

  describe('/api/templates & /api/templates/[id]', () => {
    it('returns templates for authorized roles and rejects non-admin POST', async () => {
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            order: vi.fn().mockResolvedValue({ data: [{ id: VALID_UUID, name: 'Label 1' }], error: null }),
          }),
        }),
      });

      const getRes = await getTemplates(new Request('http://localhost/api/templates'));
      expect(getRes.status).toBe(200);

      verifyAdminMock.mockResolvedValue({
        user: null,
        profile: null,
        error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
      });
      const postRes = await createTemplate(
        new Request('http://localhost/api/templates', {
          method: 'POST',
          body: JSON.stringify({ name: 'T', language: 'TSPL', content_json: '{}' }),
        }),
      );
      expect(postRes.status).toBe(403);

      verifyAdminMock.mockResolvedValue({
        user: { id: 'admin-1' },
        profile: { id: 'admin-1', roles: ['admin'], default_gudang_id: null },
        error: null,
      });
      const badBodyRes = await createTemplate(
        new Request('http://localhost/api/templates', {
          method: 'POST',
          body: JSON.stringify({ name: '' }),
        }),
      );
      expect(badBodyRes.status).toBe(400);

      const badLegacyRes = await createTemplate(
        new Request('http://localhost/api/templates', {
          method: 'POST',
          body: JSON.stringify({
            name: 'Legacy Invalid',
            language: 'TSPL',
            content_json: { width: 40 },
          }),
        }),
      );
      expect(badLegacyRes.status).toBe(400);

      createAdminClientMock.mockReturnValue({
        from: () => ({
          insert: () => ({
            select: () => ({
              single: vi.fn().mockResolvedValue({
                data: { id: VALID_UUID, name: 'Label Harga', language: 'TSPL' },
                error: null,
              }),
            }),
          }),
        }),
      });
      const okPostRes = await createTemplate(
        new Request('http://localhost/api/templates', {
          method: 'POST',
          body: JSON.stringify({
            name: 'Label Harga',
            language: 'TSPL',
            content_json: {
              width_mm: 33.7,
              height_mm: 15,
              gap_mm: 2,
              columns: 3,
              items: [
                {
                  type: 'text',
                  field: 'nama_barang',
                  x: 16.85,
                  y: 0.75,
                  align: 'center',
                  fontSize: 8,
                  maxLength: 21,
                  maxWidth: 32,
                },
                {
                  type: 'qrcode',
                  field: 'kode_barcode',
                  x: 23,
                  y: 4.5,
                  size: 3,
                  ecc: 'M',
                },
              ],
            },
          }),
        }),
      );
      expect(okPostRes.status).toBe(200);
      expect(await okPostRes.json()).toEqual({
        template: { id: VALID_UUID, name: 'Label Harga', language: 'TSPL' },
      });
    });

    it('rejects DELETE when template is referenced by print jobs and deletes when unused', async () => {
      const eqCountMock = vi.fn().mockResolvedValue({ count: 3, error: null });
      const eqDeleteMock = vi.fn().mockResolvedValue({ error: null });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({ eq: eqCountMock }),
          delete: () => ({ eq: eqDeleteMock }),
        }),
      });

      const res = await deleteTemplate(new Request(`http://localhost/api/templates/${VALID_UUID}`), {
        params: Promise.resolve({ id: VALID_UUID }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toMatch(/used by existing print jobs/);

      eqCountMock.mockResolvedValueOnce({ count: 0, error: null });
      const okRes = await deleteTemplate(
        new Request(`http://localhost/api/templates/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(okRes.status).toBe(200);
      expect(eqDeleteMock).toHaveBeenCalledWith('id', VALID_UUID);
    });

    it('rejects PUT with invalid UUID or malformed body', async () => {
      const badId = await updateTemplate(
        new Request('http://localhost/api/templates/not-uuid', {
          method: 'PUT',
          body: JSON.stringify({ name: 'T', language: 'TSPL', content_json: '{}' }),
        }),
        { params: Promise.resolve({ id: 'not-uuid' }) },
      );
      expect(badId.status).toBe(400);

      const badBody = await updateTemplate(
        new Request(`http://localhost/api/templates/${VALID_UUID}`, {
          method: 'PUT',
          body: JSON.stringify({ name: '', language: 'TSPL' }),
        }),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(badBody.status).toBe(400);
    });
  });
});
