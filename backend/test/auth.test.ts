import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hash } from 'argon2';
import { AuthService } from '../src/modules/auth/auth.service.js';
import type { AuthRepository } from '../src/modules/auth/auth.repository.js';

process.env.SESSION_SECRET = 'test-secret-with-more-than-32-characters';

test('login firma una sesión que se invalida al cerrar sesión', async () => {
  const user = {
    id: '16ed6ff3-3edf-48bc-a07d-8d9dc76ef9d5', nombre: 'Dueña', email: 'owner@rukafe.cl',
    rol: 'dueno' as const, activo: true, session_version: 0,
    password_hash: await hash('strong-password'),
  };
  const repository = {
    findByEmail: async (email: string) => email === user.email ? user : undefined,
    findById: async (id: string) => id === user.id ? user : undefined,
    revokeSessions: async () => { user.session_version += 1; },
  } as unknown as AuthRepository;
  const service = new AuthService(repository);
  await assert.rejects(service.login(user.email, 'wrong-password'));
  const { token } = await service.login(user.email, 'strong-password');
  assert.equal((await service.currentUser(token))?.id, user.id);
  assert.equal(await service.currentUser(token + 'x'), null);
  await service.logout(user.id);
  assert.equal(await service.currentUser(token), null);
});
