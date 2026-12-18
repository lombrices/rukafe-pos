import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { verify } from 'argon2';
import { AuthRepository } from './auth.repository';

export interface CurrentUser { id: string; nombre: string; email: string; rol: 'dueno' | 'barista' }
const TTL_SECONDS = 8 * 60 * 60;

@Injectable()
export class AuthService {
  private readonly secret: string;
  constructor(private readonly repo: AuthRepository) {
    this.secret = process.env.SESSION_SECRET ?? '';
    if (this.secret.length < 32) throw new Error('SESSION_SECRET debe tener al menos 32 caracteres');
  }
  async login(email: string, password: string): Promise<{ user: CurrentUser; token: string }> {
    const record = await this.repo.findByEmail(email);
    if (!record?.activo || !(await verify(record.password_hash, password))) throw new UnauthorizedException('Credenciales inválidas');
    const user = { id: record.id, nombre: record.nombre, email: record.email, rol: record.rol };
    const payload = Buffer.from(JSON.stringify({ id: user.id, version: record.session_version, expires: Math.floor(Date.now() / 1000) + TTL_SECONDS, nonce: randomBytes(12).toString('base64url') })).toString('base64url');
    const signature = this.sign(payload);
    return { user, token: `${payload}.${signature}` };
  }
  async currentUser(token: string): Promise<CurrentUser | null> {
    if (token.length > 4096) return null;
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const [payload, signature] = parts;
    const expected = this.sign(payload);
    const actualBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { id?: string; version?: number; expires?: number };
      if (!parsed.id || !parsed.expires || parsed.expires < Date.now() / 1000) return null;
      const record = await this.repo.findById(parsed.id);
      if (!record?.activo || record.session_version !== parsed.version) return null;
      return { id: record.id, nombre: record.nombre, email: record.email, rol: record.rol };
    } catch { return null; }
  }
  async logout(userId: string) { await this.repo.revokeSessions(userId); }
  private sign(payload: string) { return createHmac('sha256', this.secret).update(payload).digest('base64url'); }
}
