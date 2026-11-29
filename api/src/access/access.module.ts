import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ProfilesModule } from '../profiles/profiles.module';
import { ProfilesController, SharingController } from '../profiles/profiles.controller';
import { AccessService } from './access.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { LoginLimiter } from './login-limiter';
import { JwtGuard } from './jwt.guard';
import { AuthController, OrganizationController, UsersController } from './access.controller';

@Module({
  imports: [DatabaseModule, ProfilesModule],
  controllers: [
    AuthController,
    OrganizationController,
    UsersController,
    ProfilesController,
    SharingController,
  ],
  providers: [AccessService, AuthService, PasswordService, LoginLimiter, JwtGuard],
})
export class AccessModule {}
