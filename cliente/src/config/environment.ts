import { readApiBaseUrl, readInterval } from './settings';

export const environment = Object.freeze({
  apiBaseUrl: readApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  healthPollIntervalMs: readInterval(import.meta.env.VITE_HEALTH_POLL_INTERVAL_MS, 30_000, 15_000, 300_000),
  httpTimeoutMs: readInterval(import.meta.env.VITE_HTTP_TIMEOUT_MS, 5_000, 500, 15_000),
});
