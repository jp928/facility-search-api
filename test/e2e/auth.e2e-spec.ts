import request from 'supertest';
import { bootE2eApp, validToken, E2eHandle } from './jest-e2e.setup';

describe('Auth (e2e)', () => {
  let h: E2eHandle;
  beforeAll(async () => {
    h = await bootE2eApp();
  });
  afterAll(async () => h.close());

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(h.app.getHttpServer()).get('/facilities/search?q=city');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ status: 401, title: expect.any(String) });
  });

  it('rejects malformed tokens with 401', async () => {
    await request(h.app.getHttpServer())
      .get('/facilities/search?q=city')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401);
  });

  it('accepts valid tokens', async () => {
    await request(h.app.getHttpServer())
      .get('/facilities/search?q=city')
      .set('Authorization', `Bearer ${validToken()}`)
      .expect(200);
  });
});
