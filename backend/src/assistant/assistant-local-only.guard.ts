import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

@Injectable()
export class AssistantLocalOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const remoteAddress = request.socket.remoteAddress ?? '';
    const address = remoteAddress.startsWith('::ffff:')
      ? remoteAddress.slice('::ffff:'.length)
      : remoteAddress;
    const hasForwardedAddress = Boolean(
      request.headers['x-forwarded-for'] ||
      request.headers.forwarded ||
      request.headers['x-forwarded-host'],
    );
    const isLoopbackAddress = address === '::1' || address.startsWith('127.');
    const isLoopbackOrigin = this.isLoopbackOrigin(request.headers.origin);
    if (hasForwardedAddress || !isLoopbackAddress || !isLoopbackOrigin) {
      throw new ForbiddenException(
        'The Assistant API is restricted to local access until authentication is enabled.',
      );
    }
    return true;
  }

  private isLoopbackOrigin(origin?: string): boolean {
    if (!origin) return true;
    try {
      const hostname = new URL(origin).hostname;
      return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
    } catch {
      return false;
    }
  }
}
