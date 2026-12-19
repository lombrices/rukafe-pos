import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { addDays, parseYmd, ymd } from '@rukafe/domain/rules/dates';
import { localToday } from '../src/common/local-time.js';
import { integration, isolatedProduct, services, userId } from './helpers.js';

type S = ReturnType<typeof services>;

/** Un día del pasado distinto en cada corrida, para que las ventas de otras pruebas no se mezclen. */
const isolatedDay = () => ymd(addDays(new Date(2001, 0, 1), Math.floor(Math.random() * 6000)));

/** Mueve la venta a un día y hora locales de Chile. */
const moveSale = (s: S, saleId: string, day: string, time: string) =>
  sql`UPDATE venta SET vendida_en = (${`${day} ${time}`}::timestamp AT TIME ZONE 'America/Santiago') WHERE id = ${saleId}`.execute(s.db);

async function sell(s: S, user: string, item: { productId: string; presentationId: string; price: number }, qty: number,
  opts: { table?: number; tip?: number; medio?: 'efectivo' | 'tarjeta'; document?: 'boleta' | 'factura' } = {}) {
  const order = await s.orders.open(opts.table ? { table: opts.table, adults: 2, children: 1 } : { table: null, name: 'Dashboard' }, user);
  // Como en Vender: se agrega igual aunque falte stock, para registrar el faltante al cobrar.
  await s.orders.addItem(order.id, { productId: item.productId, presentationId: item.presentationId, quantity: qty }, true);
  const total = item.price * qty + (opts.tip ?? 0);
  return s.sales.charge(order.id, crypto.randomUUID(), { tip: opts.tip ?? 0, payments: [{ medio: opts.medio ?? 'efectivo', monto: total }],
    document: opts.document }, user);
}

test('el Dashboard calcula el Resumen y la Carta en PostgreSQL con días y horas de Chile', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const day = isolatedDay();
    const table = 900 + Math.floor(Math.random() * 9000);
    await s.db.insertInto('mesa').values({ numero: table }).execute();
    const item = await isolatedProduct(s, 10, 2000);
    const purchase = await s.purchases.register({ items: [{ ingredientId: item.ingredientId, quantity: 100, unitCost: 10 }] }, user);
    await s.db.updateTable('compra').set({ comprada_en: day }).where('id', '=', purchase.id).execute();

    const dine = await sell(s, user, item, 2, { table, tip: 400, medio: 'tarjeta', document: 'factura' });
    const late = await sell(s, user, item, 1);
    const cancelled = await sell(s, user, item, 1);
    await moveSale(s, dine.saleId, day, '12:30:00');
    // 23:30 en Chile ya es el día siguiente en UTC: debe contar en `day`.
    await moveSale(s, late.saleId, day, '23:30:00');
    await moveSale(s, cancelled.saleId, day, '13:00:00');
    await s.sales.cancel(cancelled.saleId, user);

    const o = await s.dashboard.overview({ desde: day, hasta: day });
    assert.equal(o.from, day);
    assert.equal(o.compareFrom, ymd(addDays(parseYmd(day), -1)));
    assert.deepEqual({ ...o.current }, {
      revenue: 6000, tickets: 2, avgTicket: 3000, tips: 400, margin: 5700, marginPct: 0.95,
      perPerson: 1333, people: 3,
      modes: { servir: { tickets: 1, revenue: 4000 }, llevar: { tickets: 1, revenue: 2000 } },
    });
    assert.equal(o.previous.tickets, 0);
    assert.equal(o.previous.perPerson, null);
    assert.deepEqual(o.star, { name: (await s.carta.getCarta()).products.find((p) => p.id === item.productId)!.name, units: 3 });
    assert.equal(o.byHour[0].hour, 10);
    assert.equal(o.byHour.at(-1)!.hour, 23);
    assert.equal(o.byHour.find((h) => h.hour === 12)!.revenue, 4000);
    assert.equal(o.byHour.find((h) => h.hour === 23)!.revenue, 2000);
    assert.deepEqual(o.payments, { tarjeta: 4400, efectivo: 2000 });
    assert.deepEqual(o.documents, { boleta: { tickets: 1, total: 2000 }, factura: { tickets: 1, total: 4400 } });
    assert.equal(o.incompleteCostSales, 0);
    // Período pasado: 4 semanas que terminan ese día; 6.000 / 4 apariciones del mismo día de la semana.
    assert.equal(o.weekdayTo, day);
    const weekday = (parseYmd(day).getDay() + 6) % 7;
    assert.equal(o.byWeekday[weekday].avg, 1500);
    assert.equal(o.slowWeekday, weekday);

    const same = await s.dashboard.overview({ desde: day, hasta: day, compararDesde: day, compararHasta: day });
    assert.deepEqual(same.previous, same.current);

    const menu = await s.dashboard.menu({ desde: day, hasta: day });
    const product = menu.products.find((p) => p.id === item.productId);
    assert.deepEqual(product && { units: product.units, revenue: product.revenue, margin: product.margin }, { units: 3, revenue: 6000, margin: 5700 });
    assert.equal(menu.lines.reduce((sum, l) => sum + l.revenue, 0), 6000);
    assert.equal(menu.categories.reduce((sum, c) => sum + c.revenue, 0), 6000);
    assert.deepEqual(menu.sizes, [{ name: 'Taza', units: 3, revenue: 6000 }]);
    assert.ok(!menu.unsold.some((p) => p.id === item.productId));
    const otherDay = ymd(addDays(parseYmd(day), 1));
    assert.ok((await s.dashboard.menu({ desde: otherDay, hasta: otherDay })).unsold.some((p) => p.id === item.productId));

    const inv = await s.dashboard.inventory({ desde: day, hasta: day });
    assert.equal(inv.revenue, 6000);
    assert.ok(inv.purchases >= 1000);
  } finally { await s.db.destroy(); }
});

