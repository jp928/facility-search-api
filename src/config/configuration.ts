export interface AppConfig {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  mongoUrl: string;
  redisUrl: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
  throttle: { ttl: number; limit: number };
}

export const configuration = (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV as AppConfig['nodeEnv'],
  port: Number(process.env.PORT),
  mongoUrl: process.env.MONGO_URL ?? '',
  redisUrl: process.env.REDIS_URL ?? '',
  logLevel: process.env.LOG_LEVEL as AppConfig['logLevel'],
  throttle: {
    ttl: Number(process.env.THROTTLE_TTL),
    limit: Number(process.env.THROTTLE_LIMIT),
  },
});
