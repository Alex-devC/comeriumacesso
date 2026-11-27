import { Controller, Get } from '@nestjs/common';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  liveness(): { status: 'ok' } {
    return this.health.checkLiveness();
  }

  @Get('ready')
  readiness(): Promise<{ status: 'ready' }> {
    return this.health.checkReadiness();
  }
}
