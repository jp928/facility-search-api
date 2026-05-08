import request from 'supertest';
import { bootE2eApp, validToken, E2eHandle } from './jest-e2e.setup';

describe('Facilities (e2e)', () => {
  let h: E2eHandle;
  const auth = `Bearer ${validToken()}`;

  beforeAll(async () => {
    h = await bootE2eApp();
  });
  afterAll(async () => h.close());

  describe('GET /facilities/search', () => {
    it('partial-match: q=city returns "City Fitness Central"', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?q=city')
        .set('Authorization', auth)
        .expect(200);
      const names = res.body.data.map((d: { name: string }) => d.name);
      expect(names).toEqual(expect.arrayContaining(['City Fitness Central']));
    });

    it('amenity AND filter: pool+sauna returns only docs with both', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?amenities=Pool,Sauna&limit=50')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      const ids = res.body.data.map((d: { id: string }) => d.id).sort();
      expect(ids).toEqual(['fx-001', 'fx-003', 'fx-005', 'fx-008', 'fx-011', 'fx-016', 'fx-020']);
    });

    it('multi-term query ranks docs that match more terms higher', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?q=harbour+view')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body.data[0].name).toBe('Harbour View Wellness');
      expect(res.body.data[0].score).toBe(2);
    });

    it('pagination: page=2,limit=2 returns next slice and hasMore flag', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?amenities=Pool&page=2&limit=2')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body.page).toBe(2);
      expect(res.body.pageSize).toBe(2);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.hasMore).toBeDefined();
    });

    it('rejects limit > 100 with 400', async () => {
      await request(h.app.getHttpServer())
        .get('/facilities/search?limit=999')
        .set('Authorization', auth)
        .expect(400);
    });

    it('defaults to page 1 and pageSize 20 when no pagination params are sent', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?q=city')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body.page).toBe(1);
      expect(res.body.pageSize).toBe(20);
      expect(res.body.data.length).toBeLessThanOrEqual(20);
    });

    it('no-params and explicit page=1&limit=20 return identical responses', async () => {
      const noParams = await request(h.app.getHttpServer())
        .get('/facilities/search?q=city')
        .set('Authorization', auth)
        .expect(200);
      const explicit = await request(h.app.getHttpServer())
        .get('/facilities/search?q=city&page=1&limit=20')
        .set('Authorization', auth)
        .expect(200);
      expect(noParams.body).toEqual(explicit.body);
    });
  });

  describe('GET /facilities/:id', () => {
    it('returns full detail for an existing id', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/fx-001')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body).toMatchObject({
        id: 'fx-001',
        name: 'City Fitness Central',
        amenities: expect.arrayContaining(['Pool']),
        location: { latitude: expect.any(Number), longitude: expect.any(Number) },
      });
    });

    it('returns 404 for a missing id', async () => {
      await request(h.app.getHttpServer())
        .get('/facilities/does-not-exist')
        .set('Authorization', auth)
        .expect(404);
    });

    it('returns 400 for an invalid id format', async () => {
      await request(h.app.getHttpServer())
        .get('/facilities/has spaces')
        .set('Authorization', auth)
        .expect(400);
    });
  });
});
