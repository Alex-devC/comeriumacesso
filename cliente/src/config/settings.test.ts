import { readApiBaseUrl, readInterval } from './settings';

describe('Configuração centralizada', () => {
  it('normaliza o prefixo e aceita URL HTTP(S) sem credenciais', () => {
    expect(readApiBaseUrl(undefined)).toBe('/api');
    expect(readApiBaseUrl('/gateway/')).toBe('/gateway');
    expect(readApiBaseUrl('https://example.org/api/')).toBe('https://example.org/api');
  });
  it.each(['//example.org', '/', 'javascript:alert(1)', 'https://user:secret@example.org', '/api?key=value'])('rejeita configuração inválida sem expor seu valor', value => {
    expect(() => readApiBaseUrl(value)).toThrow('VITE_API_BASE_URL');
    try { readApiBaseUrl(value); } catch (error) { if (value.length > 1) expect(String(error)).not.toContain(value); }
  });
  it('limita intervalos para evitar excesso de requisições e rejeita valores inválidos', () => {
    expect(readInterval(undefined, 30000, 15000, 300000)).toBe(30000);
    expect(readInterval('60000', 30000, 15000, 300000)).toBe(60000);
    for (const value of ['1', '-1', 'abc', '30000ms', '15000.5', 'Infinity']) {
      expect(() => readInterval(value, 30000, 15000, 300000)).toThrow();
    }
  });
});
