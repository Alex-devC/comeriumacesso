import { authMessage, changePassword, signIn, signOut } from './auth.service';
import { HttpError } from '../../services/http';
const user = { id: 'id', full_name: 'Teste', username: 'teste', status: 'active', must_change_password: true, is_platform_admin: true };
const response = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
it('usa contratos reais, guarda somente em memória e retém a senha apenas no primeiro acesso', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(response({ access_token: 'test-token', token_type: 'Bearer', expires_in: 900, must_change_password: true })).mockResolvedValueOnce(response(user));
  vi.stubGlobal('fetch', fetcher);
  const result = await signIn({ username: 'teste', password: 'temporary-fixture' });
  expect(result.temporaryPassword).toBe('temporary-fixture');
  expect(fetcher.mock.calls[1]?.[1].headers.Authorization).toBe('Bearer test-token');
  expect(localStorage.length).toBe(0); expect(sessionStorage.length).toBe(0);
});
it('não retém a senha na sessão normal', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ access_token: 'test-token', token_type: 'Bearer', expires_in: 900, must_change_password: false })).mockResolvedValueOnce(response({ ...user, must_change_password: false })));
  expect((await signIn({ username: 'teste', password: 'normal-fixture' })).temporaryPassword).toBeUndefined();
});
it('recusa resposta de autenticação incompatível', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ token: 'wrong-contract' })));
  await expect(signIn({ username: 'teste', password: 'fixture' })).rejects.toBeInstanceOf(HttpError);
});
it('revoga o token emitido se a identidade não puder ser confirmada', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(response({ access_token: 'test-token', token_type: 'Bearer', expires_in: 900, must_change_password: false })).mockResolvedValueOnce(response({})).mockResolvedValueOnce(response(null, 204));
  vi.stubGlobal('fetch', fetcher);
  await expect(signIn({ username: 'teste', password: 'fixture' })).rejects.toBeInstanceOf(HttpError);
  expect(fetcher.mock.calls[2]?.[0]).toContain('/auth/logout');
});
it('envia senha atual e nova para o contrato de troca e aceita logout sem corpo', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(response({ changed: true, reauthenticate: true })).mockResolvedValueOnce(response(null, 204));
  vi.stubGlobal('fetch', fetcher);
  await changePassword({ token: 'test-token', user: user as never, expiresAt: 0, temporaryPassword: 'fixture-current' }, 'fixture-new');
  expect(JSON.parse(fetcher.mock.calls[0]?.[1].body as string)).toEqual({ current_password: 'fixture-current', new_password: 'fixture-new' });
  await expect(signOut('test-token')).resolves.toBeUndefined();
});
it.each([401, 403, 429, 400, 500, 503])('sanitiza erro HTTP %i', status => {
  expect(authMessage(new HttpError('http', status, { message: 'SQL internal secret' }))).not.toContain('SQL');
});
it('comunica indisponibilidade de rede ou do serviço de autenticação', () => {
  expect(authMessage(new HttpError('network'))).toContain('conectar ao servidor');
  expect(authMessage(new HttpError('http', 404))).toContain('autenticação não está disponível neste servidor');
  expect(authMessage(new HttpError('http', 405))).toContain('autenticação não está disponível neste servidor');
});
it('informa segundos restantes de bloqueio sem refletir mensagens internas', () => {
  expect(authMessage(new HttpError('http', 429, { retryAfterSeconds: 42, message: 'internal' }))).toBe('Muitas tentativas. Tente novamente em 42 segundos.');
  expect(authMessage(new HttpError('http', 429, { retryAfterSeconds: -1 }))).toContain('Aguarde');
});
