import request from 'supertest';
import { bootE2eApp, E2eHandle } from './jest-e2e.setup';

describe('Health (e2e)', () => {
  let h: E2eHandle;
  beforeAll(async () => {
    h = await bootE2eApp();
  });
  afterAll(async () => h.close());

  it('GET /health is public and returns mongodb + memory_heap', async () => {
    const res = await request(h.app.getHttpServer()).get('/health');
    expect([200, 503]).toContain(res.status);
    expect(res.body.details).toHaveProperty('mongodb');
    expect(res.body.details).toHaveProperty('memory_heap');
  });
});
