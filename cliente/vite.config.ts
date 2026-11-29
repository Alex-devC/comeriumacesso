import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { configDefaults } from 'vitest/config';
import { readApiBaseUrl } from './src/config/settings.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = readApiBaseUrl(env.VITE_API_BASE_URL);
  const target = env.API_PROXY_TARGET || 'http://127.0.0.1:3000';
  const targetUrl = new URL(target);
  if (!['http:', 'https:'].includes(targetUrl.protocol) || targetUrl.username || targetUrl.password) {
    throw new Error('API_PROXY_TARGET deve ser uma URL HTTP(S) sem credenciais.');
  }
  const proxy = base.startsWith('/') ? {
    [`^${base}/(?:health(?:/ready)?|auth/(?:login|me|password|logout|contexts|context|permissions))(?:\\?.*)?$`]: {
      target,
      changeOrigin: true,
      rewrite: (path: string) => path.slice(base.length),
      timeout: 7000,
      proxyTimeout: 6000,
    },
  } : undefined;
  return {
    plugins: [react()],
    server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      exclude: [...configDefaults.exclude, 'e2e/**'],
      clearMocks: true,
      restoreMocks: true,
    },
  };
});
