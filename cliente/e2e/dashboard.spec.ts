import { test, expect, type Page } from '@playwright/test';

// HTTP fixtures exist only in this suite. No operational user or database is changed.
async function fixtureApi(page: Page) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/logout')) return route.fulfill({ status: 204 });
    const json = path.endsWith('/auth/login')
      ? { access_token: 'visual-test-token', token_type: 'Bearer', expires_in: 900, must_change_password: false }
      : path.endsWith('/auth/me')
        ? { id: 'visual-test', full_name: 'Operador de teste visual', username: 'visual.test', status: 'active', must_change_password: false, is_platform_admin: true }
        : { status: path.endsWith('/ready') ? 'ready' : 'ok' };
    return route.fulfill({ json });
  });
}

async function login(page: Page) {
  await page.getByLabel('Nome de usuário').fill('visual.test');
  await page.getByLabel('Senha', { exact: true }).fill('fixture-only');
  await page.getByRole('button', { name: 'Acessar o sistema' }).click();
  await expect(page.getByRole('toolbar', { name: 'Comandos do início' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function structure(page: Page) {
  return page.locator('.system-shell').evaluate(shell => ({
    tree: [...shell.querySelectorAll('*')].map(el => [el.tagName, el.getAttribute('class'), el.getAttribute('role')]),
    boxes: ['.system-titlebar', '.ribbon-tabs', '.ribbon-commands', '.identity-bar', '.workspace', '.activity-panel', '.metrics', '.module-grid', '.lower-panels', '.system-footer'].map(selector => {
      const rect = shell.querySelector(selector)!.getBoundingClientRect();
      return [selector, rect.x, rect.y, rect.width, rect.height];
    }),
  }));
}

async function frameFits(page: Page) {
  expect(await page.evaluate(() => ({
    horizontal: document.documentElement.scrollWidth <= innerWidth,
    vertical: document.documentElement.scrollHeight <= innerHeight,
    footer: document.querySelector('footer')!.getBoundingClientRect().bottom <= innerHeight,
  }))).toEqual({ horizontal: true, vertical: true, footer: true });
  await expect(page.locator('.system-footer')).toBeInViewport();
}

for (const viewport of [
  { width: 1920, height: 1080 }, { width: 1440, height: 900 },
  { width: 1366, height: 768 }, { width: 1024, height: 768 },
  { width: 768, height: 1024 }, { width: 390, height: 844 },
]) test(`estrutura, temas, novo acesso e rodapé em ${viewport.width}x${viewport.height}`, async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize(viewport);
  await page.addInitScript(() => { if (!localStorage.getItem('comerium.theme')) localStorage.setItem('comerium.theme', 'light'); });
  await fixtureApi(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await login(page);
  await expect(page.getByLabel('Menu lateral')).toHaveCount(0);
  await expect(page.locator('.metric-card')).toHaveCount(4);
  await expect(page.locator('.module-card')).toHaveCount(6);
  await expect(page.getByLabel('Sem integração')).toHaveText(['—', '—', '—', '—']);
  await expect(page.getByText('Agente: não verificado', { exact: true })).toBeVisible();
  if (viewport.width >= 768) {
    const recent = (await page.locator('.activity-panel').boundingBox())!;
    const metrics = (await page.locator('.metrics').boundingBox())!;
    expect(recent.x + recent.width).toBeLessThan(metrics.x);
    expect(recent.y).toBe(metrics.y);
  }
  await frameFits(page);
  const light = await structure(page);
  await page.screenshot({ path: `test-results/etapa06-${viewport.width}x${viewport.height}-light.png` });
  await page.getByRole('button', { name: 'Ativar tema escuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await structure(page)).toEqual(light);
  await frameFits(page);
  await page.screenshot({ path: `test-results/etapa06-${viewport.width}x${viewport.height}-dark.png` });
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Acessar o sistema' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Ativar tema claro' }).click();
  await page.getByRole('button', { name: 'Ativar tema escuro' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await login(page);
  expect(await structure(page)).toEqual(light);
  await page.getByRole('button', { name: 'Ativar tema claro' }).click();
  expect(await structure(page)).toEqual(light);
  await frameFits(page);
  await page.getByRole('button', { name: 'Câmera da Cancela', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Câmera ainda não disponível' })).toBeInViewport();
  await page.getByRole('heading', { name: 'Atalhos personalizados' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', { name: 'Atalhos personalizados' })).toBeInViewport();
  await frameFits(page);
  await page.screenshot({ path: `test-results/etapa06-${viewport.width}x${viewport.height}-lower.png` });
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['comerium.theme']);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  expect(errors).toEqual([]);
});

test('Atualizar consulta a saúde real pelo transporte existente sem perder a sessão', async ({ page }) => {
  await fixtureApi(page);
  await page.goto('/');
  await login(page);
  await page.route('**/api/health', route => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/api/health/ready', route => route.fulfill({ status: 503, json: { message: 'Aplicação não está pronta: banco de dados indisponível.' } }));
  const ready = page.waitForResponse('**/api/health/ready');
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await ready;
  await expect(page.getByText('Banco indisponível', { exact: true })).toBeVisible();
  await expect(page.getByText('Servidor: conectado', { exact: true })).toBeVisible();
  await expect(page.getByRole('toolbar')).toBeVisible();
  await expect(page).toHaveURL(/#\/inicio$/);
});
