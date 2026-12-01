import { describe, it, expect, vi, beforeEach } from 'vitest';

const { sendNotificationMock, setVapidDetailsMock, createAdminClientMock } = vi.hoisted(() => ({
  sendNotificationMock: vi.fn(),
  setVapidDetailsMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}));

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: setVapidDetailsMock,
    sendNotification: sendNotificationMock,
  },
}));

vi.mock('@/lib/api/auth-guard', () => ({
  createAdminClient: createAdminClientMock,
}));

import { sendPushNotification } from '../push';

describe('sendPushNotification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends push payload to all user subscriptions', async () => {
    const subs = [
      { id: 'sub-1', endpoint: 'https://push.example/1', auth_key: 'a1', p256dh_key: 'p1' },
      { id: 'sub-2', endpoint: 'https://push.example/2', auth_key: 'a2', p256dh_key: 'p2' },
    ];
    createAdminClientMock.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: vi.fn().mockResolvedValue({ data: subs, error: null }),
        }),
      }),
    });
    sendNotificationMock.mockResolvedValue({});

    await sendPushNotification('user-1', {
      title: 'Alert',
      body: 'Hello',
      url: '/dashboard',
    });

    expect(sendNotificationMock).toHaveBeenCalledTimes(2);
    expect(sendNotificationMock).toHaveBeenCalledWith(
      { endpoint: 'https://push.example/1', keys: { auth: 'a1', p256dh: 'p1' } },
      JSON.stringify({ title: 'Alert', body: 'Hello', url: '/dashboard' }),
    );
  });

  it('deletes expired subscriptions on 404 or 410 and keeps subscription on 500 error', async () => {
    const subs = [
      { id: 'sub-gone', endpoint: 'https://push.example/gone', auth_key: 'a1', p256dh_key: 'p1' },
      { id: 'sub-notfound', endpoint: 'https://push.example/404', auth_key: 'a2', p256dh_key: 'p2' },
      { id: 'sub-err', endpoint: 'https://push.example/500', auth_key: 'a3', p256dh_key: 'p3' },
    ];
    const deleteEqMock = vi.fn().mockResolvedValue({ error: null });

    createAdminClientMock.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: vi.fn().mockResolvedValue({ data: subs, error: null }),
        }),
        delete: () => ({
          eq: deleteEqMock,
        }),
      }),
    });

    sendNotificationMock
      .mockRejectedValueOnce(Object.assign(new Error('Gone'), { statusCode: 410 }))
      .mockRejectedValueOnce(Object.assign(new Error('Not Found'), { statusCode: 404 }))
      .mockRejectedValueOnce(Object.assign(new Error('Server Error'), { statusCode: 500 }));

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await sendPushNotification('user-1', { title: 'T', body: 'B', url: '/' });
    errSpy.mockRestore();

    expect(deleteEqMock).toHaveBeenCalledTimes(2);
    expect(deleteEqMock).toHaveBeenCalledWith('id', 'sub-gone');
    expect(deleteEqMock).toHaveBeenCalledWith('id', 'sub-notfound');
    expect(deleteEqMock).not.toHaveBeenCalledWith('id', 'sub-err');
  });
});
