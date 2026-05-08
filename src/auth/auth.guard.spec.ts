import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

const ctxWith = (request: Record<string, unknown>): ExecutionContext => ({
  switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}), getNext: () => () => undefined }),
  getHandler: () => undefined,
  getClass: () => undefined,
} as unknown as ExecutionContext);

describe('AuthGuard', () => {
  const authService = { verifyToken: jest.fn() };
  const reflector = { getAllAndOverride: jest.fn() } as unknown as Reflector;
  const guard = new AuthGuard(authService as unknown as AuthService, reflector);

  beforeEach(() => jest.clearAllMocks());

  it('allows public routes without checking the token', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(true);
    expect(await guard.canActivate(ctxWith({}))).toBe(true);
    expect(authService.verifyToken).not.toHaveBeenCalled();
  });

  it('rejects requests without an Authorization header', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    await expect(guard.canActivate(ctxWith({ headers: {} }))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects non-Bearer schemes', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    await expect(
      guard.canActivate(ctxWith({ headers: { authorization: 'Basic abc' } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the user to the request and returns true on success', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    authService.verifyToken.mockResolvedValue({ id: 'u', email: 'e', name: 'n', membershipType: 'basic', memberSince: '2024-01-01' });
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer abc.def.ghi' } };
    expect(await guard.canActivate(ctxWith(req))).toBe(true);
    expect((req as { user?: unknown }).user).toMatchObject({ id: 'u' });
  });

  it('translates verifyToken errors to UnauthorizedException', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    authService.verifyToken.mockRejectedValue(new Error('boom'));
    await expect(
      guard.canActivate(ctxWith({ headers: { authorization: 'Bearer x.y.z' } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
