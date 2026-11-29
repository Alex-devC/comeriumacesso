export function readApiBaseUrl(value: string | undefined): string {
  const base = (value?.trim() || '/api').replace(/\/+$/, '');
  if (/^\/[\w/-]+$/.test(base)) return base;
  try {
    const url = new URL(base);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) return base;
  } catch { /* Report only the setting name, never its value. */ }
  throw new Error('VITE_API_BASE_URL deve ser um prefixo como /api ou uma URL HTTP(S) sem credenciais.');
}

export function readInterval(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Intervalo de conectividade inválido: use um inteiro entre ${min} e ${max} ms.`);
  }
  return parsed;
}
