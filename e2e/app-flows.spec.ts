import { test, expect, type Page } from '@playwright/test';

const TEST_EMAIL = process.env.E2E_TEST_EMAIL?.trim();
const TEST_PASSWORD = process.env.E2E_TEST_PASSWORD?.trim();
const HAS_E2E_CREDENTIALS = Boolean(TEST_EMAIL && TEST_PASSWORD);

const PURCHASING_EMAIL = process.env.E2E_PURCHASING_EMAIL?.trim();
const PURCHASING_PASSWORD = process.env.E2E_PURCHASING_PASSWORD?.trim();
const HAS_PURCHASING_CREDENTIALS = Boolean(PURCHASING_EMAIL && PURCHASING_PASSWORD);

async function loginAs(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('#identifier').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}

test.describe('Authenticated E2E & RBAC flows (Desktop & Mobile)', () => {
  test.skip(
    !HAS_E2E_CREDENTIALS,
    'Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD in .env.test.local to run authenticated E2E flows',
  );

  test('logs in via /login and verifies responsive layout on Desktop vs Mobile', async ({
    page,
    browserName,
  }, testInfo) => {
    expect(browserName).toBe('chromium');

    await loginAs(page, TEST_EMAIL!, TEST_PASSWORD!);
    await expect(page).toHaveURL(/\/dashboard/);

    const isMobileProject = testInfo.project.name === 'chromium-mobile';
    if (isMobileProject) {
      // Mobile bottom nav / menu toggle should be visible instead of expanded desktop sidebar
      const bottomNav = page.locator('nav').last();
      await expect(bottomNav).toBeVisible();
    } else {
      await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    }
  });

  test('allows /inventory and blocks /purchasing UI via RoleGuard for non-purchasing role', async ({
    page,
  }) => {
    await loginAs(page, TEST_EMAIL!, TEST_PASSWORD!);

    await page.goto('/inventory');
    await expect(page).toHaveURL(/\/inventory/);
    await expect(page.getByRole('heading', { name: /Katalog Produk/i })).toBeVisible();

    await page.goto('/purchasing');
    await expect(page).toHaveURL(/\/purchasing/);
    await page.waitForLoadState('networkidle');

    // Non-purchasing role (e.g. kasir + staff_gudang) must not see purchasing nav link or form
    await expect(page.locator('a[href="/purchasing"]')).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: /Transaksi Baru|Revisi Transaksi/i }),
    ).toHaveCount(0);
    await expect(page.getByText(/Belum ada barang/i)).toHaveCount(0);
  });
});

test.describe('Purchasing RBAC positive flows (Desktop & Mobile)', () => {
  test.skip(
    !HAS_PURCHASING_CREDENTIALS,
    'Set E2E_PURCHASING_EMAIL and E2E_PURCHASING_PASSWORD in .env.test.local to run /purchasing RBAC flow',
  );

  test('grants /purchasing access and renders non-destructive cart controls', async ({ page }) => {
    await loginAs(page, PURCHASING_EMAIL!, PURCHASING_PASSWORD!);

    await page.goto('/purchasing');
    await expect(page).toHaveURL(/\/purchasing/);
    await expect(
      page.getByRole('heading', { name: /Transaksi Baru|Revisi Transaksi/i }),
    ).toBeVisible();
    await expect(page.getByText(/Belum ada barang/i).first()).toBeVisible();
  });
});
