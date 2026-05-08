import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthenticatedUser, MembershipType } from './auth.types';

const VALID_MEMBERSHIPS: ReadonlySet<MembershipType> = new Set(['basic', 'premium', 'elite']);

@Injectable()
export class AuthService {
  async verifyToken(token: string): Promise<AuthenticatedUser> {
    if (!token) throw new UnauthorizedException('Missing token');
    const parts = token.split('.');
    if (parts.length !== 3) throw new UnauthorizedException('Malformed token');

    let payload: unknown;
    try {
      const json = Buffer.from(parts[1], 'base64').toString('utf-8');
      payload = JSON.parse(json);
    } catch {
      throw new UnauthorizedException('Malformed token');
    }

    if (!isPayload(payload)) throw new UnauthorizedException('Invalid token payload');
    if (typeof payload.exp === 'number' && payload.exp < Date.now()) {
      throw new UnauthorizedException('Token expired');
    }
    if (!isUser(payload.user)) throw new UnauthorizedException('Invalid token user');
    return payload.user;
  }
}

function isPayload(value: unknown): value is { user: unknown; exp: unknown } {
  return typeof value === 'object' && value !== null && 'user' in value;
}

function isUser(value: unknown): value is AuthenticatedUser {
  if (typeof value !== 'object' || value === null) return false;
  const u = value as Record<string, unknown>;
  return (
    typeof u.id === 'string' &&
    typeof u.email === 'string' &&
    typeof u.name === 'string' &&
    typeof u.membershipType === 'string' &&
    VALID_MEMBERSHIPS.has(u.membershipType as MembershipType) &&
    typeof u.memberSince === 'string'
  );
}
