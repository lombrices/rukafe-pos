import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { integration } from './helpers.js';

// Nest necesita la metadata de decoradores que emite tsc, por eso esta prueba arranca la app compilada (npm run build).
let app: INestApplication;
let owner: string[];
let barista: string[];

async function login(email: string) {
  const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: process.env.E2E_PASSWORD });
  assert.equal(response.status, 200, `login ${email}`);
  return response.headers['set-cookie'] as unknown as string[];
}

before(async () => {
  if (integration.skip) return;
  process.env.SESSION_SECRET ??= 'e2e-session-secret-with-more-than-32-chars';
  process.env.E2E_PASSWORD ??= 'clave-e2e-segura';
  const { NestFactory } = await import('@nestjs/core');
  const { hash } = await import('argon2');
  const { AppModule } = await import('../dist/app.module.js' as string);
  const { configureApp } = await import('../dist/app.setup.js' as string);
  app = configureApp(await NestFactory.create(AppModule, { logger: false }));
  await app.init();
  const pg = (await import('pg')).default;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const passwordHash = await hash(process.env.E2E_PASSWORD);
  for (const [email, rol] of [['e2e-dueno@rukafe.test', 'dueno'], ['e2e-barista@rukafe.test', 'barista']]) {
    await client.query(`INSERT INTO usuario (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4)
      ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, activo = true`, [`E2E ${rol}`, email, passwordHash, rol]);
  }
  await client.end();
  owner = await login('e2e-dueno@rukafe.test');
  barista = await login('e2e-barista@rukafe.test');
});
after(async () => { await app?.close(); });

test('sin sesión responde 401 y con credenciales malas también', integration, async () => {
  await request(app.getHttpServer()).get('/api/v1/carta').expect(401);
  await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: 'e2e-dueno@rukafe.test', password: 'mala' }).expect(401);
});

test('el barista vende pero no ve el Dashboard ni edita la carta (403)', integration, async () => {
  await request(app.getHttpServer()).get('/api/v1/carta').set('Cookie', barista).expect(200);
  await request(app.getHttpServer()).get('/api/v1/dashboard/resumen').set('Cookie', barista).expect(403);
  await request(app.getHttpServer()).post('/api/v1/carta/categorias').set('Cookie', barista).send({ name: 'X' }).expect(403);
  await request(app.getHttpServer()).get('/api/v1/promociones').set('Cookie', barista).expect(403);
});

test('los DTO rechazan datos inválidos con 400', integration, async () => {
  await request(app.getHttpServer()).post('/api/v1/comandas').set('Cookie', owner).send({ table: 'uno' }).expect(400);
  await request(app.getHttpServer()).post('/api/v1/inventario/ajustes').set('Cookie', owner)
    .send({ ingredientId: 'no-uuid', quantity: 1, reason: 'x' }).expect(400);
  await request(app.getHttpServer()).post(`/api/v1/comandas/${crypto.randomUUID()}/cobrar`).set('Cookie', owner)
    .set('Idempotency-Key', crypto.randomUUID())
    .send({ tip: 0, payments: [{ medio: 'efectivo', monto: 1000 }], document: 'ticket' }).expect(400);
  await request(app.getHttpServer()).get('/api/v1/comandas?estado=rara').set('Cookie', owner).expect(400);
});

test('mesa ocupada responde 409 y cobrar una comanda vacía 422', integration, async () => {
  const server = app.getHttpServer();
  const tables = (await request(server).get('/api/v1/mesas').set('Cookie', owner).expect(200)).body as Array<{ numero: number; comandaId: string | null }>;
  const free = tables.find((table) => !table.comandaId);
  assert.ok(free);
  await request(server).post('/api/v1/comandas').set('Cookie', barista).send({ table: free.numero }).expect(400);
  await request(server).post('/api/v1/comandas').set('Cookie', barista).send({ table: free.numero, adults: 0, children: 2 }).expect(400);
  await request(server).post('/api/v1/comandas').set('Cookie', barista).send({ table: free.numero, adults: 2 }).expect(400);
  await request(server).post('/api/v1/comandas').set('Cookie', barista).send({ name: 'Ana', adults: 2, children: 0 }).expect(400);
  const opened = await request(server).post('/api/v1/comandas').set('Cookie', barista)
    .send({ table: free.numero, adults: 2, children: 1 }).expect(201);
  await request(server).post('/api/v1/comandas').set('Cookie', barista).send({ table: free.numero, adults: 1, children: 0 }).expect(409);
  await request(server).post(`/api/v1/comandas/${opened.body.id}/cobrar`).set('Cookie', barista)
    .set('Idempotency-Key', crypto.randomUUID()).send({ tip: 0, payments: [{ medio: 'efectivo', monto: 1000 }] }).expect(422);
  const open = (await request(server).get('/api/v1/comandas?estado=abierta').set('Cookie', barista).expect(200)).body as Array<{ id: string; table: number; guests?: { adults: number; children: number } }>;
  assert.equal(open.find((order) => order.id === opened.body.id)?.table, free.numero);
  assert.deepEqual(open.find((order) => order.id === opened.body.id)?.guests, { adults: 2, children: 1 });
  await request(server).delete(`/api/v1/comandas/${opened.body.id}`).set('Cookie', barista).expect(200);
  const cancelled = (await request(server).get('/api/v1/comandas?estado=anulada').set('Cookie', owner).expect(200)).body as Array<{ id: string }>;
  assert.ok(cancelled.some((order) => order.id === opened.body.id));
});

