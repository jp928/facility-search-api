import { Test } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { CacheService } from './cache.service';

describe('CacheService', () => {
  let service: CacheService;
  const store = new Map<string, unknown>();
  const cacheMock = {
    get: jest.fn(async (k: string) => store.get(k)),
    set: jest.fn(async (k: string, v: unknown) => {
      store.set(k, v);
    }),
    del: jest.fn(async (k: string) => {
      store.delete(k);
    }),
    wrap: jest.fn(async <T>(k: string, fn: () => Promise<T>, _ttlMs?: number) => {
      if (store.has(k)) return store.get(k) as T;
      const v = await fn();
      store.set(k, v);
      return v;
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [CacheService, { provide: CACHE_MANAGER, useValue: cacheMock }],
    }).compile();
    service = moduleRef.get(CacheService);
  });

  afterEach(() => {
    store.clear();
    jest.clearAllMocks();
  });

  it('wrap calls factory once on miss and caches the result', async () => {
    const factory = jest.fn(async () => ({ foo: 'bar' }));
    const r1 = await service.wrap('k1', factory, 60);
    const r2 = await service.wrap('k1', factory, 60);
    expect(r1).toEqual({ foo: 'bar' });
    expect(r2).toEqual({ foo: 'bar' });
    expect(factory).toHaveBeenCalledTimes(1);
    expect(cacheMock.wrap).toHaveBeenCalledWith('k1', expect.any(Function), 60_000);
  });

  it('hashSearchKey is stable regardless of amenity order or case', () => {
    const a = service.hashSearchKey({
      q: 'City',
      amenities: ['Sauna', 'Pool'],
      page: 1,
      limit: 20,
    });
    const b = service.hashSearchKey({
      q: ' city',
      amenities: ['POOL', 'sauna'],
      page: 1,
      limit: 20,
    });
    expect(a).toBe(b);
  });

  it('hashSearchKey changes when page or limit changes', () => {
    const a = service.hashSearchKey({ q: 'a', amenities: [], page: 1, limit: 20 });
    const b = service.hashSearchKey({ q: 'a', amenities: [], page: 2, limit: 20 });
    expect(a).not.toBe(b);
  });
});
