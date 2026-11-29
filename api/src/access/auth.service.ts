import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sign, verify } from 'jsonwebtoken';
import type { Environment } from '../config/environment';
import { ACCESS_REPOSITORY, type AccessRepository } from './access.repository';
import { PasswordService } from './password.service';
import type { Principal } from './model';
import { uuid } from './dto';

@Injectable()
export class AuthService {
  constructor(
    @Inject(ACCESS_REPOSITORY) private readonly repo: AccessRepository,
    private readonly passwords: PasswordService,
    private readonly config: ConfigService<Environment, true>,
  ) {}
  private get options() {
    const issuer = this.config.get('JWT_ISSUER', { infer: true });
    const audience = this.config.get('JWT_AUDIENCE', { infer: true });
    return { ...(issuer ? { issuer } : {}), ...(audience ? { audience } : {}) };
  }
  async login(username: string, password: string) {
    const user = await this.repo.userByUsername(username);
    const matches = await this.passwords.matches(user?.password_hash, password);
    if (!matches || !user || user.status !== 'active') throw new UnauthorizedException();
    if (!user.is_platform_admin && !(await this.repo.hasValidAccess(user.id)))
      throw new UnauthorizedException();
    const seconds = this.config.get('JWT_TTL_SECONDS', { infer: true });
    const session = await this.repo.startSession(
      user.id,
      new Date(Date.now() + seconds * 1000),
      user.password_hash,
    );
    if (!session) throw new UnauthorizedException();
    const secret: string = this.config.get('JWT_SECRET', { infer: true });
    const token = sign({}, secret, {
      algorithm: 'HS256',
      subject: user.id,
      jwtid: session.id,
      expiresIn: seconds,
      ...this.options,
    });
    return {
      access_token: token,
      token_type: 'Bearer',
      expires_in: seconds,
      must_change_password: user.must_change_password,
    };
  }
  async authenticate(token: string): Promise<Principal> {
    let subject: string;
    let sessionId: string;
    try {
      const payload = verify(token, this.config.get('JWT_SECRET', { infer: true }), {
        algorithms: ['HS256'],
        ...this.options,
      });
      if (
        typeof payload === 'string' ||
        !uuid.safeParse(payload.sub).success ||
        !uuid.safeParse(payload.jti).success ||
        typeof payload.exp !== 'number'
      )
        throw new Error();
      subject = payload.sub!;
      sessionId = payload.jti!;
    } catch {
      throw new UnauthorizedException();
    }
    const session = await this.repo.session(sessionId);
    if (
      !session ||
      session.user_id !== subject ||
      session.revoked_at ||
      session.expires_at.getTime() <= Date.now()
    )
      throw new UnauthorizedException();
    const user = await this.repo.user(subject);
    if (
      !user ||
      user.status !== 'active' ||
      (!user.is_platform_admin && !(await this.repo.hasValidAccess(user.id)))
    )
      throw new UnauthorizedException();
    return { user, sessionId };
  }
  async changePassword(p: Principal, currentPassword: string, newPassword: string) {
    if (
      currentPassword === newPassword ||
      !(await this.passwords.matches(p.user.password_hash, currentPassword))
    )
      throw new UnauthorizedException();
    if (
      !(await this.repo.changePassword(
        p.user.id,
        p.user.password_hash,
        await this.passwords.hash(newPassword),
      ))
    )
      throw new UnauthorizedException();
    return { changed: true, reauthenticate: true };
  }
  logout(principal: Principal): Promise<void> {
    return this.repo.revokeSession(principal.sessionId);
  }
}
