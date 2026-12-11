import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

const {
  verifyAuthMock,
  verifyWebhookOrAuthMock,
  verifyWaBridgeSecretMock,
  createAdminClientMock,
  sendPushNotificationMock,
} = vi.hoisted(() => ({
  verifyAuthMock: vi.fn(),
  verifyWebhookOrAuthMock: vi.fn(),
  verifyWaBridgeSecretMock: vi.fn(),
  createAdminClientMock: vi.fn(),
  sendPushNotificationMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyAuth: verifyAuthMock,
  verifyWebhookOrAuth: verifyWebhookOrAuthMock,
  verifyWaBridgeSecret: verifyWaBridgeSecretMock,
  createAdminClient: createAdminClientMock,
}));

vi.mock('@/lib/push', () => ({
  sendPushNotification: sendPushNotificationMock,
}));

import { POST as subscribePost } from '../_handlers/push/subscribe';
import { POST as unsubscribePost } from '../_handlers/push/unsubscribe';
import { POST as notifyBandingAbsenPost } from '../_handlers/push/notify-banding-absen';
import { POST as notifyKasbonPost } from '../_handlers/push/notify-kasbon';
import { POST as notifyPosAuthPost } from '../_handlers/push/notify-pos-auth';
import { POST as notifyPulangAwalPost } from '../_handlers/push/notify-pulang-awal';
import { POST as notifyReminderPost } from '../_handlers/push/notify-reminder';
import { POST as notifyWaStatusPost } from '../_handlers/push/notify-wa-status';
import { POST as testPushPost } from '../_handlers/push/test';
import { GET as outboxGet, PATCH as outboxPatch } from '../_handlers/wa-bridge/outbox';
import { POST as statusPost } from '../_handlers/wa-bridge/status';

const VALID_UUID = '123e4567-e89b-42d3-a456-426614174000';

