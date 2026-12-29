import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextResponse } from 'next/server';

const { verifyAdminMock, createAdminClientMock } = vi.hoisted(() => ({
  verifyAdminMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}));

vi.mock('@/lib/api/auth-guard', () => ({
  verifyAdmin: verifyAdminMock,
  createAdminClient: createAdminClientMock,
}));

import { GET } from '../_handlers/admin/onboarding-status';
import {
  ONBOARDING_BANNER_TTL_MS,
  getOnboardingProjectScope,
} from '@/lib/onboarding/types';

type MockTableResult = {
  data?: unknown;
  count?: number | null;
  error?: unknown;
};

function createMockSupabase(tableResults: Record<string, MockTableResult>) {
  return {
    from: (table: string) => {
      const result = tableResults[table] ?? { data: [], count: 0, error: null };
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        limit: () => chain,
        maybeSingle: () =>
          Promise.resolve({
            data: Array.isArray(result.data) ? (result.data[0] ?? null) : (result.data ?? null),
            error: result.error ?? null,
          }),
        then: (resolve: (value: MockTableResult) => unknown) =>
          Promise.resolve({
            data: result.data ?? [],
            count: result.count ?? 0,
            error: result.error ?? null,
          }).then(resolve),
      };
      return chain;
    },
  };
}

