import {
  Injectable,
  Inject,
  ServiceUnavailableException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { DATABASE_ADAPTER, type DatabaseAvailability } from '../database/contracts/database';
import { DatabaseUnavailableException } from '../database/contracts/database-unavailable.exception';

@Injectable()
export class HealthService implements OnApplicationBootstrap, OnModuleDestroy {
  private ready = false;

  constructor(@Inject(DATABASE_ADAPTER) private readonly database: DatabaseAvailability) {}

  onApplicationBootstrap(): void {
    this.ready = true;
  }

  onModuleDestroy(): void {
    this.ready = false;
  }

  checkLiveness(): { status: 'ok' } {
    return { status: 'ok' };
  }

  async checkReadiness(): Promise<{ status: 'ready' }> {
    if (!this.ready) throw new ServiceUnavailableException();
    if (!this.database.isInitialized || !(await this.database.isAvailable())) {
      throw new DatabaseUnavailableException();
    }
    if (!this.ready) throw new ServiceUnavailableException();
    return { status: 'ready' };
  }
}
