import type { Connectivity, ServiceHealth } from '../types/connectivity';
import { HttpError, requestJson } from './http';

function hasStatus(body: unknown, status: string): boolean {
  return typeof body === 'object' && body !== null && 'status' in body && body.status === status;
}

async function probe(kind: 'api' | 'database', signal?: AbortSignal): Promise<ServiceHealth> {
  try {
    const body = await requestJson(kind === 'api' ? '/health' : '/health/ready', signal);
    return hasStatus(body, kind === 'api' ? 'ok' : 'ready')
      ? { state: 'available', reason: 'ok' }
      : { state: kind === 'api' ? 'unavailable' : 'unknown', reason: 'invalid-response' };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof HttpError) {
      // Only the API's explicit database failure establishes database unavailability.
      if (kind === 'database' && error.status === 503 && typeof error.body === 'object' && error.body !== null &&
        'message' in error.body && error.body.message === 'Aplicação não está pronta: banco de dados indisponível.') {
        return { state: 'unavailable', reason: 'database-unavailable' };
      }
      return {
        state: kind === 'api' ? 'unavailable' : 'unknown',
        reason: kind === 'database' && error.status === 503 ? 'not-ready' : error.kind,
      };
    }
    return { state: kind === 'api' ? 'unavailable' : 'unknown', reason: 'network' };
  }
}

export async function checkConnectivity(signal?: AbortSignal): Promise<Connectivity> {
  const [api, database] = await Promise.all([probe('api', signal), probe('database', signal)]);
  return { api, database, checkedAt: new Date() };
}
