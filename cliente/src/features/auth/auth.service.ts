import { HttpError, requestJson } from '../../services/http';

export interface Credentials { username: string; password: string }
export interface User { id: string; full_name: string; username: string; status: 'active'; must_change_password: boolean; is_platform_admin: boolean }
export interface Session { token: string; user: User; expiresAt: number; temporaryPassword?: string }
export interface OrganizationContext { company: { id: string; display_name: string }; unit: { id: string; company_id: string; name: string } }
export interface ContextChoice { id: string; display_name?: string; name?: string }
export interface ContextPage { data: ContextChoice[]; page: number; pageSize: number; hasMore: boolean }
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
function userResponse(v: unknown): User {
  if (!object(v) || typeof v.id !== 'string' || typeof v.full_name !== 'string' || typeof v.username !== 'string' || v.status !== 'active' || typeof v.must_change_password !== 'boolean' || typeof v.is_platform_admin !== 'boolean') throw new HttpError('invalid-response');
  return { id: v.id, full_name: v.full_name, username: v.username, status: v.status, must_change_password: v.must_change_password, is_platform_admin: v.is_platform_admin };
}
export async function signIn(credentials: Credentials): Promise<Session> {
  const started = Date.now();
  const body = await requestJson('/auth/login', undefined, { method: 'POST', body: credentials });
  if (!object(body) || typeof body.access_token !== 'string' || !body.access_token || body.token_type !== 'Bearer' || typeof body.expires_in !== 'number' || body.expires_in <= 0 || typeof body.must_change_password !== 'boolean') throw new HttpError('invalid-response');
  const token = body.access_token;
  try {
    const user = await currentUser(token);
    return { token, user, expiresAt: started + body.expires_in * 1000, ...(user.must_change_password ? { temporaryPassword: credentials.password } : {}) };
  } catch (error) { await signOut(token).catch(() => {}); throw error; }
}
export async function currentUser(token: string, context?: OrganizationContext) {
  return userResponse(await requestJson('/auth/me', undefined, { token, companyId: context?.company.id, unitId: context?.unit.id }));
}
export async function changePassword(session: Session, newPassword: string): Promise<void> {
  const body = await requestJson('/auth/password', undefined, { method: 'POST', token: session.token, body: { current_password: session.temporaryPassword, new_password: newPassword } });
  if (!object(body) || body.changed !== true || body.reauthenticate !== true) throw new HttpError('invalid-response');
}
export async function signOut(token: string) {
  await requestJson('/auth/logout', undefined, { method: 'POST', token, noContent: true });
}
export async function contexts(token: string, page = 1, companyId?: string, signal?: AbortSignal): Promise<ContextPage> {
  const query = new URLSearchParams({ page: String(page), pageSize: '100', ...(companyId ? { company_id: companyId } : {}) });
  const body = await requestJson(`/auth/contexts?${query}`, signal, { token });
  if (!object(body) || !Array.isArray(body.data) || typeof body.hasMore !== 'boolean' || typeof body.page !== 'number' || typeof body.pageSize !== 'number' || !body.data.every(v => object(v) && typeof v.id === 'string' && typeof (companyId ? v.name : v.display_name) === 'string')) throw new HttpError('invalid-response');
  return body as unknown as ContextPage;
}
export async function selectContext(token: string, companyId: string, unitId: string): Promise<OrganizationContext> {
  const body = await requestJson('/auth/context', undefined, { method: 'POST', token, body: { company_id: companyId, unit_id: unitId } });
  if (!object(body) || !object(body.company) || !object(body.unit) || body.company.id !== companyId || body.unit.id !== unitId || body.unit.company_id !== companyId || typeof body.company.display_name !== 'string' || typeof body.unit.name !== 'string') throw new HttpError('invalid-response');
  return body as unknown as OrganizationContext;
}
export function authMessage(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 401) return 'Usuário ou senha inválidos, ou acesso inativo. Verifique suas credenciais.';
    if (error.status === 403) return 'Acesso não permitido. Verifique seu contexto com o administrador.';
    if (error.status === 429) {
      const seconds = object(error.body) ? error.body.retryAfterSeconds : undefined;
      return typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 3600
        ? `Muitas tentativas. Tente novamente em ${seconds} segundos.`
        : 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
    }
    if (error.status === 400) return 'Verifique os dados informados e tente novamente.';
    if (error.status === 404 || error.status === 405) return 'O serviço de autenticação não está disponível neste servidor. Consulte o administrador.';
    if (error.kind === 'network' || error.kind === 'timeout' || (error.status && error.status >= 500)) return 'Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.';
  }
  return 'Não foi possível concluir a solicitação. Tente novamente.';
}