describe('/api/admin/onboarding-status GET handler', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.WEBHOOK_SECRET;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GITHUB_UPDATE_TOKEN;
    verifyAdminMock.mockResolvedValue({
      user: { id: 'admin-1' },
      profile: { id: 'admin-1', roles: ['admin'], default_gudang_id: null },
      error: null,
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('rejects non-admin requests with 403', async () => {
    verifyAdminMock.mockResolvedValue({
      user: null,
      profile: null,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });

    const res = await GET(new Request('http://localhost/api/admin/onboarding-status'));
    expect(res.status).toBe(403);
  });

  it('reports empty environment as not ready with 0/4 required completed', async () => {
    createAdminClientMock.mockReturnValue(
      createMockSupabase({
        profiles: { data: [{ id: 'admin-1', roles: ['admin'], username: '', default_gudang_id: null }] },
        gudang: { data: [] },
        kategori: { data: [] },
        supplier: { count: 0 },
        lokasi_kerja: { count: 0 },
        karyawan: { data: [{ user_id: 'admin-1', status_karyawan: 'aktif', gaji_harian: 0, gaji_bulanan: 0 }] },
        buku_besar: { data: [] },
        receipt_templates: { count: 0 },
        label_templates: { count: 0 },
        system_config: { data: [] },
        wa_bridge_status: { data: [] },
        wa_settings: { data: null },
        member_tiers: { count: 0 },
        loyalty_settings: { data: null },
        point_rewards: { count: 0 },
      }),
    );

    const res = await GET(new Request('http://localhost/api/admin/onboarding-status'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const json = await res.json();
    expect(json.data.summary.requiredCompleted).toBe(0);
    expect(json.data.summary.requiredTotal).toBe(4);
    expect(json.data.summary.isReadyForOperations).toBe(false);
    expect(json.data.items).toHaveLength(12);
    expect(json.data.items.some((i: { id: string }) => i.id === 'inventory')).toBe(false);

    // Admin alone with zero salary and no default_gudang_id should not trigger false warnings
    const userGudang = json.data.items.find((i: { id: string }) => i.id === 'user_default_gudang');
    const karyawan = json.data.items.find((i: { id: string }) => i.id === 'karyawan_salary');
    expect(userGudang.status).toBe('ready');
    expect(karyawan.status).toBe('ready');
  });

  it('reports ready when all 4 required checks pass and never leaks secret values', async () => {
    const secretWebhook = 'super-secret-webhook-value-12345';
    const secretGemini = 'super-secret-gemini-key-98765';
    const secretQrisly = 'super-secret-qrisly-key-abcde';
    process.env.NEXT_PUBLIC_APP_URL = 'https://staging.example.com';
    process.env.GITHUB_UPDATE_TOKEN = 'env-ota-token-xyz';

    createAdminClientMock.mockReturnValue(
      createMockSupabase({
        profiles: {
          data: [
            { id: 'admin-1', roles: ['admin'], username: 'owner', default_gudang_id: null },
            { id: 'kasir-1', roles: ['kasir'], username: 'kasir1', default_gudang_id: 'gdg-1' },
          ],
        },
        gudang: { data: [{ id: 'gdg-1', is_active: true, is_default: true }] },
        kategori: {
          data: [
            { id: 'cat-1', is_default: true },
            { id: 'cat-2', is_default: false },
            { id: 'cat-3', is_default: false },
          ],
        },
        supplier: { count: 2 },
        lokasi_kerja: { count: 1 },
        karyawan: {
          data: [
            { user_id: 'admin-1', status_karyawan: 'aktif', gaji_harian: 0, gaji_bulanan: 0 },
            { user_id: 'kasir-1', status_karyawan: 'aktif', gaji_harian: 100000, gaji_bulanan: 0 },
          ],
        },
        buku_besar: { data: [{ id: 'bb-1' }] },
        receipt_templates: { count: 1 },
        label_templates: { count: 2 },
        system_config: {
          data: [
            { key: 'webhook_secret', value: secretWebhook },
            { key: 'gemini_api_key', value: secretGemini },
            { key: 'qrisly_api_key', value: secretQrisly },
          ],
        },
        wa_bridge_status: {
          data: [
            { id_gudang: 'gdg-1', connected: true },
            { id_gudang: 'gdg-2', connected: false },
          ],
        },
        wa_settings: { data: { inactivity_reminder_phone: '628123456789' } },
        member_tiers: { count: 3 },
        loyalty_settings: { data: { id: 'default' } },
        point_rewards: { count: 1 },
      }),
    );

    const res = await GET(new Request('http://localhost/api/admin/onboarding-status'));
    const rawText = await res.text();
    const json = JSON.parse(rawText);

    expect(res.status).toBe(200);
    expect(json.data.summary.isReadyForOperations).toBe(true);
    expect(json.data.summary.requiredCompleted).toBe(4);
    expect(json.data.summary.recommendedCompleted).toBe(5);

    // Zero secret leakage
    expect(rawText).not.toContain(secretWebhook);
    expect(rawText).not.toContain(secretGemini);
    expect(rawText).not.toContain(secretQrisly);
    expect(rawText).not.toContain('env-ota-token-xyz');

    // Multi-branch WA Bridge summary
    const waItem = json.data.items.find((i: { id: string }) => i.id === 'wa_bridge');
    expect(waItem.status).toBe('ready');
    expect(waItem.summary).toBe('1/2 bridge terhubung.');

    // Per-subItem hrefs for templates & system_config
    const templatesItem = json.data.items.find((i: { id: string }) => i.id === 'templates');
    expect(templatesItem.href).toBeUndefined();
    expect(templatesItem.subItems.find((s: { key: string }) => s.key === 'label_templates').href).toBe(
      '/master/label-templates',
    );
    expect(templatesItem.subItems.find((s: { key: string }) => s.key === 'receipt_templates').href).toBeUndefined();

    const configItem = json.data.items.find((i: { id: string }) => i.id === 'system_config');
    expect(configItem.status).toBe('ready');
    expect(configItem.href).toBeUndefined();
    expect(configItem.subItems.find((s: { key: string }) => s.key === 'gemini_api_key').href).toBe(
      '/admin/ocr-settings',
    );
    expect(configItem.subItems.find((s: { key: string }) => s.key === 'app_url').detail).toBe(
      'Environment Server',
    );
  });

  it('marks default_gudang as partial when more than 1 active default gudang exists', async () => {
    createAdminClientMock.mockReturnValue(
      createMockSupabase({
        profiles: { data: [{ id: 'admin-1', roles: ['admin'], username: 'owner', default_gudang_id: null }] },
        gudang: {
          data: [
            { id: 'gdg-1', is_active: true, is_default: true },
            { id: 'gdg-2', is_active: true, is_default: true },
          ],
        },
        kategori: { data: [{ id: 'cat-1', is_default: true }] },
        supplier: { count: 1 },
      }),
    );

    const res = await GET(new Request('http://localhost/api/admin/onboarding-status'));
    const json = await res.json();
    const gudangItem = json.data.items.find((i: { id: string }) => i.id === 'default_gudang');

    expect(gudangItem.status).toBe('partial');
    expect(gudangItem.summary).toContain('2 gudang default aktif');
    expect(json.data.summary.isReadyForOperations).toBe(false);
  });

  it('marks kategori as partial when categories exist without any is_default', async () => {
    createAdminClientMock.mockReturnValue(
      createMockSupabase({
        profiles: { data: [{ id: 'admin-1', roles: ['admin'], username: 'owner', default_gudang_id: null }] },
        gudang: { data: [{ id: 'gdg-1', is_active: true, is_default: true }] },
        kategori: { data: [{ id: 'cat-1', is_default: false }] },
        supplier: { count: 1 },
      }),
    );

    const res = await GET(new Request('http://localhost/api/admin/onboarding-status'));
    const json = await res.json();
    const kategoriItem = json.data.items.find((i: { id: string }) => i.id === 'kategori');

    expect(kategoriItem.status).toBe('partial');
    expect(kategoriItem.summary).toContain('belum ada kategori default');
    expect(json.data.summary.isReadyForOperations).toBe(false);
  });

  it('marks failed query as error instead of ready or missing', async () => {
    createAdminClientMock.mockReturnValue(
      createMockSupabase({
        profiles: { data: [{ id: 'admin-1', roles: ['admin'], username: 'owner', default_gudang_id: null }] },
        gudang: { data: [{ id: 'gdg-1', is_active: true, is_default: true }] },
        kategori: { error: { message: 'timeout' } },
        supplier: { count: 1 },
      }),
    );

    const res = await GET(new Request('http://localhost/api/admin/onboarding-status'));
    const json = await res.json();
    const kategoriItem = json.data.items.find((i: { id: string }) => i.id === 'kategori');

    expect(kategoriItem.status).toBe('error');
    expect(json.data.summary.isReadyForOperations).toBe(false);
  });

  it('scopes project identifiers cleanly from Supabase URL and keeps 24h TTL', () => {
    expect(getOnboardingProjectScope('https://gfuthnloqufkvifcbqkk.supabase.co')).toBe(
      'gfuthnloqufkvifcbqkk',
    );
    expect(getOnboardingProjectScope('https://letxagpmrumwcjuzruyg.supabase.co')).toBe(
      'letxagpmrumwcjuzruyg',
    );
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(getOnboardingProjectScope(undefined)).toBe('default');
    expect(getOnboardingProjectScope('')).toBe('default');
    expect(ONBOARDING_BANNER_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });
});
