import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';
import { randomBytes } from 'node:crypto';

@Injectable()
export class PasswordService {
  private dummy?: Promise<string>;
  hash(password: string): Promise<string> {
    return hash(password, { type: argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
  }
  async matches(encoded: string | undefined, password: string): Promise<boolean> {
    this.dummy ??= this.hash(randomBytes(32).toString('base64url'));
    const candidate = encoded ?? (await this.dummy);
    try {
      return (await verify(candidate, password)) && encoded !== undefined;
    } catch {
      return false;
    }
  }
}
