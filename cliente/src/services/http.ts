import { environment } from '../config/environment';

export class HttpError extends Error {
  constructor(
    public readonly kind: 'timeout' | 'network' | 'http' | 'invalid-response',
    public readonly status?: number,
    public readonly body?: unknown,
  ) {
    super(`Falha de comunicação: ${kind}`);
    this.name = 'HttpError';
  }
}

export async function requestJson(path: string, signal?: AbortSignal, options: { method?: 'GET' | 'POST'; body?: unknown; token?: string; companyId?: string; unitId?: string; noContent?: boolean } = {}): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => {
        controller.abort();
        reject(new DOMException('Requisição cancelada', 'AbortError'));
      };
      if (signal?.aborted) onAbort();
      else signal?.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        controller.abort();
        reject(new HttpError('timeout'));
      }, environment.httpTimeoutMs);
    });
    const request = async () => {
      const response = await fetch(`${environment.apiBaseUrl}${path}`, {
        signal: controller.signal,
        method: options.method ?? 'GET',
        headers: { Accept: 'application/json', ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}), ...(options.companyId ? { 'X-Company-Id': options.companyId } : {}), ...(options.unitId ? { 'X-Unit-Id': options.unitId } : {}) },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      });
      if (response.status === 204) { if (options.noContent) return undefined; throw new HttpError('invalid-response', 204); }
      let body: unknown;
      try { body = await response.json(); }
      catch {
        if (response.ok) throw new HttpError('invalid-response', response.status);
      }
      if (!response.ok) throw new HttpError('http', response.status, body);
      if (response.status !== 200) throw new HttpError('invalid-response', response.status);
      return body;
    };
    return await Promise.race([cancelled, request()]);
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Requisição cancelada', 'AbortError');
    if (error instanceof HttpError) throw error;
    // fetch may reject on abort before the timeout rejection settles.
    if (controller.signal.aborted) throw new HttpError('timeout');
    throw new HttpError('network');
  } finally {
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
  }
}