test('el dueño lista grupos, promociones, movimientos y métricas por línea', integration, async () => {
  const server = app.getHttpServer();
  const groups = await request(server).get('/api/v1/adicionales/grupos').set('Cookie', owner).expect(200);
  assert.ok(Array.isArray(groups.body));
  const promos = await request(server).get('/api/v1/promociones').set('Cookie', owner).expect(200);
  assert.ok(promos.body.every((promo: { weekdays: unknown }) => Array.isArray(promo.weekdays)));
  const ingredients = await request(server).get('/api/v1/inventario/insumos').set('Cookie', owner).expect(200);
  await request(server).get(`/api/v1/inventario/movimientos?insumoId=${ingredients.body[0].id}`).set('Cookie', owner).expect(200);
  await request(server).get(`/api/v1/inventario/movimientos?insumoId=${ingredients.body[0].id}`).set('Cookie', barista).expect(403);
  await request(server).delete(`/api/v1/inventario/insumos/${ingredients.body[0].id}`).set('Cookie', barista).expect(403);
  await request(server).delete('/api/v1/inventario/insumos/no-es-uuid').set('Cookie', owner).expect(400);
  const metrics = await request(server).get('/api/v1/dashboard/carta').set('Cookie', owner).expect(200);
  assert.ok(Array.isArray(metrics.body.products) && Array.isArray(metrics.body.lines));
  const overview = await request(server).get('/api/v1/dashboard/resumen?desde=2026-12-01&hasta=2026-12-07').set('Cookie', owner).expect(200);
  assert.deepEqual([overview.body.compareFrom, overview.body.compareTo], ['2026-11-24', '2026-11-30']);
  await request(server).get('/api/v1/dashboard/inventario').set('Cookie', owner).expect(200);
  await request(server).get('/api/v1/dashboard/inventario').set('Cookie', barista).expect(403);
  await request(server).get('/api/v1/dashboard/resumen?desde=19-12-2026').set('Cookie', owner).expect(400);
  await request(server).get('/api/v1/dashboard/resumen?otro=1').set('Cookie', owner).expect(400);
  const recent = await request(server).get(`/api/v1/ventas?desde=2000-01-01T00:00:00Z&hasta=2100-01-01T00:00:00Z&limite=2`).set('Cookie', owner).expect(200);
  assert.ok(recent.body.length <= 2);
  await request(server).get('/api/v1/ventas?desde=2000-01-01T00:00:00Z&hasta=2100-01-01T00:00:00Z&limite=0').set('Cookie', owner).expect(400);
});

test('el dueño agrega y quita mesas; el barista no puede', integration, async () => {
  const server = app.getHttpServer();
  await request(server).post('/api/v1/mesas').set('Cookie', barista).expect(403);
  const added = (await request(server).post('/api/v1/mesas').set('Cookie', owner).expect(201)).body as { id: string; numero: number; activa: boolean };
  assert.equal(added.activa, true);
  const opened = await request(server).post('/api/v1/comandas').set('Cookie', barista).send({ table: added.numero, adults: 2, children: 0 }).expect(201);
  await request(server).delete(`/api/v1/mesas/${added.id}`).set('Cookie', owner).expect(409);
  await request(server).delete(`/api/v1/comandas/${opened.body.id}`).set('Cookie', barista).expect(200);
  await request(server).delete(`/api/v1/mesas/${added.id}`).set('Cookie', barista).expect(403);
  await request(server).delete(`/api/v1/mesas/${added.id}`).set('Cookie', owner).expect(204);
  await request(server).post('/api/v1/comandas').set('Cookie', barista).send({ table: added.numero, adults: 2, children: 0 }).expect(400);
  const again = (await request(server).post('/api/v1/mesas').set('Cookie', owner).expect(201)).body as { numero: number };
  assert.equal(again.numero, added.numero);
  const id = (await request(server).get('/api/v1/mesas').set('Cookie', owner).expect(200)).body
    .find((t: { numero: number }) => t.numero === again.numero).id as string;
  await request(server).delete(`/api/v1/mesas/${id}`).set('Cookie', owner).expect(204);
  await request(server).delete(`/api/v1/mesas/${crypto.randomUUID()}`).set('Cookie', owner).expect(404);
});
