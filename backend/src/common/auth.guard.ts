import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService, type CurrentUser } from '../modules/auth/auth.service.js';

export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Array<CurrentUser['rol']>) => SetMetadata('roles', roles);
export type AuthenticatedRequest = Request & { user: CurrentUser };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>('public', [context.getHandler(), context.getClass()])) return true;
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = req.cookies?.rukafe_session as string | undefined;
    if (!token) throw new UnauthorizedException();
    const user = await this.auth.currentUser(token);
    if (!user) throw new UnauthorizedException();
    req.user = user;
    const roles = this.reflector.getAllAndOverride<Array<CurrentUser['rol']>>('roles', [context.getHandler(), context.getClass()]);
    if (roles && !roles.includes(user.rol)) throw new ForbiddenException();
    return true;
  }
}