test('el Dashboard muestra faltantes, mermas, lotes por vencer y bajo mínimo', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const day = isolatedDay();
    const item = await isolatedProduct(s, 30, 2000);
    const soon = ymd(addDays(parseYmd(localToday()), 3));
    await s.purchases.register({ items: [{ ingredientId: item.ingredientId, quantity: 10, unitCost: 5, expires: soon }] }, user);
    const short = await sell(s, user, item, 1);
    await moveSale(s, short.saleId, day, '11:00:00');

    assert.equal((await s.dashboard.overview({ desde: day, hasta: day })).incompleteCostSales, 1);
    const past = await s.dashboard.inventory({ desde: day, hasta: day });
    assert.deepEqual(past.shortages.find((r) => r.ingredientId === item.ingredientId),
      { ingredientId: item.ingredientId, name: past.shortages.find((r) => r.ingredientId === item.ingredientId)!.name,
        unit: 'g', reason: 'Faltante al cobrar', qty: 20, value: 100 });

    // Repone stock con vencimiento cercano y registra una merma hoy.
    await s.purchases.register({ items: [{ ingredientId: item.ingredientId, quantity: 50, unitCost: 4, expires: soon }] }, user);
    await s.inventory.adjust(item.ingredientId, -5, 'Se cayó', user);
    const today = localToday();
    const now = await s.dashboard.inventory({ desde: today, hasta: today });
    assert.deepEqual(now.losses.find((r) => r.ingredientId === item.ingredientId && r.reason === 'Se cayó')?.qty, 5);
    assert.equal(now.losses.find((r) => r.ingredientId === item.ingredientId)?.value, 20);
    const lot = now.expiring.find((l) => l.ingredientId === item.ingredientId);
    assert.deepEqual(lot && { qty: lot.qty, expires: lot.expires, value: lot.value }, { qty: 45, expires: soon, value: 180 });
    assert.ok(!now.low.some((l) => l.ingredientId === item.ingredientId));
    await s.inventory.adjust(item.ingredientId, -45, 'Vencido', user);
    assert.ok((await s.dashboard.inventory({})).low.some((l) => l.ingredientId === item.ingredientId));
  } finally { await s.db.destroy(); }
});

test('el Dashboard rechaza fechas inválidas', integration, async () => {
  const s = services();
  try {
    await assert.rejects(s.dashboard.overview({ desde: '2026-02-30', hasta: '2026-03-01' }), /AAAA-MM-DD/);
    await assert.rejects(s.dashboard.menu({ desde: '2026-03-02', hasta: '2026-03-01' }), /anterior/);
    await assert.rejects(s.dashboard.inventory({ desde: '2024-01-01', hasta: '2026-01-01' }), /366/);
  } finally { await s.db.destroy(); }
});
