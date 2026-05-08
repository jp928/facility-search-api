import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { FacilitiesService } from './facilities.service';
import { FacilityRepository, CandidateProjection } from './facilities.repository';
import { CacheService } from '../cache/cache.service';
import { tokenizeName } from './tokenizer';

const candidate = (id: string, name: string, address: string): CandidateProjection => ({
  id,
  name,
  address,
  searchTokens: tokenizeName(name),
});

describe('FacilitiesService', () => {
  let service: FacilitiesService;
  const repo = {
    findById: jest.fn(),
    searchCandidates: jest.fn(),
  };
  const cache = {
    wrap: jest.fn(async <T>(_k: string, fn: () => Promise<T>) => fn()),
    hashSearchKey: jest.fn(() => 'hash-x'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        FacilitiesService,
        { provide: FacilityRepository, useValue: repo },
        { provide: CacheService, useValue: cache },
      ],
    }).compile();
    service = moduleRef.get(FacilitiesService);
  });

  describe('search', () => {
    it('orders by score desc then name asc and paginates', async () => {
      repo.searchCandidates.mockResolvedValue([
        candidate('fx-002', 'Harbour Aquatic', '...'),
        candidate('fx-001', 'Harbour View Wellness', '...'),
        candidate('fx-003', 'Aqua Harbour Centre', '...'),
      ]);
      const page = await service.search({ q: 'harbour view', amenities: [], page: 1, limit: 10 });
      expect(page.data.map((d) => d.id)).toEqual(['fx-001', 'fx-003', 'fx-002']);
      expect(page.data[0].score).toBe(2);
      expect(page.data[1].score).toBe(1);
    });

    it('returns empty result for empty query and no amenities', async () => {
      repo.searchCandidates.mockResolvedValue([]);
      const page = await service.search({ q: undefined, amenities: [], page: 1, limit: 10 });
      expect(page.data).toEqual([]);
      expect(page.total).toBe(0);
      expect(page.hasMore).toBe(false);
    });

    it('passes lowercased amenities to the repository as AND filter', async () => {
      repo.searchCandidates.mockResolvedValue([]);
      await service.search({ q: 'x', amenities: ['Pool', 'SAUNA'], page: 1, limit: 10 });
      expect(repo.searchCandidates).toHaveBeenCalledWith(
        expect.objectContaining({ amenitiesLower: ['pool', 'sauna'] }),
        expect.anything(),
      );
    });

    it('honors pagination math', async () => {
      const big = Array.from({ length: 25 }, (_, i) =>
        candidate(`fx-${String(i).padStart(3, '0')}`, `Gym ${String.fromCharCode(65 + (i % 26))}`, '...'),
      );
      repo.searchCandidates.mockResolvedValue(big);
      const page = await service.search({ q: undefined, amenities: ['pool'], page: 2, limit: 10 });
      expect(page.data).toHaveLength(10);
      expect(page.page).toBe(2);
      expect(page.pageSize).toBe(10);
      expect(page.total).toBe(25);
      expect(page.hasMore).toBe(true);
    });

    it('uses cache.wrap with the hashed search key and SEARCH TTL', async () => {
      repo.searchCandidates.mockResolvedValue([]);
      await service.search({ q: 'a', amenities: [], page: 1, limit: 20 });
      expect(cache.hashSearchKey).toHaveBeenCalled();
      expect(cache.wrap).toHaveBeenCalledWith(
        expect.stringContaining('facility:search:hash-x'),
        expect.any(Function),
        60,
      );
    });

    it('applies SEARCH defaults when page and limit are omitted', async () => {
      const big = Array.from({ length: 25 }, (_, i) =>
        candidate(
          `fx-${String(i).padStart(3, '0')}`,
          `Gym ${String.fromCharCode(65 + (i % 26))}`,
          '...',
        ),
      );
      repo.searchCandidates.mockResolvedValue(big);
      const page = await service.search({ q: undefined, amenities: [] });
      expect(page.page).toBe(1);
      expect(page.pageSize).toBe(20);
      expect(page.data).toHaveLength(20);
      expect(page.total).toBe(25);
      expect(page.hasMore).toBe(true);
    });

    it('computes the cache key against resolved defaults', async () => {
      repo.searchCandidates.mockResolvedValue([]);
      await service.search({ q: 'x', amenities: [] });
      expect(cache.hashSearchKey).toHaveBeenCalledWith(
        expect.objectContaining({ page: 1, limit: 20 }),
      );
    });
  });

  describe('findById', () => {
    it('returns the full detail shape on hit', async () => {
      repo.findById.mockResolvedValue({
        id: 'fx-001',
        name: 'City Fitness Central',
        address: '123 Market St',
        location: { latitude: -33, longitude: 151 },
        amenities: ['Pool'],
        amenitiesLower: ['pool'],
        searchTokens: ['ci'],
      });
      const detail = await service.findById('fx-001');
      expect(detail).toEqual({
        id: 'fx-001',
        name: 'City Fitness Central',
        address: '123 Market St',
        location: { latitude: -33, longitude: 151 },
        amenities: ['Pool'],
      });
    });

    it('throws NotFoundException on miss', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.findById('nope')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('uses cache.wrap with the detail key and DETAIL TTL', async () => {
      repo.findById.mockResolvedValue({
        id: 'x',
        name: 'x',
        address: 'x',
        location: { latitude: 0, longitude: 0 },
        amenities: [],
        amenitiesLower: [],
        searchTokens: [],
      });
      await service.findById('x');
      expect(cache.wrap).toHaveBeenCalledWith('facility:detail:x', expect.any(Function), 300);
    });
  });
});
