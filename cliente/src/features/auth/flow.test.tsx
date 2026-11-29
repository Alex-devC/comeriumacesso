import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../App';
function api(firstAccess = false) {
  let changed = false;
  const user = { id: 'user', full_name: 'Administrador teste', username: 'teste', status: 'active', is_platform_admin: true };
  const fetcher = vi.fn(async (url: string) => {
    let body: unknown = { status: url.endsWith('/ready') ? 'ready' : 'ok' };
    if (url.endsWith('/auth/login')) body = { access_token: 'test-token', token_type: 'Bearer', expires_in: 900, must_change_password: firstAccess && !changed };
    if (url.endsWith('/auth/me')) body = { ...user, must_change_password: firstAccess && !changed };
    if (url.endsWith('/auth/password')) { changed = true; body = { changed: true, reauthenticate: true }; }
    return new Response(url.endsWith('/logout') ? null : JSON.stringify(body), { status: url.endsWith('/logout') ? 204 : 200 });
  });
  vi.stubGlobal('fetch', fetcher); return fetcher;
}
async function login() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Nome de usuário'), 'teste');
  await user.type(screen.getByLabelText('Senha', { exact: true }), 'fixture-temporary');
  await user.click(screen.getByRole('button', { name: 'Acessar o sistema' }));
  return user;
}
it('protege rota sem sessão e autentica administrador sem contexto artificial', async () => {
  api(); window.location.hash = '#/inicio'; render(<App />);
  expect(window.location.hash).toBe('#/login');
  const user = await login();
  expect(await screen.findByRole('heading', { name: 'Visão geral' })).toBeVisible();
  expect(screen.getByText('Administrador da plataforma')).toBeVisible();
  expect(screen.queryByLabelText('Menu lateral')).not.toBeInTheDocument();
  expect(screen.getByRole('toolbar', { name: 'Comandos do início' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Sair' }));
  expect(await screen.findByRole('heading', { name: 'Acessar o sistema' })).toBeVisible();
});
it('impede desvio de primeiro acesso, valida confirmação e reautentica após a troca', async () => {
  const fetcher = api(true); render(<App />); const user = await login();
  expect(await screen.findByRole('heading', { name: 'Defina uma nova senha' })).toBeVisible();
  window.location.hash = '#/inicio'; fireEvent(window, new Event('hashchange'));
  expect(window.location.hash).toBe('#/primeiro-acesso');
  expect(screen.queryByRole('heading', { name: 'Visão geral' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Confirmar nova senha' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Confira os requisitos');
  await user.type(screen.getByLabelText('Nova senha', { exact: true }), 'fixture-new-password');
  await user.type(screen.getByLabelText('Confirmar nova senha'), 'fixture-new-password');
  await user.click(screen.getByRole('button', { name: 'Mostrar senhas' }));
  expect(screen.getByLabelText('Confirmar nova senha')).toHaveAttribute('type', 'text');
  await user.click(screen.getByRole('button', { name: 'Confirmar nova senha' }));
  expect(await screen.findByRole('heading', { name: 'Visão geral' })).toBeVisible();
  await waitFor(() => expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/auth/login'))).toHaveLength(2));
  expect(Object.keys(localStorage)).toEqual(['comerium.theme']); expect(sessionStorage.length).toBe(0);
});
it('trata servidor indisponível no envio sem liberar acesso', async () => {
  api(); render(<App />); await screen.findByText('API conectada');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  await login(); expect(await screen.findByRole('alert')).toHaveTextContent('conectar ao servidor');
  expect(screen.queryByRole('heading', { name: 'Visão geral' })).not.toBeInTheDocument();
});
