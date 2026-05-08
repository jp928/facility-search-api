import { LoggerModule } from 'nestjs-pino';
import { ConfigModule, ConfigService } from '@nestjs/config';

export const loggerModule = LoggerModule.forRootAsync({
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    pinoHttp: {
      level: config.get<string>('logLevel', 'info'),
      transport:
        config.get<string>('nodeEnv') === 'development'
          ? { target: 'pino-pretty', options: { singleLine: true } }
          : undefined,
      autoLogging: true,
      genReqId: () =>
        Math.random().toString(36).slice(2) + Date.now().toString(36),
      customProps: () => ({ service: 'facility-search-api' }),
    },
  }),
});
