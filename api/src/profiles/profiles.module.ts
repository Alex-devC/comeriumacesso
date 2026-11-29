import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ACCESS_REPOSITORY } from '../access/access.repository';
import { PostgreSQLAccessRepository } from '../database/adapters/postgresql/access.repository';
import { PostgreSQLPolicyRepository } from '../database/adapters/postgresql/policy.repository';
import { POLICY_REPOSITORY } from './model';
import { AuthorizationService } from './authorization.service';
import { ProfilesService } from './profiles.service';
@Module({
  imports: [DatabaseModule],
  providers: [
    { provide: ACCESS_REPOSITORY, useClass: PostgreSQLAccessRepository },
    { provide: POLICY_REPOSITORY, useClass: PostgreSQLPolicyRepository },
    AuthorizationService,
    ProfilesService,
  ],
  exports: [ACCESS_REPOSITORY, POLICY_REPOSITORY, AuthorizationService, ProfilesService],
})
export class ProfilesModule {}
