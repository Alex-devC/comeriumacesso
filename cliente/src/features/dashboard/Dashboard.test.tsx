import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dashboard } from './Dashboard';
import type { Session } from '../auth/auth.service';
import type { Connectivity } from '../../types/connectivity';

const session: Session = { token: 'fixture-only', expiresAt: Date.now() + 900000, user: { id: 'test', full_name: 'Operador de teste', username: 'test', status: 'active', must_change_password: false, is_platform_admin: false } };
const connection: Connectivity = { api: { state: 'available', reason: 'ok' }, database: { state: 'unknown', reason: 'not-ready' }, checkedAt: null };
const defaults = { session, context: null, connection, theme: 'light', toggleTheme: vi.fn(), onLogout: vi.fn(), onRefresh: vi.fn(), loggingOut: false, notice: '' };

it('apresenta operações pendentes e estados vazios sem inventar números ou equipamentos conectados', () => {
  render(<Dashboard {...defaults} />);
  expect(screen.queryByLabelText('Menu lateral')).not.toBeInTheDocument();
  expect(screen.getAllByLabelText('Sem integração').map(el => el.textContent)).toEqual(['—', '—', '—', '—']);
  expect(within(screen.getByRole('toolbar')).getAllByRole('group').map(el => el.getAttribute('aria-label'))).toEqual(['Painel', 'Operações da Portaria', 'Comunicação e Apoio', 'Monitoramento']);
  expect(screen.getByText('Agente: não verificado')).toBeVisible();
  expect(screen.getByText('Banco não verificado')).toBeVisible();
  expect(screen.getByText('Não integrada')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Entregas' })).toBeDisabled();
});

it('mostra contexto autorizado e reflete falha de conexão sem afirmar banco offline', () => {
  render(<Dashboard {...defaults} context={{ company: { id: 'company', display_name: 'Empresa de teste' }, unit: { id: 'unit', company_id: 'company', name: 'Unidade de teste' } }} connection={{ ...connection, api: { state: 'unavailable', reason: 'network' } }} />);
  expect(screen.getByText('Empresa de teste · Unidade de teste')).toBeVisible();
  expect(screen.getByText('Servidor: indisponível')).toBeVisible();
  expect(screen.getByText('Banco não verificado')).toBeVisible();
  expect(screen.getByText('Usuário autenticado')).toBeVisible();
});

it('reutiliza as ações de tema, logout e atualização sem recarregar a página', async () => {
  const onRefresh = vi.fn(), onLogout = vi.fn(), toggleTheme = vi.fn();
  const user = userEvent.setup();
  render(<Dashboard {...defaults} theme="dark" onRefresh={onRefresh} onLogout={onLogout} toggleTheme={toggleTheme} />);
  await user.click(screen.getByRole('button', { name: 'Atualizar' }));
  await user.click(screen.getByRole('button', { name: 'Ativar tema claro' }));
  await user.click(screen.getByRole('button', { name: 'Sair' }));
  expect(onRefresh).toHaveBeenCalledOnce(); expect(toggleTheme).toHaveBeenCalledOnce(); expect(onLogout).toHaveBeenCalledOnce();
});
it('registra F5 na tela ativa e mostra indicação no comando', () => {
  const onRefresh = vi.fn();
  const view = render(<Dashboard {...defaults} onRefresh={onRefresh} />);
  expect(screen.getByRole('button', { name: 'Atualizar' })).toHaveAttribute('aria-keyshortcuts', 'F5');
  fireEvent.keyDown(document, { key: 'F5' }); expect(onRefresh).toHaveBeenCalledOnce();
  view.unmount(); fireEvent.keyDown(document, { key: 'F5' }); expect(onRefresh).toHaveBeenCalledOnce();
});
