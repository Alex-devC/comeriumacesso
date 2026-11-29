import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

function mockHealth(ready = true) {
  const fetchMock = vi.fn(async (url: string) => new Response(
    JSON.stringify(url.endsWith('/ready')
      ? ready ? { status: 'ready' } : { statusCode: 503, message: 'Aplicação não está pronta: banco de dados indisponível.' }
      : { status: 'ok' }),
    { status: !ready && url.endsWith('/ready') ? 503 : 200 },
  ));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Tela inicial', () => {
  beforeEach(() => { mockHealth(); });

  it('renderiza identidade local, login e rodapé, sem funcionalidades demonstrativas', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Acessar o sistema' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Logo oficial COMERIUM ACESSO' }).getAttribute('src')).not.toMatch(/^https?:/);
    expect(screen.getByText('Tecnologia, segurança e controle em um só lugar.')).toBeVisible();
    expect(screen.getByText(/Desenvolvido por/)).toHaveTextContent('Desenvolvido por Alex T.I.');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/Windows SSO|Enterprise|Esqueci minha senha|TLS/)).not.toBeInTheDocument();
    await screen.findByText('API conectada');
  });

  it('usa exclusivamente usuário e senha, vazios e com autocomplete apropriado', async () => {
    render(<App />);
    const username = screen.getByLabelText('Nome de usuário');
    const password = screen.getByLabelText('Senha', { exact: true });
    expect(username).toHaveAttribute('type', 'text');
    expect(username).toHaveAttribute('autocomplete', 'username');
    expect(username).toHaveValue('');
    expect(password).toHaveValue('');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    await screen.findByText('Banco disponível');
  });

  it('mostra e oculta a senha por um botão acessível ao teclado', async () => {
    const user = userEvent.setup();
    render(<App />);
    const password = screen.getByLabelText('Senha', { exact: true });
    await user.type(password, 'valor-apenas-de-teste');
    await user.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar senha' })).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Enter}');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveValue('valor-apenas-de-teste');
  });

  it('valida obrigatórios, rejeita usuário só com espaços e foca o primeiro campo inválido', async () => {
    const user = userEvent.setup();
    const fetchMock = mockHealth();
    render(<App />);
    await screen.findByText('API conectada');
    await user.click(screen.getByRole('button', { name: 'Acessar o sistema' }));
    const username = screen.getByLabelText('Nome de usuário');
    expect(screen.getByText('Informe seu nome de usuário.')).toBeVisible();
    expect(screen.getByText('Informe sua senha.')).toBeVisible();
    expect(username).toHaveFocus();
    await user.type(username, '   ');
    await user.click(screen.getByRole('button', { name: 'Acessar o sistema' }));
    expect(username).toHaveAttribute('aria-invalid', 'true');
    await user.clear(username);
    await user.type(username, 'operador.teste');
    await user.click(screen.getByRole('button', { name: 'Acessar o sistema' }));
    expect(screen.getByLabelText('Senha', { exact: true })).toHaveFocus();
    expect(screen.queryByText('Informe seu nome de usuário.')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('alterna claro/escuro e persiste somente a preferência de tema', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.click(screen.getByRole('button', { name: 'Ativar tema escuro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('comerium.theme')).toBe('dark');
    unmount();
    render(<App />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(screen.getByRole('button', { name: 'Ativar tema claro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await screen.findByText('Banco disponível');
  });

  it('recusa credenciais inválidas sem criar sessão ou acessar o dashboard', async () => {
    const user = userEvent.setup();
    const fetchMock = mockHealth();
    fetchMock.mockImplementation(async (url: string) => url.endsWith('/auth/login') ? new Response('{}', { status: 401 }) : new Response(JSON.stringify({ status: url.endsWith('/ready') ? 'ready' : 'ok' })));
    const originalLocation = window.location.href;
    render(<App />);
    await screen.findByText('Banco disponível');
    await user.type(screen.getByLabelText('Nome de usuário'), 'operador.teste');
    await user.type(screen.getByLabelText('Senha', { exact: true }), 'valor-apenas-de-teste');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuário ou senha inválidos, ou acesso inativo.');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(window.location.href).toBe(originalLocation);
    expect(screen.getByLabelText('Senha', { exact: true })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Acessar o sistema' })).toBeEnabled();
    expect(Object.keys(localStorage)).toEqual(['comerium.theme']);
    expect(sessionStorage.length).toBe(0);
    expect(screen.queryByText(/sucesso|dashboard/i)).not.toBeInTheDocument();
  });

  it('exibe API e banco confirmados separadamente', async () => {
    render(<App />);
    expect(await screen.findByText('API conectada')).toBeVisible();
    expect(screen.getByText('Banco disponível')).toBeVisible();
  });

  it('exibe banco indisponível com API conectada', async () => {
    mockHealth(false);
    render(<App />);
    expect(await screen.findByText('API conectada')).toBeVisible();
    expect(screen.getByText('Banco indisponível')).toBeVisible();
  });

  it('exibe falha de comunicação sem inventar o estado do banco', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network failure')));
    render(<App />);
    expect(await screen.findByText('API indisponível')).toBeVisible();
    expect(screen.getByText('Banco não verificado')).toBeVisible();
    await waitFor(() => expect(screen.getAllByText('Falha de comunicação com o serviço.')).toHaveLength(2));
    expect(screen.queryByText('Banco indisponível')).not.toBeInTheDocument();
  });
});
