import { NextResponse } from 'next/server';
import { createAdminClient, verifyAdmin } from '@/lib/api/auth-guard';
import type {
  OnboardingCheckItem,
  OnboardingStatusResponse,
  OnboardingSubItem,
} from '@/lib/onboarding/types';

type AdminClient = ReturnType<typeof createAdminClient>;

const SYSTEM_CONFIG_KEYS = [
  'app_url',
  'webhook_secret',
  'gemini_api_key',
  'qrisly_api_key',
  'github_update_token',
] as const;

type SystemConfigKey = (typeof SYSTEM_CONFIG_KEYS)[number];

const SYSTEM_CONFIG_META: Record<
  SystemConfigKey,
  {
    label: string;
    envVar?: string;
    href?: string;
    actionLabel?: string;
  }
> = {
  app_url: {
    label: 'URL Aplikasi (app_url)',
    envVar: 'NEXT_PUBLIC_APP_URL',
  },
  webhook_secret: {
    label: 'Webhook Secret (webhook_secret)',
    envVar: 'WEBHOOK_SECRET',
  },
  gemini_api_key: {
    label: 'Gemini API Key OCR (gemini_api_key)',
    envVar: 'GEMINI_API_KEY',
    href: '/admin/ocr-settings',
    actionLabel: 'Atur OCR',
  },
  qrisly_api_key: {
    label: 'QRISLY API Key (qrisly_api_key)',
  },
  github_update_token: {
    label: 'GitHub OTA Token (github_update_token)',
    envVar: 'GITHUB_UPDATE_TOKEN',
  },
};

function hasError(result: { error?: unknown } | null | undefined): boolean {
  return Boolean(result?.error);
}

function summarizeByTier(items: OnboardingCheckItem[], tier: OnboardingCheckItem['tier']) {
  const scoped = items.filter((item) => item.tier === tier);
  return {
    completed: scoped.filter((item) => item.status === 'ready').length,
    total: scoped.length,
  };
}

function resolveEnvValue(envVar?: string): boolean {
  if (!envVar) return false;
  const val = process.env[envVar];
  return typeof val === 'string' && val.trim().length > 0;
}

async function safeCount(
  fn: () => PromiseLike<{ count: number | null; error: unknown }>,
): Promise<{ count: number; error: boolean }> {
  try {
    const res = await fn();
    if (res.error) return { count: 0, error: true };
    return { count: res.count ?? 0, error: false };
  } catch {
    return { count: 0, error: true };
  }
}

