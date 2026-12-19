import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integration, isolatedProduct, services, userId } from './helpers.js';

const stockOf = async (s: ReturnType<typeof services>, id: string) =>
  (await s.inventory.ingredients()).find((item) => item.id === id)!.stock;

test('cobro guarda una venta, descuenta stock una sola vez y la anulación lo repone', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const item = await isolatedProduct(s, 18);
    await s.purchases.register({ items: [{ ingredientId: item.ingredientId, quantity: 100, unitCost: 10 }] }, user);
    const order = await s.orders.open({ table: null, name: 'Ana' }, user);
    await s.orders.addItem(order.id, { productId: item.productId, presentationId: item.presentationId, quantity: 2 });
    assert.equal((await s.inventory.ingredients()).find((row) => row.id === item.ingredientId)?.committed, 36);
    const key = crypto.randomUUID();
    const payments = [{ medio: 'efectivo' as const, monto: 3000 }, { medio: 'tarjeta' as const, monto: 1500 }];
    const charged = await s.sales.charge(order.id, key, { tip: 500, payments, document: 'factura' }, user);
    assert.equal(charged.total, 4500);
    assert.deepEqual(charged.missingIngredients, []);
    const repeated = await s.sales.charge(order.id, key, { tip: 500, payments, document: 'factura' }, user);
    assert.equal(repeated.saleId, charged.saleId);
    assert.equal(await stockOf(s, item.ingredientId), 64);
    const sale = await s.sales.sale(charged.saleId);
    assert.deepEqual(sale.payments, payments);
    assert.equal(sale.document, 'factura');
    assert.equal(sale.lines[0].unitCost, 180);
    await s.sales.cancel(charged.saleId, user);
    assert.equal(await stockOf(s, item.ingredientId), 100);
    await assert.rejects(s.sales.cancel(charged.saleId, user), /ya anulada/);
  } finally { await s.db.destroy(); }
});

test('los pagos que no suman el total se rechazan con 422', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const item = await isolatedProduct(s, 1);
    const order = await s.orders.open({ table: null, name: 'Luis' }, user);
    await s.orders.addItem(order.id, { productId: item.productId, presentationId: item.presentationId, quantity: 1 });
    await assert.rejects(s.sales.charge(order.id, crypto.randomUUID(), { tip: 0, payments: [{ medio: 'efectivo', monto: 1 }] }, user),
      (error: { status?: number }) => error.status === 422);
  } finally { await s.db.destroy(); }
});

test('si falta insumo, el cobro no se bloquea y registra el faltante', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const item = await isolatedProduct(s, 30);
    await s.purchases.register({ items: [{ ingredientId: item.ingredientId, quantity: 10, unitCost: 5 }] }, user);
    const order = await s.orders.open({ table: null, name: 'Faltante' }, user);
    await s.orders.addItem(order.id, { productId: item.productId, presentationId: item.presentationId, quantity: 1 });
    const charged = await s.sales.charge(order.id, crypto.randomUUID(), { tip: 0, payments: [{ medio: 'tarjeta', monto: item.price }] }, user);
    assert.deepEqual(charged.missingIngredients, [item.ingredientId]);
    assert.equal((await s.sales.sale(charged.saleId)).document, 'boleta');
    assert.equal(await stockOf(s, item.ingredientId), 0);
    const moves = await s.inventory.movements(item.ingredientId);
    const missing = moves.find((move) => move.reason === 'faltante al cobrar');
    assert.equal(missing?.qty, -20);
    await s.sales.cancel(charged.saleId, user);
    assert.equal(await stockOf(s, item.ingredientId), 10);
  } finally { await s.db.destroy(); }
});

test('dos tablets cobrando a la vez: una sola venta por comanda y el lote se descuenta sin carreras', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const item = await isolatedProduct(s, 3);
    await s.purchases.register({ items: [{ ingredientId: item.ingredientId, quantity: 10, unitCost: 1 }] }, user);
    const same = await s.orders.open({ table: null, name: 'Doble' }, user);
    await s.orders.addItem(same.id, { productId: item.productId, presentationId: item.presentationId, quantity: 1 });
    const pay = [{ medio: 'efectivo' as const, monto: item.price }];
    const results = await Promise.allSettled([
      s.sales.charge(same.id, crypto.randomUUID(), { tip: 0, payments: pay }, user),
      s.sales.charge(same.id, crypto.randomUUID(), { tip: 0, payments: pay }, user),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    assert.equal((rejected.reason as { status?: number }).status, 409);
    const others = await Promise.all([1, 2].map(async (n) => {
      const order = await s.orders.open({ table: null, name: `Paralelo ${n}` }, user);
      await s.orders.addItem(order.id, { productId: item.productId, presentationId: item.presentationId, quantity: 1 });
      return order.id;
    }));
    await Promise.all(others.map((id) => s.sales.charge(id, crypto.randomUUID(), { tip: 0, payments: pay }, user)));
    assert.equal(await stockOf(s, item.ingredientId), 1);
  } finally { await s.db.destroy(); }
});

test('ajuste suma un lote y la merma descuenta FIFO sin pasar del stock', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const item = await isolatedProduct(s, 1);
    await s.inventory.adjust(item.ingredientId, 50, 'conteo semanal', user);
    await s.inventory.adjust(item.ingredientId, -20, 'leche cortada', user);
    assert.equal(await stockOf(s, item.ingredientId), 30);
    await assert.rejects(s.inventory.adjust(item.ingredientId, -31, 'demasiado', user), (error: { status?: number }) => error.status === 400);
    assert.deepEqual((await s.inventory.movements(item.ingredientId)).map((move) => move.type).sort(), ['ajuste', 'merma']);
  } finally { await s.db.destroy(); }
});

test('los lotes con vencimiento se listan con saldo, fecha de compra y en orden FIFO', integration, async () => {
  const s = services();
  try {
    const user = await userId(s.db);
    const { id } = await s.inventory.create({ name: `Crema prueba ${crypto.randomUUID().slice(0, 8)}`, unit: 'ml', minStock: 1, perishable: true });
    await s.purchases.register({ items: [{ ingredientId: id, quantity: 500, unitCost: 5, expires: '2031-03-10' }] }, user);
    await s.purchases.register({ items: [{ ingredientId: id, quantity: 300, unitCost: 5, expires: '2031-03-02' }] }, user);
    await s.purchases.register({ items: [{ ingredientId: id, quantity: 200, unitCost: 5, expires: '2031-03-20' }] }, user);
    await s.inventory.adjust(id, -300, 'se cortó', user); // la merma agota el lote que vence antes
    const lots = (await s.inventory.ingredients()).find((item) => item.id === id)!.lots;
    assert.deepEqual(lots.map((lot) => [lot.expires, lot.qty]), [['2031-03-10', 500], ['2031-03-20', 200]]);
    assert.ok(lots.every((lot) => lot.id && lot.receivedAt && !Number.isNaN(Date.parse(lot.receivedAt))));
  } finally { await s.db.destroy(); }
});
