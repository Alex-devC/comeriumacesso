import { test, expect } from '@playwright/test';

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 740 }]) {
  test(`login responsivo e acessível em ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    // Only browser tests intercept health. Production always consults the API.
    await page.route('**/api/health**', route => route.fulfill({ json: { status: route.request().url().endsWith('/ready') ? 'ready' : 'ok' } }));
    await page.route('**/api/auth/login', route => route.fulfill({ status: 401, json: {} }));
    await page.goto('/');
    await expect(page.getByText('API conectada', { exact: true })).toBeVisible();
    await expect(page.getByText('Banco disponível', { exact: true })).toBeVisible();
    const logo = page.getByRole('img', { name: 'Logo oficial COMERIUM ACESSO' });
    await expect(logo).toBeVisible();
    expect(await logo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Acessar o sistema' }).click();
    await expect(page.getByLabel('Nome de usuário')).toBeFocused();
    await page.getByLabel('Nome de usuário').fill('operador.teste');
    await page.getByLabel('Senha', { exact: true }).fill('valor-apenas-de-teste');
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Acessar o sistema' }).click();
    await expect(page.getByRole('alert')).toContainText('Usuário ou senha inválidos, ou acesso inativo.');
    await expect(page).toHaveURL(/\/#\/login$/);
    await page.getByRole('button', { name: 'Ativar tema claro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.screenshot({ path: `test-results/login-${viewport.width}-light.png`, fullPage: true });
    await page.getByRole('button', { name: 'Ativar tema escuro' }).click();
    await page.screenshot({ path: `test-results/login-${viewport.width}-dark.png`, fullPage: true });
  });
}

test('consultas reais através do proxy Vite preservam os estados observados na API', async ({ page, request }) => {
  // Deliberately no route mocks: compares the real API to the rendered client.
  const health = await request.get('/api/health');
  const ready = await request.get('/api/health/ready');
  await page.goto('/');
  const liveBody: unknown = await health.json().catch(() => null);
  const readyBody: unknown = await ready.json().catch(() => null);
  const live = health.status() === 200 && typeof liveBody === 'object' && liveBody !== null && 'status' in liveBody && liveBody.status === 'ok';
  const db = ready.status() === 200 && typeof readyBody === 'object' && readyBody !== null && 'status' in readyBody && readyBody.status === 'ready';
  const dbUnavailable = ready.status() === 503 && typeof readyBody === 'object' && readyBody !== null && 'message' in readyBody && readyBody.message === 'Aplicação não está pronta: banco de dados indisponível.';
  await expect(page.getByText(live ? 'API conectada' : 'API indisponível', { exact: true })).toBeVisible();
  await expect(page.getByText(db ? 'Banco disponível' : dbUnavailable ? 'Banco indisponível' : 'Banco não verificado', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/login-real-api.png', fullPage: true });
});