async function safeRows<T>(
  fn: () => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<{ rows: T[]; error: boolean }> {
  try {
    const res = await fn();
    if (res.error) return { rows: [], error: true };
    return { rows: Array.isArray(res.data) ? res.data : [], error: false };
  } catch {
    return { rows: [], error: true };
  }
}

async function safeSingleRow<T>(
  fn: () => PromiseLike<{ data: T | null; error: unknown }>,
): Promise<{ row: T | null; error: boolean }> {
  try {
    const res = await fn();
    if (res.error) return { row: null, error: true };
    return { row: res.data ?? null, error: false };
  } catch {
    return { row: null, error: true };
  }
}

function buildProfilesChecks(
  profilesRes: {
    rows: Array<{ id: string; roles: string[] | null; username: string | null; default_gudang_id: string | null }>;
    error: boolean;
  },
): {
  adminUsernameItem: OnboardingCheckItem;
  userDefaultGudangItem: OnboardingCheckItem;
  adminIds: Set<string>;
} {
  if (profilesRes.error) {
    return {
      adminIds: new Set<string>(),
      adminUsernameItem: {
        id: 'admin_username',
        tier: 'required',
        title: 'Username Akun Admin',
        description: 'Minimal 1 akun admin memiliki username untuk login terminal POS.',
        status: 'error',
        summary: 'Gagal memeriksa tabel profiles.',
        href: '/users',
        actionLabel: 'Atur',
      },
      userDefaultGudangItem: {
        id: 'user_default_gudang',
        tier: 'recommended',
        title: 'Penempatan Gudang Staf',
        description: 'Pastikan staf non-admin memiliki gudang tugas default untuk pembatasan cabang.',
        status: 'error',
        summary: 'Gagal memeriksa tabel profiles.',
        href: '/users',
        actionLabel: 'Atur',
      },
    };
  }

  const rows = profilesRes.rows;
  const adminRows = rows.filter((r) => Array.isArray(r.roles) && r.roles.includes('admin'));
  const adminIds = new Set(adminRows.map((r) => r.id));
  const adminsWithUsername = adminRows.filter((r) => (r.username ?? '').trim().length > 0);

  const adminUsernameItem: OnboardingCheckItem = {
    id: 'admin_username',
    tier: 'required',
    title: 'Username Akun Admin',
    description: 'Minimal 1 akun admin memiliki username untuk login terminal POS (resolve_username).',
    status: adminsWithUsername.length > 0 ? 'ready' : 'missing',
    summary:
      adminsWithUsername.length > 0
        ? `${adminsWithUsername.length}/${adminRows.length} admin memiliki username.`
        : 'Belum ada akun admin yang memiliki username.',
    href: '/users',
    actionLabel: 'Atur',
  };

  const nonAdminRows = rows.filter((r) => !Array.isArray(r.roles) || !r.roles.includes('admin'));
  const assignedNonAdmins = nonAdminRows.filter((r) => Boolean(r.default_gudang_id));

  let userGudangStatus: OnboardingCheckItem['status'] = 'ready';
  let userGudangSummary = '';
  if (nonAdminRows.length === 0) {
    userGudangStatus = 'ready';
    userGudangSummary = 'Belum ada staf non-admin yang perlu ditempatkan.';
  } else if (assignedNonAdmins.length === nonAdminRows.length) {
    userGudangStatus = 'ready';
    userGudangSummary = `${assignedNonAdmins.length}/${nonAdminRows.length} staf non-admin sudah memiliki gudang default.`;
  } else if (assignedNonAdmins.length > 0) {
    userGudangStatus = 'partial';
    userGudangSummary = `${assignedNonAdmins.length}/${nonAdminRows.length} staf non-admin sudah memiliki gudang default.`;
  } else {
    userGudangStatus = 'missing';
    userGudangSummary = `0/${nonAdminRows.length} staf non-admin memiliki gudang default.`;
  }

  const userDefaultGudangItem: OnboardingCheckItem = {
    id: 'user_default_gudang',
    tier: 'recommended',
    title: 'Penempatan Gudang Staf',
    description: 'Khusus staf non-admin agar hak akses cabang, shift kasir, dan filter default berjalan tepat.',
    status: userGudangStatus,
    summary: userGudangSummary,
    href: '/users',
    actionLabel: 'Atur',
  };

  return { adminUsernameItem, userDefaultGudangItem, adminIds };
}

function buildGudangCheck(gudangRes: {
  rows: Array<{ id: string; is_active: boolean | null; is_default: boolean | null }>;
  error: boolean;
}): OnboardingCheckItem {
  if (gudangRes.error) {
    return {
      id: 'default_gudang',
      tier: 'required',
      title: 'Master Gudang Utama',
      description: 'Wajib ada gudang aktif dan tepat 1 gudang default (is_default = true).',
      status: 'error',
      summary: 'Gagal memeriksa tabel gudang.',
      href: '/warehouse/master',
      actionLabel: 'Atur',
    };
  }

  const activeGudang = gudangRes.rows.filter((g) => g.is_active === true);
  const activeDefaults = activeGudang.filter((g) => g.is_default === true);

  let status: OnboardingCheckItem['status'] = 'missing';
  let summary = 'Belum ada gudang aktif.';
  if (activeGudang.length === 0) {
    status = 'missing';
    summary = 'Belum ada gudang aktif.';
  } else if (activeDefaults.length === 1) {
    status = 'ready';
    summary = `${activeGudang.length} gudang aktif, tepat 1 gudang default.`;
  } else if (activeDefaults.length > 1) {
    status = 'partial';
    summary = `Ditemukan ${activeDefaults.length} gudang default aktif (seharusnya tepat 1).`;
  } else {
    status = 'partial';
    summary = `${activeGudang.length} gudang aktif, tetapi belum ada gudang default.`;
  }

  return {
    id: 'default_gudang',
    tier: 'required',
    title: 'Master Gudang Utama',
    description: 'Wajib memiliki minimal 1 gudang aktif dan tepat 1 gudang ditandai default.',
    status,
    summary,
    href: '/warehouse/master',
    actionLabel: 'Atur',
  };
}

function buildKategoriCheck(kategoriRes: {
  rows: Array<{ id: string; is_default: boolean | null }>;
  error: boolean;
}): OnboardingCheckItem {
  if (kategoriRes.error) {
    return {
      id: 'kategori',
      tier: 'required',
      title: 'Kategori Barang',
      description: 'Wajib ada minimal 1 kategori dan tepat 1 kategori default (is_default = true).',
      status: 'error',
      summary: 'Gagal memeriksa tabel kategori.',
      href: '/inventory/kategori',
      actionLabel: 'Atur',
    };
  }

  const total = kategoriRes.rows.length;
  const defaults = kategoriRes.rows.filter((k) => k.is_default === true);

  let status: OnboardingCheckItem['status'] = 'missing';
  let summary = 'Belum ada kategori barang.';
  if (total === 0) {
    status = 'missing';
    summary = 'Belum ada kategori barang.';
  } else if (defaults.length === 1) {
    status = 'ready';
    summary = `${total} kategori tersedia, tepat 1 kategori default.`;
  } else if (defaults.length > 1) {
    status = 'partial';
    summary = `Ditemukan ${defaults.length} kategori default (seharusnya tepat 1).`;
  } else {
    status = 'partial';
    summary = `${total} kategori tersedia, tetapi belum ada kategori default.`;
  }

  return {
    id: 'kategori',
    tier: 'required',
    title: 'Kategori Barang',
    description: 'Wajib memiliki minimal 1 kategori dan tepat 1 kategori ditandai default.',
    status,
    summary,
    href: '/inventory/kategori',
    actionLabel: 'Atur',
  };
}

function buildKaryawanCheck(
  karyawanRes: {
    rows: Array<{
      user_id: string;
      status_karyawan: string | null;
      gaji_harian: number | string | null;
      gaji_bulanan: number | string | null;
    }>;
    error: boolean;
  },
  adminIds: Set<string>,
  profilesErrored: boolean,
): OnboardingCheckItem {
  if (karyawanRes.error || profilesErrored) {
    return {
      id: 'karyawan_salary',
      tier: 'recommended',
      title: 'Data Gaji Karyawan',
      description: 'Atur gaji harian atau bulanan untuk karyawan non-admin aktif.',
      status: 'error',
      summary: 'Gagal memeriksa tabel karyawan.',
      href: '/admin/payroll/karyawan',
      actionLabel: 'Atur',
    };
  }

  const activeNonAdmin = karyawanRes.rows.filter(
    (k) => k.status_karyawan === 'aktif' && !adminIds.has(k.user_id),
  );
  const configured = activeNonAdmin.filter(
    (k) => Number(k.gaji_harian ?? 0) > 0 || Number(k.gaji_bulanan ?? 0) > 0,
  );

  let status: OnboardingCheckItem['status'] = 'ready';
  let summary = '';
  if (activeNonAdmin.length === 0) {
    status = 'ready';
    summary = 'Belum ada karyawan non-admin aktif yang perlu diatur gajinya.';
  } else if (configured.length === activeNonAdmin.length) {
    status = 'ready';
    summary = `${configured.length}/${activeNonAdmin.length} karyawan non-admin aktif sudah diatur gajinya.`;
  } else if (configured.length > 0) {
    status = 'partial';
    summary = `${configured.length}/${activeNonAdmin.length} karyawan non-admin aktif sudah diatur gajinya.`;
  } else {
    status = 'missing';
    summary = `0/${activeNonAdmin.length} karyawan non-admin aktif memiliki gaji > 0.`;
  }

  return {
    id: 'karyawan_salary',
    tier: 'recommended',
    title: 'Data Gaji Karyawan',
    description: 'Mengecek karyawan non-admin aktif agar perhitungan payroll tidak bernilai 0 (akun admin dikecualikan).',
    status,
    summary,
    href: '/admin/payroll/karyawan',
    actionLabel: 'Atur',
  };
}

function buildSystemConfigCheck(configRes: {
  rows: Array<{ key: string; value: string | null }>;
  error: boolean;
}): OnboardingCheckItem {
  if (configRes.error) {
    return {
      id: 'system_config',
      tier: 'optional',
      title: 'Konfigurasi & Secret Sistem',
      description: 'Status keberadaan konfigurasi runtime (tanpa menampilkan nilai secret).',
      status: 'error',
      summary: 'Gagal memeriksa tabel system_config.',
    };
  }

  const dbPresentMap = new Map<string, boolean>();
  for (const row of configRes.rows) {
    dbPresentMap.set(row.key, typeof row.value === 'string' && row.value.trim().length > 0);
  }

  const subItems: OnboardingSubItem[] = SYSTEM_CONFIG_KEYS.map((key) => {
    const meta = SYSTEM_CONFIG_META[key];
    const fromEnv = resolveEnvValue(meta.envVar);
    const fromDb = dbPresentMap.get(key) === true;
    const ready = fromEnv || fromDb;
    const detail = fromEnv
      ? 'Environment Server'
      : fromDb
        ? 'Database'
        : meta.href
          ? 'Belum diisi'
          : 'Belum diisi (Environment Server / Supabase system_config)';

    return {
      key,
      label: meta.label,
      ready,
      detail,
      ...(meta.href ? { href: meta.href, actionLabel: meta.actionLabel } : {}),
    };
  });

  const readyCount = subItems.filter((s) => s.ready).length;
  const status: OnboardingCheckItem['status'] =
    readyCount === subItems.length ? 'ready' : readyCount > 0 ? 'partial' : 'missing';

  return {
    id: 'system_config',
    tier: 'optional',
    title: 'Konfigurasi & Secret Sistem',
    description: 'Status keberadaan key integrasi dari env server atau database (nilai secret tidak pernah dikirim ke browser).',
    status,
    summary: `${readyCount}/${subItems.length} konfigurasi terisi.`,
    subItems,
  };
}

async function buildOnboardingPayload(supabase: AdminClient): Promise<OnboardingStatusResponse> {
  const [
    profilesRes,
    gudangRes,
    kategoriRes,
    supplierRes,
    lokasiRes,
    karyawanRes,
    openingCapitalRes,
    receiptTemplatesRes,
    labelTemplatesRes,
    systemConfigRes,
    waBridgeRes,
    waSettingsRes,
    memberTiersRes,
    loyaltySettingsRes,
    pointRewardsRes,
  ] = await Promise.all([
    safeRows(() => supabase.from('profiles').select('id, roles, username, default_gudang_id')),
    safeRows(() => supabase.from('gudang').select('id, is_active, is_default')),
    safeRows(() => supabase.from('kategori').select('id, is_default')),
    safeCount(() =>
      supabase.from('supplier').select('id', { count: 'exact', head: true }).eq('is_active', true),
    ),
    safeCount(() =>
      supabase.from('lokasi_kerja').select('id', { count: 'exact', head: true }).eq('is_active', true),
    ),
    safeRows(() =>
      supabase
        .from('karyawan')
        .select('user_id, status_karyawan, gaji_harian, gaji_bulanan'),
    ),
    safeRows(() =>
      supabase
        .from('buku_besar')
        .select('id')
        .eq('sumber', 'MODAL')
        .eq('tipe_transaksi', 'PEMASUKAN')
        .limit(1),
    ),
    safeCount(() =>
      supabase
        .from('receipt_templates')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
    ),
    safeCount(() =>
      supabase
        .from('label_templates')
        .select('id', { count: 'exact', head: true })
        .eq('active', true),
    ),
    safeRows(() =>
      supabase
        .from('system_config')
        .select('key, value')
        .in('key', [...SYSTEM_CONFIG_KEYS]),
    ),
    safeRows(() => supabase.from('wa_bridge_status').select('id_gudang, connected')),
    safeSingleRow<{ inactivity_reminder_phone: string | null }>(() =>
      supabase.from('wa_settings').select('inactivity_reminder_phone').limit(1).maybeSingle(),
    ),
    safeCount(() => supabase.from('member_tiers').select('id', { count: 'exact', head: true })),
    safeSingleRow(() =>
      supabase.from('loyalty_settings').select('id').eq('id', 'default').maybeSingle(),
    ),
    safeCount(() =>
      supabase
        .from('point_rewards')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
    ),
  ]);

  const { adminUsernameItem, userDefaultGudangItem, adminIds } = buildProfilesChecks(profilesRes);
  const defaultGudangItem = buildGudangCheck(gudangRes);
  const kategoriItem = buildKategoriCheck(kategoriRes);

  const supplierItem: OnboardingCheckItem = {
    id: 'supplier',
    tier: 'required',
    title: 'Data Supplier',
    description: 'Minimal 1 supplier aktif sebagai sumber pengadaan pembelian stok.',
    status: supplierRes.error ? 'error' : supplierRes.count >= 1 ? 'ready' : 'missing',
    summary: supplierRes.error
      ? 'Gagal memeriksa tabel supplier.'
      : supplierRes.count >= 1
        ? `${supplierRes.count} supplier aktif tersedia.`
        : 'Belum ada supplier aktif.',
    href: '/purchasing/supplier',
    actionLabel: 'Atur',
  };

  const lokasiKerjaItem: OnboardingCheckItem = {
    id: 'lokasi_kerja',
    tier: 'recommended',
    title: 'Lokasi Outlet (Geofencing)',
    description: 'Digunakan untuk koordinat outlet dan validasi absensi GPS karyawan.',
    status: lokasiRes.error ? 'error' : lokasiRes.count >= 1 ? 'ready' : 'missing',
    summary: lokasiRes.error
      ? 'Gagal memeriksa tabel lokasi_kerja.'
      : lokasiRes.count >= 1
        ? `${lokasiRes.count} lokasi outlet aktif.`
        : 'Belum ada lokasi outlet aktif.',
    href: '/admin/payroll/lokasi-kerja',
    actionLabel: 'Atur',
  };

  const karyawanItem = buildKaryawanCheck(karyawanRes, adminIds, profilesRes.error);

  const hasOpeningCapital = openingCapitalRes.rows.length > 0;
  const openingCapitalItem: OnboardingCheckItem = {
    id: 'opening_capital',
    tier: 'recommended',
    title: 'Saldo Kas / Modal Awal',
    description: 'Catat setor modal awal di Buku Besar (opsional jika toko mulai dari saldo kas 0).',
    status: openingCapitalRes.error ? 'error' : hasOpeningCapital ? 'ready' : 'missing',
    summary: openingCapitalRes.error
      ? 'Gagal memeriksa tabel buku_besar.'
      : hasOpeningCapital
        ? 'Saldo modal awal sudah tercatat.'
        : 'Belum ada catatan setor modal awal.',
    href: '/finance/ledger',
    actionLabel: 'Atur',
  };

  const templatesErrored = hasError(receiptTemplatesRes) || hasError(labelTemplatesRes);
  const receiptReady = receiptTemplatesRes.count >= 1;
  const labelReady = labelTemplatesRes.count >= 1;
  const templatesSubItems: OnboardingSubItem[] = [
    {
      key: 'receipt_templates',
      label: 'Template Struk Penjualan',
      ready: !receiptTemplatesRes.error && receiptReady,
      detail: receiptTemplatesRes.error
        ? 'Gagal diperiksa'
        : receiptReady
          ? `${receiptTemplatesRes.count} aktif (dikelola di POS Desktop / Database)`
          : 'Belum ada template aktif (dikelola di POS Desktop / Database)',
    },
    {
      key: 'label_templates',
      label: 'Template Label Harga',
      ready: !labelTemplatesRes.error && labelReady,
      detail: labelTemplatesRes.error
        ? 'Gagal diperiksa'
        : labelReady
          ? `${labelTemplatesRes.count} aktif`
          : 'Belum ada template aktif',
      href: '/master/label-templates',
      actionLabel: 'Atur Label',
    },
  ];
  const templatesItem: OnboardingCheckItem = {
    id: 'templates',
    tier: 'recommended',
    title: 'Template Struk & Label',
    description: 'Ketersediaan template cetak aktif untuk struk kasir dan label barcode harga.',
    status: templatesErrored
      ? 'error'
      : receiptReady && labelReady
        ? 'ready'
        : receiptReady || labelReady
          ? 'partial'
          : 'missing',
    summary: templatesErrored
      ? 'Sebagian gagal diperiksa.'
      : `${[receiptReady, labelReady].filter(Boolean).length}/2 jenis template memiliki versi aktif.`,
    subItems: templatesSubItems,
  };

  const systemConfigItem = buildSystemConfigCheck(systemConfigRes);

  const waErrored = hasError(waBridgeRes) || hasError(waSettingsRes);
  const connectedBridgeCount = waBridgeRes.rows.filter((r) => r.connected === true).length;
  const totalBridgeCount = waBridgeRes.rows.length;
  const waConnected = connectedBridgeCount >= 1;
  const reminderPhoneSet = Boolean(waSettingsRes.row?.inactivity_reminder_phone?.trim());
  const waSubItems: OnboardingSubItem[] = [
    {
      key: 'wa_bridge_status',
      label: 'Koneksi WA Bridge',
      ready: !waBridgeRes.error && waConnected,
      detail: waBridgeRes.error
        ? 'Gagal diperiksa'
        : totalBridgeCount === 0
          ? 'Belum ada bridge terdaftar'
          : `${connectedBridgeCount}/${totalBridgeCount} bridge terhubung`,
    },
    {
      key: 'wa_settings_phone',
      label: 'Nomor Pengingat Inaktivitas',
      ready: !waSettingsRes.error && reminderPhoneSet,
      detail: waSettingsRes.error
        ? 'Gagal diperiksa'
        : reminderPhoneSet
          ? 'Sudah diisi'
          : 'Belum diisi',
    },
  ];
  const waBridgeItem: OnboardingCheckItem = {
    id: 'wa_bridge',
    tier: 'optional',
    title: 'WhatsApp Bridge',
    description: 'Status koneksi gateway WhatsApp lintas cabang dan nomor pengingat.',
    status: waErrored
      ? 'error'
      : waConnected && reminderPhoneSet
        ? 'ready'
        : waConnected || reminderPhoneSet
          ? 'partial'
          : 'missing',
    summary: waErrored
      ? 'Sebagian gagal diperiksa.'
      : totalBridgeCount === 0
        ? 'Belum ada WA Bridge terdaftar.'
        : `${connectedBridgeCount}/${totalBridgeCount} bridge terhubung.`,
    href: '/admin/wa-bridge',
    actionLabel: 'Atur',
    subItems: waSubItems,
  };

  const loyaltyErrored =
    hasError(memberTiersRes) || hasError(loyaltySettingsRes) || hasError(pointRewardsRes);
  const tiersReady = memberTiersRes.count >= 1;
  const settingsReady = Boolean(loyaltySettingsRes.row);
  const rewardsReady = pointRewardsRes.count >= 1;
  const loyaltySubItems: OnboardingSubItem[] = [
    {
      key: 'member_tiers',
      label: 'Tier Member',
      ready: !memberTiersRes.error && tiersReady,
      detail: memberTiersRes.error ? 'Gagal diperiksa' : `${memberTiersRes.count} tier`,
      href: '/members/tiers',
      actionLabel: 'Atur Tier',
    },
    {
      key: 'loyalty_settings',
      label: 'Pengaturan Loyalty Default',
      ready: !loyaltySettingsRes.error && settingsReady,
      detail: loyaltySettingsRes.error
        ? 'Gagal diperiksa'
        : settingsReady
          ? 'Tersedia'
          : 'Belum ada baris default',
    },
    {
      key: 'point_rewards',
      label: 'Katalog Hadiah Poin',
      ready: !pointRewardsRes.error && rewardsReady,
      detail: pointRewardsRes.error ? 'Gagal diperiksa' : `${pointRewardsRes.count} hadiah aktif`,
    },
  ];
  const loyaltyReadyCount = [tiersReady, settingsReady, rewardsReady].filter(Boolean).length;
  const loyaltyItem: OnboardingCheckItem = {
    id: 'loyalty',
    tier: 'optional',
    title: 'Member & Loyalty',
    description: 'Prasyarat fitur keanggotaan dan katalog reward aplikasi Kawan Bagus.',
    status: loyaltyErrored
      ? 'error'
      : loyaltyReadyCount === 3
        ? 'ready'
        : loyaltyReadyCount > 0
          ? 'partial'
          : 'missing',
    summary: loyaltyErrored
      ? 'Sebagian gagal diperiksa.'
      : `${loyaltyReadyCount}/3 komponen loyalty siap.`,
    href: '/loyalty',
    actionLabel: 'Atur',
    subItems: loyaltySubItems,
  };

  const items: OnboardingCheckItem[] = [
    adminUsernameItem,
    defaultGudangItem,
    kategoriItem,
    supplierItem,
    lokasiKerjaItem,
    userDefaultGudangItem,
    karyawanItem,
    openingCapitalItem,
    templatesItem,
    systemConfigItem,
    waBridgeItem,
    loyaltyItem,
  ];

  const required = summarizeByTier(items, 'required');
  const recommended = summarizeByTier(items, 'recommended');
  const optional = summarizeByTier(items, 'optional');

  return {
    checkedAt: new Date().toISOString(),
    summary: {
      requiredCompleted: required.completed,
      requiredTotal: required.total,
      recommendedCompleted: recommended.completed,
      recommendedTotal: recommended.total,
      optionalCompleted: optional.completed,
      optionalTotal: optional.total,
      isReadyForOperations: required.completed === required.total,
    },
    items,
  };
}

export async function GET(request: Request): Promise<Response> {
  const { error: authError } = await verifyAdmin(request);
  if (authError) return authError;

  try {
    const supabase = createAdminClient();
    const payload = await buildOnboardingPayload(supabase);
    return NextResponse.json(
      { data: payload },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('[admin/onboarding-status] Gagal memeriksa status onboarding:', err);
    return NextResponse.json(
      { error: 'Gagal memeriksa status setup awal.' },
      { status: 500 },
    );
  }
}
