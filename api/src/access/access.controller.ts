import {
  Body,
  Delete,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AccessService } from './access.service';
import { AuthService } from './auth.service';
import { CompanyHeader, CurrentUser, JwtGuard } from './jwt.guard';
import { LoginLimiter } from './login-limiter';
import * as dto from './dto';
import * as policyDto from '../profiles/dto';
import { AuthorizationService } from '../profiles/authorization.service';
import {
  publicUser,
  type CompanyInput,
  type Page,
  type Principal,
  type UnitInput,
  type UserInput,
  type UserPatch,
} from './model';

const idPipe = new dto.ZodPipe(dto.uuid);
const pagePipe = new dto.ZodPipe(dto.pageQuery);

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly access: AccessService,
    private readonly limiter: LoginLimiter,
    private readonly authorization: AuthorizationService,
  ) {}
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown, @Req() request: Request) {
    // Limit malformed input too, before parsing or doing expensive password work.
    const raw =
      body && typeof body === 'object' && 'username' in body && typeof body.username === 'string'
        ? body.username.slice(0, 128).trim().toLowerCase()
        : '';
    return this.limiter.run(request.ip ?? 'unknown', raw, async () => {
      const input = dto.parse(dto.loginBody, body);
      return this.auth.login(input.username, input.password);
    });
  }
  @Post('password')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  changePassword(
    @CurrentUser() p: Principal,
    @Body(new dto.ZodPipe(dto.passwordChange)) input: z.infer<typeof dto.passwordChange>,
  ) {
    return this.auth.changePassword(p, input.current_password, input.new_password);
  }
  @Get('permissions')
  @UseGuards(JwtGuard)
  permissions(
    @CurrentUser() p: Principal,
    @CompanyHeader() companyId: string,
    @Req() req: Request,
  ) {
    return this.authorization.effective(
      p,
      companyId,
      req.headers['x-unit-id'] as string | undefined,
    );
  }
  @Get('me')
  @UseGuards(JwtGuard)
  me(@CurrentUser() p: Principal) {
    return { ...publicUser(p.user), is_platform_admin: p.user.is_platform_admin };
  }
  @Get('contexts')
  @UseGuards(JwtGuard)
  async contexts(@CurrentUser() p: Principal, @Query() query: unknown) {
    const input = dto.parse(
      dto.pageQuery.extend({
        company_id: dto.uuid.optional(),
        status: z.literal('active').optional(),
      }),
      query,
    );
    const page = { ...input, status: 'active' as const };
    if (input.company_id) {
      return this.access.authorizedUnits(p, input.company_id, page);
    }
    return this.access.companies(p, page, true);
  }
  @Post('context')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  context(
    @CurrentUser() p: Principal,
    @Body(new dto.ZodPipe(dto.contextBody)) input: z.infer<typeof dto.contextBody>,
  ) {
    return this.access.context(p, input.company_id, input.unit_id);
  }
  @Post('logout')
  @HttpCode(204)
  @UseGuards(JwtGuard)
  logout(@CurrentUser() p: Principal) {
    return this.auth.logout(p);
  }
}

@Controller('companies')
@UseGuards(JwtGuard)
export class OrganizationController {
  constructor(private readonly access: AccessService) {}
  @Post()
  create(
    @CurrentUser() p: Principal,
    @Body(new dto.ZodPipe(dto.companyCreate)) input: CompanyInput,
  ) {
    return this.access.createCompany(p, input);
  }
  @Get()
  list(@CurrentUser() p: Principal, @Query(pagePipe) page: Page) {
    return this.access.companies(p, page);
  }
  @Get(':companyId')
  get(@CurrentUser() p: Principal, @Param('companyId', idPipe) companyId: string) {
    return this.access.companyAccess(p, companyId);
  }
  @Patch(':companyId')
  update(
    @CurrentUser() p: Principal,
    @Param('companyId', idPipe) id: string,
    @Body(new dto.ZodPipe(dto.companyPatch)) input: Partial<CompanyInput>,
  ) {
    return this.access.updateCompany(p, id, input);
  }
  @Post(':companyId/units')
  createUnit(
    @CurrentUser() p: Principal,
    @Param('companyId', idPipe) id: string,
    @Body(new dto.ZodPipe(dto.unitCreate)) input: UnitInput,
  ) {
    return this.access.createUnit(p, id, input);
  }
  @Get(':companyId/units')
  units(
    @CurrentUser() p: Principal,
    @Param('companyId', idPipe) id: string,
    @Query(pagePipe) page: Page,
  ) {
    return this.access.units(p, id, page);
  }
  @Get(':companyId/units/:unitId')
  unit(
    @CurrentUser() p: Principal,
    @Param('companyId', idPipe) companyId: string,
    @Param('unitId', idPipe) unitId: string,
  ) {
    return this.access.unitAccess(p, companyId, unitId);
  }
  @Patch(':companyId/units/:unitId')
  updateUnit(
    @CurrentUser() p: Principal,
    @Param('companyId', idPipe) companyId: string,
    @Param('unitId', idPipe) unitId: string,
    @Body(new dto.ZodPipe(dto.unitPatch)) input: Partial<UnitInput>,
  ) {
    return this.access.updateUnit(p, companyId, unitId, input);
  }
}

