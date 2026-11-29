import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import type { Environment } from '../config/environment';

export class LoginBlockedException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(`Muitas tentativas. Tente novamente em ${retryAfterSeconds} segundos.`, 429);
  }
}

@Injectable()
export class LoginLimiter {
  private readonly buckets = new Map<string, { count: number; until: number }>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly logger = new Logger('LoginLimiter');
  constructor(private readonly config: ConfigService<Environment, true>) {}
  // Serialize overlapping IP/account attempts through credential verification.
  async run<T>(ip: string, username: string, operation: () => Promise<T>): Promise<T> {
    const hash = (value: string) => createHash('sha256').update(value).digest('hex');
    const keys = [hash(`ip:${ip}`), hash(`user:${username.trim().toLowerCase()}`)];
    const previous = keys.map((key) => this.pending.get(key) ?? Promise.resolve());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = Promise.all(previous).then(() => gate);
    keys.forEach((key) => this.pending.set(key, tail));
    try {
      await Promise.all(previous);
      const now = Date.now();
      for (const [key, bucket] of this.buckets) if (bucket.until <= now) this.buckets.delete(key);
      const limits = [
        this.config.get('AUTH_LOGIN_IP_MAX_ATTEMPTS', { infer: true }),
        this.config.get('AUTH_LOGIN_MAX_ATTEMPTS', { infer: true }),
      ];
      const window = this.config.get('AUTH_LOGIN_WINDOW_SECONDS', { infer: true }) * 1000;
      let until = 0;
      keys.forEach((key, index) => {
        const bucket = this.buckets.get(key);
        if (bucket && bucket.count >= limits[index]!) until = Math.max(until, bucket.until);
      });
      if (keys.some((key) => !this.buckets.has(key)) && this.buckets.size + 2 > 10000)
        until = Math.max(until, ...Array.from(this.buckets.values(), (bucket) => bucket.until));
      if (until > now) {
        this.logger.warn({ event: 'login_blocked', ipHash: keys[0], userHash: keys[1] });
        throw new LoginBlockedException(Math.max(1, Math.ceil((until - now) / 1000)));
      }
      try {
        const result = await operation();
        this.buckets.delete(keys[1]!);
        this.logger.log({ event: 'login_succeeded', ipHash: keys[0], userHash: keys[1] });
        return result;
      } catch (error) {
        if (error instanceof HttpException && [400, 401].includes(error.getStatus())) {
          const failedAt = Date.now();
          keys.forEach((key) => {
            const existing = this.buckets.get(key);
            const bucket =
              existing && existing.until > failedAt
                ? existing
                : { count: 0, until: failedAt + window };
            bucket.count++;
            this.buckets.set(key, bucket);
          });
          this.logger.warn({ event: 'login_failed', ipHash: keys[0], userHash: keys[1] });
        }
        throw error;
      }
    } finally {
      release();
      keys.forEach((key) => {
        if (this.pending.get(key) === tail) this.pending.delete(key);
      });
    }
  }
}
