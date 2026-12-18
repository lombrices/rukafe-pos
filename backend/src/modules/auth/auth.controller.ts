import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';
import type { Response } from 'express';
import { Public, type AuthenticatedRequest } from '../../common/auth.guard.js';
import { AuthService } from './auth.service.js';

class LoginDto {
  @ApiProperty() @IsEmail() email!: string;
  @ApiProperty() @IsString() @MinLength(1) password!: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Public() @Post('login') @HttpCode(200)
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) response: Response) {
    const { user, token } = await this.auth.login(body.email, body.password);
    response.cookie('rukafe_session', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 8 * 60 * 60 * 1000 });
    return user;
  }
  @Post('logout') @HttpCode(204)
  async logout(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.user.id);
    response.clearCookie('rukafe_session', { path: '/' });
  }
  @Get('me') me(@Req() request: AuthenticatedRequest) { return request.user; }
}