describe('API /api/push/* & /api/wa-bridge/*', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyAuthMock.mockResolvedValue({ user: { id: VALID_UUID }, error: null });
    verifyWebhookOrAuthMock.mockResolvedValue({ authorized: true, error: null });
    verifyWaBridgeSecretMock.mockReturnValue({ authorized: true, error: null });
    sendPushNotificationMock.mockResolvedValue(undefined);
  });

  describe('Push subscribe & unsubscribe', () => {
    it('rejects non-URL endpoints with 400 and saves valid subscription with 200', async () => {
      const badRes = await subscribePost(
        new Request('http://localhost/api/push/subscribe', {
          method: 'POST',
          body: JSON.stringify({
            endpoint: 'not-a-url',
            keys: { auth: 'a', p256dh: 'b' },
          }),
        }),
      );
      expect(badRes.status).toBe(400);

      const upsertMock = vi.fn().mockResolvedValue({ error: null });
      createAdminClientMock.mockReturnValue({
        from: () => ({ upsert: upsertMock }),
      });

      const okRes = await subscribePost(
        new Request('http://localhost/api/push/subscribe', {
          method: 'POST',
          body: JSON.stringify({
            endpoint: 'https://fcm.googleapis.com/fcm/send/token-1',
            keys: { auth: 'auth-secret', p256dh: 'p256dh-key' },
          }),
        }),
      );
      expect(okRes.status).toBe(200);
      expect(upsertMock).toHaveBeenCalledOnce();
    });

    it('rejects invalid unsubscribe endpoint and deletes valid one', async () => {
      const badRes = await unsubscribePost(
        new Request('http://localhost/api/push/unsubscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint: 'bad-endpoint' }),
        }),
      );
      expect(badRes.status).toBe(400);

      const eqEndpointMock = vi.fn().mockResolvedValue({ error: null });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          delete: () => ({
            eq: () => ({ eq: eqEndpointMock }),
          }),
        }),
      });

      const okRes = await unsubscribePost(
        new Request('http://localhost/api/push/unsubscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/token-1' }),
        }),
      );
      expect(okRes.status).toBe(200);
    });
  });

  describe('POST /api/push/notify-kasbon', () => {
    it('enforces webhook auth and validates UUID fields', async () => {
      verifyWebhookOrAuthMock.mockResolvedValue({
        authorized: false,
        error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });

      const unauthRes = await notifyKasbonPost(
        new Request('http://localhost/api/push/notify-kasbon', {
          method: 'POST',
          body: JSON.stringify({}),
        }),
      );
      expect(unauthRes.status).toBe(401);

      verifyWebhookOrAuthMock.mockResolvedValue({ authorized: true, error: null });
      const badPayload = await notifyKasbonPost(
        new Request('http://localhost/api/push/notify-kasbon', {
          method: 'POST',
          body: JSON.stringify({ kasbon_id: 'not-uuid', user_id: VALID_UUID, nominal: 50000 }),
        }),
      );
      expect(badPayload.status).toBe(400);

      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            overlaps: vi.fn().mockResolvedValue({
              data: [{ id: 'admin-1' }, { id: 'fin-1' }],
              error: null,
            }),
            eq: () => ({
              single: vi.fn().mockResolvedValue({ data: { nama: 'Siti' }, error: null }),
            }),
          }),
        }),
      });

      const okRes = await notifyKasbonPost(
        new Request('http://localhost/api/push/notify-kasbon', {
          method: 'POST',
          body: JSON.stringify({ kasbon_id: VALID_UUID, user_id: VALID_UUID, nominal: 250000 }),
        }),
      );
      expect(okRes.status).toBe(200);
      expect(sendPushNotificationMock).toHaveBeenCalledTimes(2);
      expect(sendPushNotificationMock).toHaveBeenCalledWith(
        'admin-1',
        expect.objectContaining({
          title: 'Pengajuan Kasbon Baru',
          body: expect.stringContaining('Siti'),
          url: '/admin/payroll/kasbon',
        }),
      );
    });
  });

  describe('/api/wa-bridge/outbox & /api/wa-bridge/status', () => {
    it('rejects unauthenticated WA bridge calls with 401', async () => {
      verifyWaBridgeSecretMock.mockReturnValue({
        authorized: false,
        error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });

      const getRes = await outboxGet(new Request('http://localhost/api/wa-bridge/outbox'));
      expect(getRes.status).toBe(401);

      const postRes = await statusPost(
        new Request('http://localhost/api/wa-bridge/status', {
          method: 'POST',
          body: JSON.stringify({ connected: true }),
        }),
      );
      expect(postRes.status).toBe(401);
    });

    it('validates outbox query limit/gudang_id UUID and PATCH z.iso.datetime()', async () => {
      const badQuery = await outboxGet(
        new Request('http://localhost/api/wa-bridge/outbox?limit=999'),
      );
      expect(badQuery.status).toBe(400);

      const badGudang = await outboxGet(
        new Request('http://localhost/api/wa-bridge/outbox?gudang_id=bukan-uuid'),
      );
      expect(badGudang.status).toBe(400);

      const badPatch = await outboxPatch(
        new Request('http://localhost/api/wa-bridge/outbox', {
          method: 'PATCH',
          body: JSON.stringify({
            id: VALID_UUID,
            status: 'read',
            read_at: 'not-an-iso-date',
          }),
        }),
      );
      expect(badPatch.status).toBe(400);
    });

    it('returns pending outbox items and updates status or returns 404 when missing', async () => {
      const limitMock = vi.fn().mockResolvedValue({
        data: [{ id: VALID_UUID, status: 'pending' }],
        error: null,
      });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: limitMock,
              }),
            }),
          }),
        }),
      });

      const okGet = await outboxGet(new Request('http://localhost/api/wa-bridge/outbox?limit=10'));
      expect(okGet.status).toBe(200);
      expect(await okGet.json()).toEqual({ items: [{ id: VALID_UUID, status: 'pending' }] });

      const maybeSingleMock = vi.fn().mockResolvedValue({ data: null, error: null });
      createAdminClientMock.mockReturnValue({
        from: () => ({
          update: () => ({
            eq: () => ({
              select: () => ({ maybeSingle: maybeSingleMock }),
            }),
          }),
        }),
      });

      const notFoundPatch = await outboxPatch(
        new Request('http://localhost/api/wa-bridge/outbox', {
          method: 'PATCH',
          body: JSON.stringify({ id: VALID_UUID, status: 'sent' }),
        }),
      );
      expect(notFoundPatch.status).toBe(404);

      maybeSingleMock.mockResolvedValue({ data: { id: VALID_UUID, status: 'sent' }, error: null });
      const okPatch = await outboxPatch(
        new Request('http://localhost/api/wa-bridge/outbox', {
          method: 'PATCH',
          body: JSON.stringify({ id: VALID_UUID, status: 'sent' }),
        }),
      );
      expect(okPatch.status).toBe(200);
      expect(await okPatch.json()).toEqual({
        success: true,
        item: { id: VALID_UUID, status: 'sent' },
      });
    });

    it('validates wa-bridge status qr_expires_at with z.iso.datetime()', async () => {
      const badStatus = await statusPost(
        new Request('http://localhost/api/wa-bridge/status', {
          method: 'POST',
          body: JSON.stringify({
            connected: false,
            qr_expires_at: 'invalid-timestamp',
          }),
        }),
      );
      expect(badStatus.status).toBe(400);

      const insertSingleMock = vi.fn().mockResolvedValue({
        data: { id: 'row-1', id_gudang: null, connected: true, updated_at: '2026-11-30T00:00:00Z' },
        error: null,
      });
      const updateSingleMock = vi.fn().mockResolvedValue({
        data: { id: 'row-1', id_gudang: VALID_UUID, connected: false, updated_at: '2026-11-30T00:01:00Z' },
        error: null,
      });
      const maybeSingleMock = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({ data: { id: 'row-1' }, error: null });

      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            is: () => ({ maybeSingle: maybeSingleMock }),
            eq: () => ({ maybeSingle: maybeSingleMock }),
          }),
          insert: () => ({ select: () => ({ single: insertSingleMock }) }),
          update: () => ({
            eq: () => ({ select: () => ({ single: updateSingleMock }) }),
          }),
        }),
      });

      const insertRes = await statusPost(
        new Request('http://localhost/api/wa-bridge/status', {
          method: 'POST',
          body: JSON.stringify({ connected: true, phone: '62812345' }),
        }),
      );
      expect(insertRes.status).toBe(200);
      expect(insertSingleMock).toHaveBeenCalledTimes(1);

      const updateRes = await statusPost(
        new Request('http://localhost/api/wa-bridge/status', {
          method: 'POST',
          body: JSON.stringify({
            id_gudang: VALID_UUID,
            connected: false,
            qr_expires_at: '2026-11-30T12:00:00.000Z',
          }),
        }),
      );
      expect(updateRes.status).toBe(200);
      expect(updateSingleMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('Additional Push Handlers (test & notify-*)', () => {
    it('POST /api/push/test sends test notification to authenticated user', async () => {
      verifyAuthMock.mockResolvedValueOnce({
        user: null,
        error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });
      const unauth = await testPushPost(new Request('http://localhost/api/push/test', { method: 'POST' }));
      expect(unauth.status).toBe(401);

      const ok = await testPushPost(new Request('http://localhost/api/push/test', { method: 'POST' }));
      expect(ok.status).toBe(200);
      expect(sendPushNotificationMock).toHaveBeenCalledWith(
        VALID_UUID,
        expect.objectContaining({ url: '/profile' }),
      );
    });

    it('POST /api/push/notify-pos-auth deduplicates admin + branch heads and omits PIN', async () => {
      const badRes = await notifyPosAuthPost(
        new Request('http://localhost/api/push/notify-pos-auth', {
          method: 'POST',
          body: JSON.stringify({ request_id: 'bad' }),
        }),
      );
      expect(badRes.status).toBe(400);

      const gudangId = '222e4567-e89b-42d3-a456-426614174000';
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            contains: vi.fn().mockResolvedValue({ data: [{ id: 'u-admin' }, { id: 'u-head' }] }),
            overlaps: () => ({
              eq: vi.fn().mockResolvedValue({ data: [{ id: 'u-head' }] }),
            }),
          }),
        }),
      });

      const okRes = await notifyPosAuthPost(
        new Request('http://localhost/api/push/notify-pos-auth', {
          method: 'POST',
          body: JSON.stringify({
            request_id: VALID_UUID,
            action_type: 'void_transaction',
            cashier_name: 'Rina',
            gudang_name: 'Cabang 1',
            gudang_id: gudangId,
          }),
        }),
      );
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toEqual({ success: true, recipients_count: 2 });
      expect(sendPushNotificationMock).toHaveBeenCalledTimes(2);
    });

    it('POST /api/push/notify-pulang-awal notifies admins and same-branch heads', async () => {
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { nama: 'Adi', default_gudang_id: VALID_UUID },
              }),
            }),
            contains: vi.fn().mockResolvedValue({ data: [{ id: 'u-admin' }], error: null }),
            overlaps: () => ({
              eq: vi.fn().mockResolvedValue({ data: [{ id: 'u-kg' }], error: null }),
            }),
          }),
        }),
      });

      const res = await notifyPulangAwalPost(
        new Request('http://localhost/api/push/notify-pulang-awal', {
          method: 'POST',
          body: JSON.stringify({
            kehadiran_id: VALID_UUID,
            user_id: VALID_UUID,
            jam_pulang_aktual: '15:00',
            alasan: 'Sakit',
          }),
        }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true, recipients_count: 2 });
      expect(sendPushNotificationMock).toHaveBeenCalledTimes(2);
    });

    it('POST /api/push/notify-reminder validates targets and dispatches masuk/pulang messages', async () => {
      const badRes = await notifyReminderPost(
        new Request('http://localhost/api/push/notify-reminder', {
          method: 'POST',
          body: JSON.stringify({ targets: [{ user_id: 'bad', tipe: 'masuk', jam: '08:00' }] }),
        }),
      );
      expect(badRes.status).toBe(400);

      const okRes = await notifyReminderPost(
        new Request('http://localhost/api/push/notify-reminder', {
          method: 'POST',
          body: JSON.stringify({
            targets: [
              { user_id: VALID_UUID, tipe: 'masuk', jam: '08:00' },
              { user_id: VALID_UUID, tipe: 'pulang', jam: '17:00' },
            ],
          }),
        }),
      );
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toEqual({ success: true, notified: 2 });
      expect(sendPushNotificationMock).toHaveBeenCalledTimes(2);
    });

    it('POST /api/push/notify-wa-status sends corrupted/disconnected alerts to admins', async () => {
      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            contains: vi.fn().mockResolvedValue({ data: [{ id: 'u-admin' }] }),
          }),
        }),
      });

      const res = await notifyWaStatusPost(
        new Request('http://localhost/api/push/notify-wa-status', {
          method: 'POST',
          body: JSON.stringify({ connected: false, is_session_corrupted: true }),
        }),
      );
      expect(res.status).toBe(200);
      expect(sendPushNotificationMock).toHaveBeenCalledWith(
        'u-admin',
        expect.objectContaining({
          title: expect.stringContaining('Korup'),
          url: '/admin/wa-bridge',
        }),
      );
    });

    it('POST /api/push/notify-banding-absen notifies admins/finance on submit and employee on review', async () => {
      const badRes = await notifyBandingAbsenPost(
        new Request('http://localhost/api/push/notify-banding-absen', {
          method: 'POST',
          body: JSON.stringify({ event: 'submitted', banding_id: 'bad' }),
        }),
      );
      expect(badRes.status).toBe(400);

      createAdminClientMock.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { nama: 'Budi' }, error: null }),
            }),
            overlaps: vi.fn().mockResolvedValue({
              data: [{ id: 'admin-1' }, { id: 'fin-1' }],
              error: null,
            }),
          }),
        }),
      });

      const submitRes = await notifyBandingAbsenPost(
        new Request('http://localhost/api/push/notify-banding-absen', {
          method: 'POST',
          body: JSON.stringify({
            event: 'submitted',
            banding_id: VALID_UUID,
            user_id: VALID_UUID,
            tanggal: '2026-12-10',
            jenis_banding: 'lupa_pulang',
            status: 'pending',
          }),
        }),
      );
      expect(submitRes.status).toBe(200);
      expect(await submitRes.json()).toEqual({ success: true, recipients_count: 2 });
      expect(sendPushNotificationMock).toHaveBeenCalledWith(
        'admin-1',
        expect.objectContaining({
          title: 'Pengajuan Banding Absen',
          body: expect.stringContaining('Budi'),
          url: '/admin/payroll/kehadiran?tab=banding_absen',
        }),
      );

      vi.clearAllMocks();
      sendPushNotificationMock.mockResolvedValue(undefined);

      const reviewRes = await notifyBandingAbsenPost(
        new Request('http://localhost/api/push/notify-banding-absen', {
          method: 'POST',
          body: JSON.stringify({
            event: 'reviewed',
            banding_id: VALID_UUID,
            user_id: VALID_UUID,
            tanggal: '2026-12-10',
            jenis_banding: 'lupa_pulang',
            status: 'disetujui',
            catatan_admin: 'Sesuai CCTV',
          }),
        }),
      );
      expect(reviewRes.status).toBe(200);
      expect(await reviewRes.json()).toEqual({ success: true, recipients_count: 1 });
      expect(sendPushNotificationMock).toHaveBeenCalledWith(
        VALID_UUID,
        expect.objectContaining({
          title: 'Banding Absen Disetujui',
          body: expect.stringContaining('Sesuai CCTV'),
          url: '/payroll',
        }),
      );
    });
  });
});
