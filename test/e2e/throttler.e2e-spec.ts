import request from 'supertest';
import { bootE2eApp, validToken, E2eHandle } from './jest-e2e.setup';

describe('Throttler (e2e)', () => {
  let h: E2eHandle;
  const auth = `Bearer ${validToken()}`;

  beforeAll(async () => {
    h = await bootE2eApp({ throttle: { ttl: 60, limit: 3 } });
  });
  afterAll(async () => h.close());

  it('returns 429 once the limit is exceeded', async () => {
    const server = h.app.getHttpServer();
    for (let i = 0; i < 3; i++) {
      await request(server).get('/facilities/fx-001').set('Authorization', auth).expect(200);
    }
    await request(server).get('/facilities/fx-001').set('Authorization', auth).expect(429);
  });
});
