import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC, type AuthenticatedRequest } from './auth.decorators.js';
import { SessionService } from './session.service.js';

const bearer = /^Bearer ([A-Za-z0-9_-]{43})$/;

/**
 * Guard toàn cục: mọi route cần phiên hợp lệ, trừ route gắn @Public().
 * Phiên hợp lệ được gắn vào `request.auth`.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.headers.authorization?.match(bearer)?.[1];
    const session = token ? await this.sessions.resolve(token) : null;
    if (!session) throw new UnauthorizedException('Phiên không hợp lệ.');
    request.auth = session;
    return true;
  }
}
