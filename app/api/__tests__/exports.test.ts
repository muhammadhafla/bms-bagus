import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  createServerSupabaseClientMock,
  createAdminClientMock,
  getUserMock,
  profileMaybeSingleMock,
  renderToStreamMock,
} = vi.hoisted(() => ({
  createServerSupabaseClientMock: vi.fn(),
  createAdminClientMock: vi.fn(),
  getUserMock: vi.fn(),
  profileMaybeSingleMock: vi.fn(),
  renderToStreamMock: vi.fn(),
}));

vi.mock('@/lib/supabase-server', () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

vi.mock('@/lib/api/auth-guard', () => ({
  createAdminClient: createAdminClientMock,
}));

vi.mock('@/lib/utils/barcode-generator', () => ({
  generateCode128DataUrl: vi.fn().mockResolvedValue('data:image/png;base64,CODE128'),
  generateQrCodeDataUrl: vi.fn().mockResolvedValue('data:image/png;base64,QR'),
}));

vi.mock('@react-pdf/renderer', () => ({
  renderToStream: renderToStreamMock,
  Document: () => null,
  Page: () => null,
  Text: () => null,
  View: () => null,
  Image: () => null,
  StyleSheet: { create: <T,>(styles: T): T => styles },
}));

import { GET as exportKehadiranCsv } from '../_handlers/export/kehadiran-csv';
import { GET as exportMutasiPdf } from '../_handlers/export/payroll-mutasi-pdf';
import { GET as exportSlipGajiPdf } from '../_handlers/export/payroll-slip-gaji-pdf';
import { GET as exportReturnPdf } from '../_handlers/export/inventory-return-pdf';
import { GET as exportSuratJalanPdf } from '../_handlers/export/warehouse-surat-jalan-pdf';

const VALID_UUID = '123e4567-e89b-42d3-a456-426614174000';

function mockExportClients(fromImpl: (table: string) => unknown) {
  const client = {
    auth: { getUser: getUserMock },
    from: fromImpl,
  };
  createServerSupabaseClientMock.mockResolvedValue(client);
  createAdminClientMock.mockReturnValue(client);
}

describe('API /api/export/* validation & auth guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: VALID_UUID } } });
    profileMaybeSingleMock.mockResolvedValue({
      data: { roles: ['kasir'], default_gudang_id: null },
    });
    renderToStreamMock.mockImplementation(
      async () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('%PDF-1.4'));
            controller.close();
          },
        }),
    );

    mockExportClients(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: profileMaybeSingleMock,
        }),
      }),
    }));
  });

  describe('GET /api/export/kehadiran/csv', () => {
    it('rejects malformed startDate query param with 400 and unauthenticated users with 401', async () => {
      const badDateRes = await exportKehadiranCsv(
        new Request('http://localhost/api/export/kehadiran/csv?startDate=01-01-2026'),
      );
      expect(badDateRes.status).toBe(400);

      getUserMock.mockResolvedValue({ data: { user: null } });
      const unauthRes = await exportKehadiranCsv(
        new Request('http://localhost/api/export/kehadiran/csv?startDate=2026-01-01'),
      );
      expect(unauthRes.status).toBe(401);
    });

    it('rejects non-admin/finance with 403 and streams sanitized UTF-8 BOM CSV for finance', async () => {
      const forbiddenRes = await exportKehadiranCsv(
        new Request('http://localhost/api/export/kehadiran/csv'),
      );
      expect(forbiddenRes.status).toBe(403);

      profileMaybeSingleMock.mockResolvedValue({ data: { roles: ['finance'] } });
      const orderMock = vi.fn().mockResolvedValue({
        data: [
          {
            tanggal: '2026-11-30',
            profiles: { nama: '=SUM(A1)' },
            status_hadir: 'hadir',
            lokasi_masuk: { nama: 'Toko Pusat' },
            lokasi_pulang: { nama: 'Toko Pusat' },
            jam_masuk: '2026-11-30T01:00:00Z',
            jam_pulang_tercatat: '2026-11-30T10:00:00Z',
            jam_pulang_aktual: '2026-11-30T10:00:00Z',
            menit_kerja: 480,
            menit_telat: 0,
            status_pulang_awal: null,
            menit_pulang_awal: 0,
            alasan_pulang_awal: null,
            lembur_aktual_menit: 0,
            lembur_disetujui_menit: 0,
            status_lembur: 'none',
          },
        ],
        error: null,
      });

      mockExportClients((table: string) => {
        if (table === 'profiles') {
          return { select: () => ({ eq: () => ({ maybeSingle: profileMaybeSingleMock }) }) };
        }
        return { select: () => ({ order: orderMock }) };
      });

      const okRes = await exportKehadiranCsv(
        new Request('http://localhost/api/export/kehadiran/csv'),
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Content-Type')).toContain('text/csv');
      const csvText = await okRes.text();
      expect(csvText).toContain("'=SUM(A1)");
    });
  });

  describe('GET /api/export/payroll/mutasi/[id]', () => {
    it('rejects non-UUID user id with 400 and unauthenticated users with 401', async () => {
      const badIdRes = await exportMutasiPdf(
        new Request('http://localhost/api/export/payroll/mutasi/not-uuid'),
        { params: Promise.resolve({ id: 'not-uuid' }) },
      );
      expect(badIdRes.status).toBe(400);

      getUserMock.mockResolvedValue({ data: { user: null } });
      const unauthRes = await exportMutasiPdf(
        new Request(`http://localhost/api/export/payroll/mutasi/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(unauthRes.status).toBe(401);
    });

    it('enforces anti-IDOR 403 for other users and streams PDF 200 for self', async () => {
      const otherUserId = '999e4567-e89b-42d3-a456-426614174999';
      const forbiddenRes = await exportMutasiPdf(
        new Request(`http://localhost/api/export/payroll/mutasi/${otherUserId}`),
        { params: Promise.resolve({ id: otherUserId }) },
      );
      expect(forbiddenRes.status).toBe(403);

      createServerSupabaseClientMock.mockResolvedValue({
        auth: { getUser: getUserMock },
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { roles: ['kasir'], nama: 'Budi' },
                  }),
                }),
              }),
            };
          }
          if (table === 'vw_payroll_saldo') {
            return {
              select: () => ({
                eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { total_saldo: 50000 } }) }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  order: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          };
        },
      });

      const okRes = await exportMutasiPdf(
        new Request(`http://localhost/api/export/payroll/mutasi/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Content-Type')).toBe('application/pdf');
      expect(renderToStreamMock).toHaveBeenCalledTimes(1);
    });

    it('applies explicit WIB (+07:00) boundaries when startDate and endDate are provided', async () => {
      const lteMock = vi.fn().mockResolvedValue({ data: [], error: null });
      const gteMock = vi.fn().mockReturnValue({ lte: lteMock });
      const orderSecondMock = vi.fn().mockReturnValue({ gte: gteMock });

      createServerSupabaseClientMock.mockResolvedValue({
        auth: { getUser: getUserMock },
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { roles: ['admin'], nama: 'Admin' },
                  }),
                }),
              }),
            };
          }
          if (table === 'vw_payroll_saldo') {
            return {
              select: () => ({
                eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { total_saldo: 0 } }) }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  order: orderSecondMock,
                }),
              }),
            }),
          };
        },
      });

      const res = await exportMutasiPdf(
        new Request(
          `http://localhost/api/export/payroll/mutasi/${VALID_UUID}?startDate=2026-12-01&endDate=2026-12-31`,
        ),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(res.status).toBe(200);
      expect(gteMock).toHaveBeenCalledWith('tanggal', '2026-12-01T00:00:00+07:00');
      expect(lteMock).toHaveBeenCalledWith('tanggal', '2026-12-31T23:59:59.999+07:00');
    });
  });

  describe('GET /api/export/payroll/slip-gaji/[id]', () => {
    it('rejects invalid periode format or non-UUID id with 400', async () => {
      const badIdRes = await exportSlipGajiPdf(
        new Request('http://localhost/api/export/payroll/slip-gaji/bad'),
        { params: Promise.resolve({ id: 'bad' }) },
      );
      expect(badIdRes.status).toBe(400);

      const badPeriodeRes = await exportSlipGajiPdf(
        new Request(`http://localhost/api/export/payroll/slip-gaji/${VALID_UUID}?periode=2026-13`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(badPeriodeRes.status).toBe(400);
    });

    it('enforces anti-IDOR 403 when slip belongs to another user and streams PDF 200 for owner', async () => {
      const slipMock = vi.fn().mockResolvedValue({
        data: {
          id: VALID_UUID,
          user_id: '999e4567-e89b-42d3-a456-426614174999',
          periode_bulan: '2026-11',
          profiles: { nama: 'Ani' },
        },
        error: null,
      });
      mockExportClients((table: string) => {
        if (table === 'profiles') {
          return { select: () => ({ eq: () => ({ maybeSingle: profileMaybeSingleMock }) }) };
        }
        return { select: () => ({ eq: () => ({ maybeSingle: slipMock }) }) };
      });

      const forbiddenRes = await exportSlipGajiPdf(
        new Request(`http://localhost/api/export/payroll/slip-gaji/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(forbiddenRes.status).toBe(403);

      slipMock.mockResolvedValueOnce({
        data: {
          id: VALID_UUID,
          user_id: VALID_UUID,
          periode_bulan: '2026-11',
          profiles: { nama: 'Budi' },
        },
        error: null,
      });
      const okRes = await exportSlipGajiPdf(
        new Request(`http://localhost/api/export/payroll/slip-gaji/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Content-Type')).toBe('application/pdf');

      // Fallback lookup by user_id + periode and 404 when not found
      const limitMaybeSingleMock = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({
          data: {
            id: 'slip-fb',
            user_id: VALID_UUID,
            periode_bulan: '2026-10',
            profiles: { nama: 'Budi' },
          },
          error: null,
        });
      mockExportClients((table: string) => {
        if (table === 'profiles') {
          return { select: () => ({ eq: () => ({ maybeSingle: profileMaybeSingleMock }) }) };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              eq: () => ({ limit: () => ({ maybeSingle: limitMaybeSingleMock }) }),
            }),
          }),
        };
      });

      const notFoundRes = await exportSlipGajiPdf(
        new Request(`http://localhost/api/export/payroll/slip-gaji/${VALID_UUID}?periode=2026-10`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(notFoundRes.status).toBe(404);

      const fallbackRes = await exportSlipGajiPdf(
        new Request(`http://localhost/api/export/payroll/slip-gaji/${VALID_UUID}?periode=2026-10`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(fallbackRes.status).toBe(200);
    });
  });

  describe('GET /api/export/inventory/return/[id]', () => {
    it('rejects non-UUID id with 400 and unauthorized roles with 403', async () => {
      const badIdRes = await exportReturnPdf(
        new Request('http://localhost/api/export/inventory/return/not-uuid'),
        { params: Promise.resolve({ id: 'not-uuid' }) },
      );
      expect(badIdRes.status).toBe(400);

      profileMaybeSingleMock.mockResolvedValue({
        data: { roles: ['member'], default_gudang_id: null },
      });
      const forbiddenRes = await exportReturnPdf(
        new Request(`http://localhost/api/export/inventory/return/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(forbiddenRes.status).toBe(403);
    });

    it('enforces cross-branch 403 and streams PDF 200 for matching branch', async () => {
      const branchA = '111e4567-e89b-42d3-a456-426614174000';
      const branchB = '222e4567-e89b-42d3-a456-426614174000';
      profileMaybeSingleMock.mockResolvedValue({
        data: { roles: ['staff_gudang'], default_gudang_id: branchA },
      });

      const returnSingleMock = vi.fn().mockResolvedValue({
        data: { id: VALID_UUID, gudang_id: branchB, tanggal: '2026-11-30', items: [] },
        error: null,
      });
      mockExportClients((table: string) => {
        if (table === 'profiles') {
          return { select: () => ({ eq: () => ({ maybeSingle: profileMaybeSingleMock }) }) };
        }
        if (table === 'pembelian_return') {
          return { select: () => ({ eq: () => ({ single: returnSingleMock }) }) };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { id: branchA, nama: 'Gudang A' } }),
            }),
          }),
        };
      });

      const crossBranchRes = await exportReturnPdf(
        new Request(`http://localhost/api/export/inventory/return/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(crossBranchRes.status).toBe(403);

      returnSingleMock.mockResolvedValueOnce({
        data: { id: VALID_UUID, gudang_id: branchA, tanggal: '2026-11-30', items: [] },
        error: null,
      });
      const okRes = await exportReturnPdf(
        new Request(`http://localhost/api/export/inventory/return/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Content-Type')).toBe('application/pdf');

      // Admin with full HPP + supplier + inventory + pembelian_items enrichment
      profileMaybeSingleMock.mockResolvedValue({
        data: { roles: ['admin'], default_gudang_id: null },
      });
      mockExportClients((table: string) => {
        if (table === 'profiles') {
          return { select: () => ({ eq: () => ({ maybeSingle: profileMaybeSingleMock }) }) };
        }
        if (table === 'pembelian_return') {
          return {
            select: () => ({
              eq: () => ({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: VALID_UUID,
                    gudang_id: branchA,
                    supplier_id: 'sup-1',
                    created_by: 'u-creator',
                    tanggal: '2026-11-30',
                    supplier_nama: 'PT Sumber',
                    note: '[Kompensasi: Potong Hutang]\nAlasan per item:\n- Kertas: rusak\nCatatan tambahan',
                    items: [
                      {
                        inventory_id: 'inv-1',
                        pembelian_item_id: 'pi-1',
                        nama_barang: 'Kertas',
                        qty: 2,
                        harga_beli: 10000,
                        diskon: 500,
                        harga_final: 19000,
                      },
                    ],
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'inventory') {
          return {
            select: () => ({
              in: vi.fn().mockResolvedValue({
                data: [{ id: 'inv-1', kode_barcode: 'BRG-1', unit: 'rim' }],
              }),
            }),
          };
        }
        if (table === 'pembelian_items') {
          return {
            select: () => ({
              in: vi.fn().mockResolvedValue({
                data: [{ id: 'pi-1', pembelian: { nomor_nota: 'INV-01', tanggal: '2026-11-01' } }],
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'x', nama: 'Mock Entity' } }),
            }),
          }),
        };
      });

      const adminRes = await exportReturnPdf(
        new Request(`http://localhost/api/export/inventory/return/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(adminRes.status).toBe(200);
      expect(adminRes.headers.get('Content-Type')).toBe('application/pdf');
    });
  });

  describe('GET /api/export/warehouse/surat-jalan/[id]', () => {
    it('rejects non-UUID id with 400 and non-warehouse roles like kasir with 403', async () => {
      const badIdRes = await exportSuratJalanPdf(
        new Request('http://localhost/api/export/warehouse/surat-jalan/bad-id'),
        { params: Promise.resolve({ id: 'bad-id' }) },
      );
      expect(badIdRes.status).toBe(400);

      const forbiddenRes = await exportSuratJalanPdf(
        new Request(`http://localhost/api/export/warehouse/surat-jalan/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(forbiddenRes.status).toBe(403);
    });

    it('enforces cross-branch 403 and streams PDF 200 when branch matches gudang_asal_id', async () => {
      const branchA = '111e4567-e89b-42d3-a456-426614174000';
      const branchB = '222e4567-e89b-42d3-a456-426614174000';
      const branchC = '333e4567-e89b-42d3-a456-426614174000';

      profileMaybeSingleMock.mockResolvedValue({
        data: { roles: ['staff_gudang'], default_gudang_id: branchA },
      });
      const transferSingleMock = vi.fn().mockResolvedValue({
        data: {
          id: VALID_UUID,
          nomor_transfer: 'TRF-001',
          gudang_asal_id: branchB,
          gudang_tujuan_id: branchC,
          items: [],
        },
        error: null,
      });
      mockExportClients((table: string) => {
        if (table === 'profiles') {
          return { select: () => ({ eq: () => ({ maybeSingle: profileMaybeSingleMock }) }) };
        }
        return { select: () => ({ eq: () => ({ single: transferSingleMock }) }) };
      });

      const forbiddenRes = await exportSuratJalanPdf(
        new Request(`http://localhost/api/export/warehouse/surat-jalan/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(forbiddenRes.status).toBe(403);

      transferSingleMock.mockResolvedValueOnce({
        data: {
          id: VALID_UUID,
          nomor_transfer: 'TRF-001',
          gudang_asal_id: branchA,
          gudang_tujuan_id: branchB,
          items: [],
        },
        error: null,
      });
      const okRes = await exportSuratJalanPdf(
        new Request(`http://localhost/api/export/warehouse/surat-jalan/${VALID_UUID}`),
        { params: Promise.resolve({ id: VALID_UUID }) },
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Content-Type')).toBe('application/pdf');
      expect(okRes.headers.get('Content-Disposition')).toContain('Surat_Jalan_TRF-001.pdf');
    });
  });
});
