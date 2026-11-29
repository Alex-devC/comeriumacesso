export type Availability = 'checking' | 'available' | 'unavailable' | 'unknown';
export type HealthReason = 'checking' | 'ok' | 'timeout' | 'network' | 'http' | 'invalid-response' | 'database-unavailable' | 'not-ready';
export interface ServiceHealth {
  state: Availability;
  reason: HealthReason;
}
export interface Connectivity {
  api: ServiceHealth;
  database: ServiceHealth;
  checkedAt: Date | null;
}
