import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import IORedis from 'ioredis';

import { configuration } from './config/configuration';
import { validationSchema } from './config/validation.schema';
import { loggerModule } from './common/logger/logger.config';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { CacheServiceModule } from './cache/cache.module';
import { AuthModule } from './auth/auth.module';
import { FacilitiesModule } from './facilities/facilities.module';
import { HealthModule } from './health/health.module';
import { AppController } from './app.controller';
import { isSwaggerEnabled } from './common/swagger/setup-swagger';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
      validationOptions: { abortEarly: false },
    }),
    loggerModule,
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('mongoUrl'),
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const ttl = config.getOrThrow<number>('throttle.ttl');
        const limit = config.getOrThrow<number>('throttle.limit');
        const redisUrl = config.getOrThrow<string>('redisUrl');
        return {
          throttlers: [{ ttl: ttl * 1000, limit }],
          storage: new ThrottlerStorageRedisService(new IORedis(redisUrl)),
        };
      },
    }),
    CacheServiceModule,
    AuthModule,
    FacilitiesModule,
    HealthModule,
  ],
  // The root `/` redirect only exists to land users on Swagger UI;
  // skip it in production where Swagger itself isn't mounted.
  controllers: isSwaggerEnabled() ? [AppController] : [],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
