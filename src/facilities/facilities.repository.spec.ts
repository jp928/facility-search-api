import { Test } from '@nestjs/testing';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Facility, FacilitySchema } from './schemas/facility.schema';
import { FacilityRepository } from './facilities.repository';
import { facilityFixtures } from '../../test/fixtures/facilities.fixture';

describe('FacilityRepository', () => {
  let mongo: MongoMemoryServer;
  let repo: FacilityRepository;
  let model: Model<Facility>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongo.getUri()),
        MongooseModule.forFeature([{ name: Facility.name, schema: FacilitySchema }]),
      ],
      providers: [FacilityRepository],
    }).compile();

    repo = moduleRef.get(FacilityRepository);
    model = moduleRef.get<Model<Facility>>(getModelToken(Facility.name));
    await model.syncIndexes();
    await model.insertMany(facilityFixtures);
  });

  afterAll(async () => {
    await model.db.close();
    await mongo.stop();
  });

  describe('findById', () => {
    it('returns the matching facility', async () => {
      const found = await repo.findById('fx-001');
      expect(found?.name).toBe('City Fitness Central');
    });

    it('returns null when not found', async () => {
      expect(await repo.findById('does-not-exist')).toBeNull();
    });
  });

  describe('searchCandidates', () => {
    it('returns docs whose searchTokens contain any of the query terms', async () => {
      const results = await repo.searchCandidates({ nameTerms: ['city'], amenitiesLower: [] });
      const ids = results.map((r) => r.id).sort();
      expect(ids).toEqual(expect.arrayContaining(['fx-001', 'fx-015']));
    });

    it('applies AND across required amenities', async () => {
      const results = await repo.searchCandidates({
        nameTerms: [],
        amenitiesLower: ['pool', 'sauna'],
      });
      const ids = results.map((r) => r.id).sort();
      expect(ids).toEqual(['fx-001', 'fx-003', 'fx-005', 'fx-008', 'fx-011', 'fx-016', 'fx-020']);
    });

    it('combines name OR with amenity AND', async () => {
      const results = await repo.searchCandidates({
        nameTerms: ['fitness'],
        amenitiesLower: ['pool'],
      });
      const ids = results.map((r) => r.id).sort();
      expect(ids).toEqual(['fx-001', 'fx-008', 'fx-011']);
    });

    it('caps the candidate count', async () => {
      const results = await repo.searchCandidates(
        { nameTerms: ['fi'], amenitiesLower: [] },
        { maxCandidates: 2 },
      );
      expect(results).toHaveLength(2);
    });

    it('returns [] for empty filters', async () => {
      const results = await repo.searchCandidates({ nameTerms: [], amenitiesLower: [] });
      expect(results).toEqual([]);
    });
  });
});
