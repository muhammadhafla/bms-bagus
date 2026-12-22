import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

const { verifyAdminMock, createAdminClientMock } = vi.hoisted(() => ({
  verifyAdminMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyAdmin: verifyAdminMock,
  createAdminClient: createAdminClientMock,
}));

import { GET, DELETE } from '../_handlers/admin/ocr-logs';

describe('/api/admin/ocr-logs handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      profile: { id: 'admin-1', roles: ['admin'], default_gudang_id: null },
      error: null,
    });
  });

  it('rejects non-admin requests for GET and DELETE', async () => {
    verifyAdminMock.mockResolvedValue({
      user: null,
      profile: null,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });

    expect((await GET(new Request('http://localhost/api/admin/ocr-logs'))).status).toBe(403);
    expect(
      (await DELETE(new Request('http://localhost/api/admin/ocr-logs', { method: 'DELETE' }))).status,
    ).toBe(403);
  });

  it('GET returns enriched logs and summary counts with filters', async () => {
    const eqMock = vi.fn().mockReturnThis();
    const logsResult = {
      data: [
        {
          id: 'log-1',
          created_at: '2026-12-22T11:00:00Z',
          user_id: 'u-1',
          event_type: 'scan',
          status: 'timeout',
          mode: 'default',
          model_used: 'gemini-helium',
          http_status: 504,
          upstream_status: null,
          duration_ms: 45012,
          image_count: 2,
          total_bytes: 512000,
          item_count: null,
          error_code: 'TIMEOUT',
          error_message: 'Waktu tunggu habis',
          meta: {},
        },
        {
          id: 'log-2',
          created_at: '2026-12-22T10:55:00Z',
          user_id: 'u-1',
          event_type: 'test_connection',
          status: 'success',
          mode: null,
          model_used: 'gemini-helium | gemini-4-neon',
          http_status: 200,
          upstream_status: 200,
          duration_ms: 488,
          image_count: null,
          total_bytes: null,
          item_count: null,
          error_code: null,
          error_message: null,
          meta: { hasDefault: true, hasAccurate: true },
        },
      ],
      error: null,
    };

    const queryBuilder = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      eq: eqMock,
      then: (resolve: (val: typeof logsResult) => unknown) => resolve(logsResult),
    };

    const profileBuilder = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({
        data: [{ id: 'u-1', nama: 'Admin Utama', username: 'admin' }],
      }),
    };

    createAdminClientMock.mockReturnValue({
      from: (table: string) => (table === 'ocr_scan_logs' ? queryBuilder : profileBuilder),
    });

    const res = await GET(
      new Request('http://localhost/api/admin/ocr-logs?status=timeout&eventType=scan&limit=20'),
    );
    expect(res.status).toBe(200);
    expect(eqMock).toHaveBeenCalledWith('status', 'timeout');
    expect(eqMock).toHaveBeenCalledWith('event_type', 'scan');
    const json = await res.json();
    expect(json.data[0].user_label).toBe('Admin Utama');
    expect(json.summary).toEqual({
      total: 2,
      success: 1,
      timeout: 1,
      error: 0,
      avgDurationMs: 22750,
    });
  });

  it('DELETE clears logs older than 30 days by default', async () => {
    const ltMock = vi.fn().mockResolvedValue({ error: null });
    createAdminClientMock.mockReturnValue({
      from: () => ({
        delete: () => ({
          lt: ltMock,
        }),
      }),
    });

    const res = await DELETE(
      new Request('http://localhost/api/admin/ocr-logs?scope=older_30d', { method: 'DELETE' }),
    );
    expect(res.status).toBe(200);
    expect(ltMock).toHaveBeenCalledWith('created_at', expect.any(String));
  });
});
