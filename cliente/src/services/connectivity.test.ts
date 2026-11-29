import { checkConnectivity } from './connectivity';
import { HttpError, requestJson } from './http';
import { environment } from '../config/environment';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('Conectividade HTTP real (transporte substituído somente nos testes)', () => {
  it('consulta os dois endpoints corretos, sem cache nem credenciais', async () => {
    const fetchMock = vi.fn(async (url: string) => json({ status: url.endsWith('/ready') ? 'ready' : 'ok' }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await checkConnectivity();
    expect(fetchMock).toHaveBeenCalledWith(`${environment.apiBaseUrl}/health`, expect.objectContaining({ cache: 'no-store', credentials: 'omit', redirect: 'error', signal: expect.any(AbortSignal) }));
    expect(fetchMock).toHaveBeenCalledWith(`${environment.apiBaseUrl}/health/ready`, expect.any(Object));
    expect(result.api.state).toBe('available');
    expect(result.database.state).toBe('available');
    expect(result.checkedAt).toBeInstanceOf(Date);
  });

  it('reconhece somente o 503 explícito da API como banco indisponível', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/ready')
      ? json({ statusCode: 503, message: 'Aplicação não está pronta: banco de dados indisponível.' }, 503)
      : json({ status: 'ok' })));
    const result = await checkConnectivity();
    expect(result.api.state).toBe('available');
    expect(result.database).toEqual({ state: 'unavailable', reason: 'database-unavailable' });
  });

  it.each([401, 404, 500, 502, 503])('não interpreta HTTP %s genérico como disponibilidade do banco', async status => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ message: 'Unexpected error' }, status)));
    const result = await checkConnectivity();
    expect(result.api.state).toBe('unavailable');
    expect(result.database.state).toBe('unknown');
  });

  it.each([{ status: 'ok' }, { status: 'unknown' }, {}, null])('não confirma readiness com corpo inesperado %j', async body => {
    vi.stubGlobal('fetch', vi.fn(async () => json(body)));
    expect((await checkConnectivity()).database).toEqual({ state: 'unknown', reason: 'invalid-response' });
  });

  it('rejeita HTML, respostas sem corpo e códigos de sucesso inesperados', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('<html>Fallback</html>'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ status: 'ok' }, 201)));
    await expect(requestJson('/health')).rejects.toMatchObject({ kind: 'invalid-response' });
    await expect(requestJson('/health')).rejects.toMatchObject({ kind: 'invalid-response' });
    await expect(requestJson('/health')).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('trata falha de rede sem expor mensagens internas', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('internal sensitive diagnostic')));
    const result = await checkConnectivity();
    expect(result.api).toEqual({ state: 'unavailable', reason: 'network' });
    expect(result.database).toEqual({ state: 'unknown', reason: 'network' });
    expect(JSON.stringify(result)).not.toContain('sensitive');
  });

  it('limita requisições pendentes por timeout e aborta o transporte', async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
      signals.push(init.signal as AbortSignal);
      return new Promise<Response>(() => {});
    }));
    const resultPromise = checkConnectivity();
    await vi.advanceTimersByTimeAsync(environment.httpTimeoutMs);
    const result = await resultPromise;
    expect(result.api).toEqual({ state: 'unavailable', reason: 'timeout' });
    expect(result.database).toEqual({ state: 'unknown', reason: 'timeout' });
    expect(signals.every(signal => signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('aplica timeout também durante a leitura do corpo', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => new Promise(() => {}) }));
    const result = requestJson('/health').catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(environment.httpTimeoutMs);
    expect(await result).toBeInstanceOf(HttpError);
    expect(await result).toMatchObject({ kind: 'timeout' });
  });

  it('distingue cancelamento de timeout e limpa recursos', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const controller = new AbortController();
    const result = checkConnectivity(controller.signal).catch((error: unknown) => error);
    controller.abort();
    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(vi.getTimerCount()).toBe(0);
  });
});
