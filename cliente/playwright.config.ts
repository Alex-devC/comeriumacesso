import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.CLIENT_TEST_URL || 'http://127.0.0.1:5173',
    browserName: 'chromium',
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    colorScheme: 'dark',
    trace: 'off',
  },
  webServer: process.env.CLIENT_TEST_URL ? undefined : {
    command: process.env.CLIENT_TEST_URL ? 'npm run preview -- --port 5174' : 'npm run dev',
    url: process.env.CLIENT_TEST_URL || 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
  },
});
