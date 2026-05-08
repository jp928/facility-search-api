import { Test, TestingModule } from '@nestjs/testing';
import { Global, Module, ValidationPipe, INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { CacheModule } from '@nestjs/cache-manager';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model } from 'mongoose';

import { AuthModule } from '../../src/auth/auth.module';
import { FacilitiesModule } from '../../src/facilities/facilities.module';
import { HealthModule } from '../../src/health/health.module';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { CacheService } from '../../src/cache/cache.service';
import { Facility } from '../../src/facilities/schemas/facility.schema';
import { facilityFixtures } from '../fixtures/facilities.fixture';
import { configuration } from '../../src/config/configuration';
import { AuthenticatedUser } from '../../src/auth/auth.types';

// Hermetic mirror of CacheServiceModule: in-memory cache, no Redis dependency.
// CacheService and CACHE_MANAGER are co-located here so DI resolves the same
// way it does in production, but without touching Redis during e2e tests.
@Global()
@Module({
  imports: [CacheModule.register({ isGlobal: true })],
  providers: [CacheService],
  exports: [CacheService],
})
class E2eCacheModule {}

export interface E2eHandle {
  app: INestApplication;
  close: () => Promise<void>;
  facilityModel: Model<Facility>;
}

const FUTURE = Date.now() + 3_600_000;

export const validToken = (overrides: Partial<AuthenticatedUser> = {}): string => {
  const user: AuthenticatedUser = {
    id: 'user-123',
    email: 'jane@example.com',
    name: 'Jane Doe',
    membershipType: 'premium',
    memberSince: '2024-01-15',
    ...overrides,
  };
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(JSON.stringify({ user, exp: FUTURE })).toString('base64');
  return `${header}.${payload}.mock-signature`;
};

export async function bootE2eApp(
  opts: { throttle?: { ttl: number; limit: number } } = {},
): Promise<E2eHandle> {
  const mongo = await MongoMemoryServer.create();
  process.env.MONGO_URL = mongo.getUri();
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.NODE_ENV = 'test';
  process.env.PORT = '0';
  process.env.LOG_LEVEL = 'fatal';
  process.env.THROTTLE_TTL = String(opts.throttle?.ttl ?? 60);
  process.env.THROTTLE_LIMIT = String(opts.throttle?.limit ?? 1000);

  const moduleRef: TestingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
      MongooseModule.forRoot(mongo.getUri()),
      ThrottlerModule.forRoot([
        {
          ttl: (opts.throttle?.ttl ?? 60) * 1000,
          limit: opts.throttle?.limit ?? 1000,
        },
      ]),
      E2eCacheModule,
      AuthModule,
      FacilitiesModule,
      HealthModule,
    ],
    providers: [
      { provide: APP_GUARD, useClass: ThrottlerGuard },
      { provide: APP_FILTER, useClass: HttpExceptionFilter },
    ],
  }).compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  await app.init();

  const facilityModel = moduleRef.get<Model<Facility>>(getModelToken(Facility.name));
  await facilityModel.syncIndexes();
  await facilityModel.insertMany(facilityFixtures);

  return {
    app,
    facilityModel,
    close: async () => {
      await app.close();
      await mongo.stop();
    },
  };
}
