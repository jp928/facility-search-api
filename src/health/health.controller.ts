import { Controller, Get, Inject, OnModuleDestroy } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  HealthCheckError,
  MongooseHealthIndicator,
  MemoryHealthIndicator,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import IORedis from 'ioredis';
import { Public } from '../common/decorators/public.decorator';

const HEAP_LIMIT_BYTES = 300 * 1024 * 1024;

@ApiTags('health')
@Controller('health')
export class HealthController implements OnModuleDestroy {
  private readonly redis: IORedis;

  constructor(
    private readonly health: HealthCheckService,
    private readonly mongo: MongooseHealthIndicator,
    private readonly memory: MemoryHealthIndicator,
    @Inject(ConfigService) config: ConfigService,
  ) {
    this.redis = new IORedis(config.getOrThrow<string>('redisUrl'), { lazyConnect: true });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis.status !== 'end') {
      await this.redis.quit().catch(() => this.redis.disconnect());
    }
  }

  @Public()
  @Get()
  @HealthCheck()
  @ApiOperation({
    summary: 'Liveness/readiness probe',
    description: 'Aggregates MongoDB, Redis, and Node heap indicators. Public — no auth required.',
  })
  @ApiOkResponse({ description: 'All indicators report `up`.' })
  @ApiServiceUnavailableResponse({ description: 'At least one indicator is degraded.' })
  check() {
    return this.health.check([
      () => this.mongo.pingCheck('mongodb'),
      () => this.checkRedis(),
      () => this.memory.checkHeap('memory_heap', HEAP_LIMIT_BYTES),
    ]);
  }

  private async checkRedis(): Promise<HealthIndicatorResult> {
    try {
      if (this.redis.status === 'end' || this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const pong = await this.redis.ping();
      if (pong !== 'PONG') throw new Error(`Unexpected redis response: ${pong}`);
      return { redis: { status: 'up' } };
    } catch (err) {
      throw new HealthCheckError('Redis ping failed', {
        redis: { status: 'down', message: (err as Error).message },
      });
    }
  }
}
