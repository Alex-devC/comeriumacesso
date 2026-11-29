import { act, renderHook } from '@testing-library/react';
import { environment } from '../config/environment';
import { useConnectivity } from './useConnectivity';

const settle = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };
describe('Atualização periódica', () => {
  it('repete a consulta no intervalo configurado e cancela ao desmontar', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify({ status: url.endsWith('/ready') ? 'ready' : 'ok' })));
    vi.stubGlobal('fetch', fetchMock);
    const { result, unmount } = renderHook(useConnectivity);
    expect(result.current.api.state).toBe('checking');
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.api.state).toBe('available');
    await act(async () => { await vi.advanceTimersByTimeAsync(environment.healthPollIntervalMs); });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    unmount();
    await vi.advanceTimersByTimeAsync(environment.healthPollIntervalMs * 2);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('não sobrepõe consultas e pausa em aba oculta, retomando ao voltar', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = renderHook(useConnectivity);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { await vi.advanceTimersByTimeAsync(environment.healthPollIntervalMs * 2); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    unmount();
    await settle();
    expect(vi.getTimerCount()).toBe(0);
  });
});
