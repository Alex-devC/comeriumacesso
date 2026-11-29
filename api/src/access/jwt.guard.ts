import {
  CanActivate,
  ForbiddenException,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { AccessService } from './access.service';
import { parse, uuid } from './dto';
import type { Principal } from './model';

export type AuthenticatedRequest = Request & { principal: Principal };
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().principal,
);
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly access: AccessService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.authorization;
    if (!header || header.length > 4096 || !/^Bearer [A-Za-z0-9_.-]+$/.test(header))
      throw new UnauthorizedException();
    req.principal = await this.auth.authenticate(header.slice(7));
    if (
      req.principal.user.must_change_password &&
      !['/auth/me', '/auth/password', '/auth/logout'].includes(req.path)
    )
      throw new ForbiddenException('Alteracao de senha obrigatoria.');
    const company = req.headers['x-company-id'];
    const unit = req.headers['x-unit-id'];
    if (company !== undefined || unit !== undefined) {
      const companyId = parse(uuid, company);
      const unitId = unit === undefined ? undefined : parse(uuid, unit);
      if (
        (req.params.companyId && req.params.companyId !== companyId) ||
        (unitId && req.params.unitId && req.params.unitId !== unitId)
      )
        throw new UnauthorizedException();
      await this.access.context(req.principal, companyId, unitId);
    }
    return true;
  }
}

export const CompanyHeader = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    parse(uuid, context.switchToHttp().getRequest<AuthenticatedRequest>().headers['x-company-id']),
);
