import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { of, throwError, lastValueFrom } from 'rxjs';
import { Reflector } from '@nestjs/core';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { CartaCache, CartaCacheInterceptor, InvalidatesCarta } from '../src/modules/carta/carta-cache.js';
import type { CatalogSnapshot } from '../src/modules/carta/carta.repository.js';
import { priceRows } from '../src/modules/carta/carta-write.repository.js';

const snapshot = (tag: string) => ({ tag } as unknown as CatalogSnapshot);
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

test('la caché lee una vez y reparte la misma lectura a quienes llegan mientras carga', async () => {
  const cache = new CartaCache();
  let loads = 0;
  const pending = deferred<CatalogSnapshot>();
  const load = () => { loads++; return pending.promise; };
  const a = cache.get(load);
  const b = cache.get(load);
  pending.resolve(snapshot('v1'));
  assert.equal(await a, await b);
  assert.equal(await cache.get(load), await a);
  assert.equal(loads, 1);
});

test('invalidar descarta la copia y una lectura que empezó antes no guarda datos viejos', async () => {
  const cache = new CartaCache();
  const slow = deferred<CatalogSnapshot>();
  const old = cache.get(() => slow.promise);
  cache.invalidate(); // llega un cambio mientras la lectura vieja sigue en camino
  slow.resolve(snapshot('viejo'));
  assert.equal((await old as unknown as { tag: string }).tag, 'viejo');
  const next = await cache.get(async () => snapshot('nuevo'));
  assert.equal((next as unknown as { tag: string }).tag, 'nuevo');
});

test('sin aviso de la base la copia dura poco y después se vuelve a leer', async () => {
  mock.timers.enable({ apis: ['Date'], now: 0 });
  try {
    const cache = new CartaCache();
    let loads = 0;
    const load = async () => { loads++; return snapshot(`v${loads}`); };
    await cache.get(load);
    mock.timers.tick(9_000);
    await cache.get(load);
    assert.equal(loads, 1);
    mock.timers.tick(2_000);
    await cache.get(load);
    assert.equal(loads, 2);
  } finally { mock.timers.reset(); }
});

test('si la lectura falla no queda nada guardado y el siguiente intento vuelve a leer', async () => {
  const cache = new CartaCache();
  await assert.rejects(() => cache.get(async () => { throw new Error('sin conexión'); }));
  const value = await cache.get(async () => snapshot('ok'));
  assert.equal((value as unknown as { tag: string }).tag, 'ok');
});

class Marked { @InvalidatesCarta() write() { return 'ok'; } plain() { return 'ok'; } }
const context = (method: string, handler: () => unknown) => ({
  getHandler: () => handler, getClass: () => Marked, getType: () => 'http',
  switchToHttp: () => ({ getRequest: () => ({ method }) }),
}) as unknown as ExecutionContext;

test('las escrituras marcadas invalidan la carta al terminar, aunque fallen; las lecturas no', async () => {
  const cache = new CartaCache();
  let invalidations = 0;
  cache.invalidate = () => { invalidations++; };
  const interceptor = new CartaCacheInterceptor(cache, new Reflector());
  const ok: CallHandler = { handle: () => of('ok') };
  const failing: CallHandler = { handle: () => throwError(() => new Error('409')) };
  await lastValueFrom(interceptor.intercept(context('POST', Marked.prototype.write), ok));
  assert.equal(invalidations, 1);
  await assert.rejects(() => lastValueFrom(interceptor.intercept(context('PATCH', Marked.prototype.write), failing)));
  assert.equal(invalidations, 2);
  await lastValueFrom(interceptor.intercept(context('GET', Marked.prototype.write), ok));
  await lastValueFrom(interceptor.intercept(context('POST', Marked.prototype.plain), ok));
  assert.equal(invalidations, 2);
});

test('guardar solo agrega precio cuando cambia el monto o la disponibilidad', () => {
  const latest = new Map([
    ['a:servir', { monto: 2000, disponible: true }],
    ['a:llevar', { monto: 2200, disponible: true }],
    ['b:servir', { monto: 0, disponible: false }],
  ]);
  const rows = priceRows([
    { presentationId: 'a', prices: { servir: 2000, llevar: 2500 } }, // igual / sube
    { presentationId: 'b', prices: {} },                              // ya no se vendía: nada
    { presentationId: 'c', prices: { servir: 1000 } },                // nueva: solo servir
  ], latest);
  assert.deepEqual(rows, [
    { presentacion_id: 'a', modalidad: 'llevar', monto: 2500, disponible: true },
    { presentacion_id: 'c', modalidad: 'servir', monto: 1000, disponible: true },
  ]);
  // Dejar de vender para llevar guarda un precio no disponible.
  assert.deepEqual(priceRows([{ presentationId: 'a', prices: { servir: 2000 } }], latest),
    [{ presentacion_id: 'a', modalidad: 'llevar', monto: 0, disponible: false }]);
});
