import { test, expect } from '@playwright/test';

// This suite is selected only by the isolated runner, never by credentials in source.
test.describe('API e PostgreSQL reais', () => {
  test.skip(!process.env.CLIENT_TEST_URL, 'Execute api/scripts/test-client.cjs com banco de teste explícito.');
  test.describe.configure({ mode: 'serial' });
  const initial = () => process.env.TEST_INITIAL_PASSWORD!;
  const password = () => process.env.TEST_NEW_PASSWORD!;
  test('credenciais incorretas e usuário inativo não permitem acesso', async ({ page }) => {
    await page.goto('/#/inicio');
    await expect(page).toHaveURL(/#\/login$/);
    for (const username of ['stage05.invalid', 'stage05.inactive']) {
      await page.getByLabel('Nome de usuário').fill(username);
      await page.getByLabel('Senha', { exact: true }).fill(initial());
      await page.getByRole('button', { name: 'Acessar o sistema' }).click();
      await expect(page.getByRole('alert')).toContainText('Usuário ou senha inválidos, ou acesso inativo');
      await expect(page.getByRole('heading', { name: 'Visão geral' })).toHaveCount(0);
    }
  });
  test('primeiro acesso, proteção da navegação, troca, nova sessão e revogação reais', async ({ page, request }) => {
    await page.goto('/');
    await page.getByLabel('Nome de usuário').fill('stage05.test');
    await page.getByLabel('Senha', { exact: true }).fill(initial());
    await page.getByRole('button', { name: 'Acessar o sistema' }).click();
    await expect(page.getByRole('heading', { name: 'Defina uma nova senha' })).toBeVisible();
    await page.evaluate(() => { window.location.hash = '#/inicio'; });
    await expect(page).toHaveURL(/#\/primeiro-acesso$/);
    await page.screenshot({ path: 'test-results/primeiro-acesso.png', fullPage: true });
    await page.getByLabel('Nova senha', { exact: true }).fill(password());
    await page.getByLabel('Confirmar nova senha').fill(password());
    await page.getByRole('button', { name: 'Confirmar nova senha' }).click();
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
    await expect(page.getByText('Administrador da plataforma', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['comerium.theme']);
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
    const old = await request.post('/api/auth/login', { data: { username: 'stage05.test', password: initial() } });
    expect(old.status()).toBe(401);
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Acessar o sistema' })).toBeVisible();
  });
  for (const width of [1440, 768, 390, 320]) test(`dashboard real, tema, Ribbon e responsividade em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 }); await page.goto('/');
    await page.getByLabel('Nome de usuário').fill('stage05.test');
    await page.getByLabel('Senha', { exact: true }).fill(password());
    await page.getByRole('button', { name: 'Acessar o sistema' }).click();
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
    await expect(page.getByText('Banco disponível', { exact: true })).toBeVisible();
    // Real F5 refresh consults API readiness without reloading or losing the JWT.
    await page.getByRole('button', { name: 'Atualizar', exact: true }).focus();
    const readyAgain = page.waitForResponse(response => response.url().endsWith('/api/health/ready') && response.status() === 200);
    await page.keyboard.press('F5'); await readyAgain;
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByLabel('Menu lateral')).toHaveCount(0);
    await expect(page.getByRole('toolbar', { name: 'Comandos do início' })).toBeVisible();
    await page.screenshot({ path: `test-results/dashboard-${width}-dark.png`, fullPage: true });
    await page.getByRole('button', { name: 'Ativar tema claro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.getByRole('region', { name: 'Movimentações Recentes' })).toBeVisible();
    await page.screenshot({ path: `test-results/dashboard-${width}-light.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.reload(); await expect(page).toHaveURL(/#\/login$/);
    await expect(page.getByRole('heading', { name: 'Acessar o sistema' })).toBeVisible();
  });
  test('indisponibilidade da API não cria sessão', async ({ page }) => {
    await page.route('**/api/auth/login', route => route.abort('connectionrefused'));
    await page.goto('/'); await page.getByLabel('Nome de usuário').fill('stage05.test');
    await page.getByLabel('Senha', { exact: true }).fill(password());
    await page.getByRole('button', { name: 'Acessar o sistema' }).click();
    await expect(page.getByRole('alert')).toContainText('conectar ao servidor');
    await expect(page).toHaveURL(/#\/login$/);
  });
  test('usuário comum seleciona apenas contextos reais e a API valida a escolha', async ({ page, request }) => {
    const endpoint = 'http://127.0.0.1:3001';
    const login = await request.post(`${endpoint}/auth/login`, { data: { username: 'stage05.test', password: password() } });
    expect(login.status()).toBe(200);
    const { access_token } = await login.json() as { access_token: string };
    const headers = { Authorization: `Bearer ${access_token}` };
    const companyResponse = await request.post(`${endpoint}/companies`, { headers, data: { legal_name: 'Empresa de teste isolado', display_name: 'Contexto de teste' } });
    expect(companyResponse.status()).toBe(201);
    const company = await companyResponse.json() as { id: string };
    const unitResponse = await request.post(`${endpoint}/companies/${company.id}/units`, { headers, data: { name: 'Unidade de teste' } });
    expect(unitResponse.status()).toBe(201);
    const unit = await unitResponse.json() as { id: string };
    const scope = { ...headers, 'X-Company-Id': company.id };
    const profilesResponse = await request.get(`${endpoint}/profiles`, { headers: scope });
    const profiles = await profilesResponse.json() as { id: string; key: string }[];
    const profile = profiles.find(item => item.key === 'read-only')!;
    expect(profile).toBeTruthy();
    const created = await request.post(`${endpoint}/users`, { headers: scope, data: { full_name: 'Usuário de teste', username: 'stage05.member', password: password(), unit_ids: [unit.id], profile_ids: [profile.id] } });
    expect(created.status()).toBe(201);
    await page.goto('/');
    await page.getByLabel('Nome de usuário').fill('stage05.member');
    await page.getByLabel('Senha', { exact: true }).fill(password());
    await page.getByRole('button', { name: 'Acessar o sistema' }).click();
    await expect(page.getByRole('heading', { name: 'Selecione seu contexto' })).toBeVisible();
    await page.getByLabel('Empresa', { exact: true }).selectOption(company.id);
    await page.getByLabel('Unidade', { exact: true }).selectOption(unit.id);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
    await expect(page.getByText('Contexto de teste · Unidade de teste')).toBeVisible();
    await expect(page.getByText('Administrador da plataforma', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await request.post(`${endpoint}/auth/logout`, { headers });
  });
});
