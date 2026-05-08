import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';

const FUTURE = Date.now() + 60_000;
const PAST = Date.now() - 60_000;

const makeToken = (user: AuthenticatedUser, exp: number): string => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(JSON.stringify({ user, exp })).toString('base64');
  return `${header}.${payload}.mock-signature`;
};

const sampleUser: AuthenticatedUser = {
  id: 'user-123',
  email: 'jane@example.com',
  name: 'Jane Doe',
  membershipType: 'premium',
  memberSince: '2024-01-15',
};

describe('AuthService', () => {
  const service = new AuthService();

  it('decodes a valid token and returns the user', async () => {
    const token = makeToken(sampleUser, FUTURE);
    expect(await service.verifyToken(token)).toEqual(sampleUser);
  });

  it('rejects an expired token', async () => {
    const token = makeToken(sampleUser, PAST);
    await expect(service.verifyToken(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a malformed token', async () => {
    await expect(service.verifyToken('not.a.token')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.verifyToken('')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a payload missing required user fields', async () => {
    const broken = Buffer.from(JSON.stringify({ user: { id: 'x' }, exp: FUTURE })).toString('base64');
    await expect(service.verifyToken(`h.${broken}.s`)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