@Controller('users')
@UseGuards(JwtGuard)
export class UsersController {
  constructor(
    private readonly access: AccessService,
    private readonly authorization: AuthorizationService,
  ) {}
  @Patch(':userId/platform-admin')
  @HttpCode(204)
  async platformAdmin(
    @CurrentUser() p: Principal,
    @Param('userId', idPipe) userId: string,
    @Body(new dto.ZodPipe(z.strictObject({ enabled: z.boolean() }))) input: { enabled: boolean },
  ) {
    this.access.platform(p);
    if (!(await this.authorization.access.user(userId)))
      throw new (await import('@nestjs/common')).NotFoundException();
    await this.authorization.access.setPlatformAdmin(userId, input.enabled);
  }
  @Post()
  create(
    @CurrentUser() p: Principal,
    @CompanyHeader() companyId: string,
    @Body(new dto.ZodPipe(dto.userCreate)) input: UserInput,
  ) {
    return this.access.createUser(p, companyId, input);
  }
  @Get()
  list(
    @CurrentUser() p: Principal,
    @CompanyHeader() companyId: string,
    @Query(pagePipe) page: Page,
  ) {
    return this.access.users(p, companyId, page);
  }
  @Get(':userId')
  async get(
    @CurrentUser() p: Principal,
    @CompanyHeader() companyId: string,
    @Param('userId', idPipe) userId: string,
  ) {
    return publicUser(await this.access.target(p, companyId, userId));
  }
  @Patch(':userId')
  update(
    @CurrentUser() p: Principal,
    @CompanyHeader() companyId: string,
    @Param('userId', idPipe) userId: string,
    @Body(new dto.ZodPipe(dto.userPatch)) input: UserPatch,
  ) {
    return this.access.updateUser(p, companyId, userId, input);
  }
  @Patch(':userId/status')
  status(
    @CurrentUser() p: Principal,
    @CompanyHeader() companyId: string,
    @Param('userId', idPipe) userId: string,
    @Body(new dto.ZodPipe(dto.statusBody)) input: z.infer<typeof dto.statusBody>,
  ) {
    return this.access.updateUser(p, companyId, userId, input);
  }
  @Post(':userId/companies/:companyId')
  @HttpCode(204)
  linkCompany(
    @CurrentUser() p: Principal,
    @Param('userId', idPipe) userId: string,
    @Param('companyId', idPipe) companyId: string,
    @Body(new dto.ZodPipe(dto.companyLink)) input: z.infer<typeof dto.companyLink>,
  ) {
    return this.access.linkCompany(p, companyId, userId, input.role);
  }
  @Post(':userId/companies/:companyId/units')
  @HttpCode(204)
  linkUnit(
    @CurrentUser() p: Principal,
    @Param('userId', idPipe) userId: string,
    @Param('companyId', idPipe) companyId: string,
    @Body(new dto.ZodPipe(dto.unitLink)) input: z.infer<typeof dto.unitLink>,
  ) {
    return this.access.linkUnit(p, companyId, userId, input.unit_id);
  }
  @Post(':userId/companies/:companyId/bindings')
  @HttpCode(204)
  async replaceBindings(
    @CurrentUser() p: Principal,
    @Param('userId', idPipe) userId: string,
    @Param('companyId', idPipe) companyId: string,
    @Body(new dto.ZodPipe(policyDto.bindingsInput)) input: z.infer<typeof policyDto.bindingsInput>,
  ) {
    await this.authorization.assert(p, companyId, 'users', 'admin');
    if (!(await this.authorization.access.user(userId)))
      throw new (await import('@nestjs/common')).NotFoundException();
    // Company administrators can manage existing members; adding identities from another company is platform-only.
    if (
      !p.user.is_platform_admin &&
      !(await this.authorization.access.membership(userId, companyId))
    )
      throw new (await import('@nestjs/common')).ForbiddenException();
    await this.authorization.grant(
      p,
      companyId,
      input.profiles.map((v) => v.profile_id),
    );
    await this.authorization.policies.replaceBindings(
      userId,
      companyId,
      input.unit_ids,
      input.profiles,
    );
  }
  @Delete(':userId/companies/:companyId')
  @HttpCode(204)
  async unlinkCompany(
    @CurrentUser() p: Principal,
    @Param('userId', idPipe) userId: string,
    @Param('companyId', idPipe) companyId: string,
  ) {
    await this.authorization.assert(p, companyId, 'users', 'admin');
    await this.authorization.policies.replaceBindings(userId, companyId, [], [], true);
  }
  @Get(':userId/companies/:companyId/memberships')
  memberships(
    @CurrentUser() p: Principal,
    @Param('userId', idPipe) userId: string,
    @Param('companyId', idPipe) companyId: string,
    @Query(pagePipe) page: Page,
  ) {
    return this.access.memberships(p, companyId, userId, page);
  }
}
