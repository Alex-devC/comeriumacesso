import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { CompanyHeader, CurrentUser, JwtGuard } from '../access/jwt.guard';
import { uuid, ZodPipe } from '../access/dto';
import type { Principal } from '../access/model';
import * as dto from './dto';
import { ProfilesService } from './profiles.service';
const id = new ZodPipe(uuid);
@Controller('profiles')
@UseGuards(JwtGuard)
export class ProfilesController {
  constructor(private readonly service: ProfilesService) {}
  @Get() list(@CurrentUser() p: Principal, @CompanyHeader() c: string) {
    return this.service.list(p, c);
  }
  @Get('catalog') async catalog(@CurrentUser() p: Principal, @CompanyHeader() c: string) {
    await this.service.authorization.context(p, c);
    return this.service.authorization.policies.catalog();
  }
  @Post('export') @HttpCode(200) export(@CurrentUser() p: Principal, @CompanyHeader() c: string) {
    return this.service.export(p, c);
  }
  @Post('import/validate') @HttpCode(200) validate(
    @CurrentUser() p: Principal,
    @CompanyHeader() c: string,
    @Body(new ZodPipe(dto.importInput)) input: z.infer<typeof dto.importInput>,
  ) {
    return this.service.import(p, c, input.package, input.strategy, true);
  }
  @Post('import') @HttpCode(200) import(
    @CurrentUser() p: Principal,
    @CompanyHeader() c: string,
    @Body(new ZodPipe(dto.importInput)) input: z.infer<typeof dto.importInput>,
  ) {
    return this.service.import(p, c, input.package, input.strategy, false);
  }
  @Get(':profileId') get(
    @CurrentUser() p: Principal,
    @CompanyHeader() c: string,
    @Param('profileId', id) profileId: string,
  ) {
    return this.service.get(p, c, profileId);
  }
  @Post() create(
    @CurrentUser() p: Principal,
    @CompanyHeader() c: string,
    @Body(new ZodPipe(dto.profileInput)) input: z.infer<typeof dto.profileInput>,
  ) {
    return this.service.save(p, c, input);
  }
  @Patch(':profileId') update(
    @CurrentUser() p: Principal,
    @CompanyHeader() c: string,
    @Param('profileId', id) profileId: string,
    @Body(new ZodPipe(dto.profilePatch)) input: z.infer<typeof dto.profilePatch>,
  ) {
    return this.service.save(p, c, input, profileId, input.status);
  }
  @Post(':profileId/duplicate') async duplicate(
    @CurrentUser() p: Principal,
    @CompanyHeader() c: string,
    @Param('profileId', id) profileId: string,
    @Body(new ZodPipe(dto.duplicateInput)) input: z.infer<typeof dto.duplicateInput>,
  ) {
    const original = await this.service.get(p, c, profileId);
    return this.service.save(p, c, {
      key: input.key,
      name: input.name,
      description: original.description,
      permissions: original.permissions,
    });
  }
}
@Controller('companies/:companyId/sharing')
@UseGuards(JwtGuard)
export class SharingController {
  constructor(private readonly service: ProfilesService) {}
  @Post('check') @HttpCode(200) check(
    @CurrentUser() p: Principal,
    @Param('companyId', id) c: string,
    @Body(new ZodPipe(dto.sharingCheck)) input: z.infer<typeof dto.sharingCheck>,
  ) {
    return this.service.sharedAccess(
      p,
      c,
      input.category,
      input.origin_unit_id,
      input.target_unit_id,
      input.operation,
      input.data_kind,
    );
  }
  @Get(':category') get(
    @CurrentUser() p: Principal,
    @Param('companyId', id) c: string,
    @Param('category', new ZodPipe(z.string().regex(/^[a-z][a-z0-9._-]{0,63}$/))) category: string,
  ) {
    return this.service.sharing(p, c, category);
  }
  @Patch(':category') @HttpCode(204) save(
    @CurrentUser() p: Principal,
    @Param('companyId', id) c: string,
    @Param('category', new ZodPipe(z.string().regex(/^[a-z][a-z0-9._-]{0,63}$/))) category: string,
    @Body(new ZodPipe(dto.sharingInput)) input: z.infer<typeof dto.sharingInput>,
  ) {
    return this.service.saveSharing(p, c, category, input);
  }
}
