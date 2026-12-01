import { test, expect } from '@playwright/test';

test.describe('Public routes, middleware redirects & API auth guards', () => {
  test('redirects unauthenticated requests on protected routes to /login with safe redirectTo', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?redirectTo=%2Fdashboard/);

    await page.goto('/purchasing');
    await expect(page).toHaveURL(/\/login\?redirectTo=%2Fpurchasing/);
  });

  test('renders /login form validation and password visibility toggle', async ({ page }) => {
    await page.goto('/login');

    const identifierInput = page.locator('#identifier');
    const passwordInput = page.locator('#password');
    await expect(identifierInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'Tampilkan password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');

    await page.getByRole('button', { name: 'Sembunyikan password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    // Fill invalid email format + short password so native HTML5 `required` passes and custom React validation fires
    await identifierInput.fill('bukan-email@invalid');
    await passwordInput.fill('123');
    await page.getByRole('button', { name: 'Masuk' }).click();

    await expect(page.getByText('Format email tidak valid')).toBeVisible();
    await expect(page.getByText('Password minimal 6 karakter')).toBeVisible();
  });

  test('renders /offline fallback page cleanly', async ({ page }) => {
    await page.goto('/offline');
    await expect(page.getByRole('heading', { name: 'Tidak Ada Koneksi' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Coba Lagi' })).toBeVisible();
  });

  test('protects /api/* endpoints with 401 Unauthorized when unauthenticated', async ({
    request,
  }) => {
    const usersRes = await request.post('/api/users', { data: {} });
    expect(usersRes.status()).toBe(401);

    const printRes = await request.post('/api/print', { data: {} });
    expect(printRes.status()).toBe(401);
  });
});
