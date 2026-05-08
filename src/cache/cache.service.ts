import { Inject, Injectable } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { createHash } from 'crypto';

export interface SearchKeyInput {
  q: string | undefined;
  amenities: string[];
  page: number;
  limit: number;
}

@Injectable()
export class CacheService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async wrap<T>(key: string, factory: () => Promise<T>, ttlSeconds: number): Promise<T> {
    return this.cache.wrap<T>(key, factory, ttlSeconds * 1000);
  }

  hashSearchKey(input: SearchKeyInput): string {
    const canonical = [
      (input.q ?? '').trim().toLowerCase(),
      input.amenities
        .map((a) => a.toLowerCase())
        .sort()
        .join(','),
      String(input.page),
      String(input.limit),
    ].join('|');
    return createHash('sha1').update(canonical).digest('hex');
  }
}
