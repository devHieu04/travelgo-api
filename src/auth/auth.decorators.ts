import {
  createParamDecorator,
  SetMetadata,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { ResolvedSession } from './session.service.js';

export const IS_PUBLIC = 'travelgo:isPublic';

/** Route không cần đăng nhập (danh mục, health, gửi/xác minh OTP). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export type AuthenticatedRequest = Request & { auth?: ResolvedSession };

function sessionOf(context: ExecutionContext): ResolvedSession {
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!request.auth) throw new UnauthorizedException('Phiên không hợp lệ.');
  return request.auth;
}

/** UUID người dùng của phiên hiện tại (AuthGuard đã kiểm tra). */
export const CurrentUserId = createParamDecorator(
  (_: unknown, context: ExecutionContext): string => sessionOf(context).userId,
);

/** ID dòng `auth_sessions` của phiên hiện tại, dùng khi đăng xuất. */
export const CurrentSessionId = createParamDecorator(
  (_: unknown, context: ExecutionContext): string =>
    sessionOf(context).sessionId,
);
