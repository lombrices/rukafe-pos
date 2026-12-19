import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integration, isolatedProduct, services, userId } from './helpers.js';

test('eliminar un insumo lo desactiva, lo quita de las recetas y conserva su historial', integration, async () => {
  const s = services();
  try {
    const { ingredientId, productId } = await isolatedProduct(s, 10);
    await s.inventory.adjust(ingredientId, 50, 'conteo inicial', await userId(s.db));
    const result = await s.inventory.deactivate(ingredientId);
    assert.equal(result.recipeLinesRemoved, 1);
    const row = await s.db.selectFrom('insumo').selectAll().where('id', '=', ingredientId).executeTakeFirstOrThrow();
    assert.equal(row.activo, false);
    assert.equal((await s.inventory.ingredients()).find((item) => item.id === ingredientId)?.active, false);
    const product = (await s.carta.getCarta()).products.find((item) => item.id === productId);
    assert.deepEqual(product?.presentations[0].recipe.servir, []);
    assert.equal((await s.inventory.movements(ingredientId)).length, 1);

    // Crear otro con el mismo nombre y unidad reactiva el antiguo; con otra unidad, avisa.
    await assert.rejects(s.inventory.create({ name: row.nombre, unit: 'ml', minStock: 1, perishable: false }), /Ya existe/);
    const again = await s.inventory.create({ name: row.nombre, unit: 'g', minStock: 7, perishable: true });
    assert.equal(again.id, ingredientId);
    const revived = await s.db.selectFrom('insumo').selectAll().where('id', '=', ingredientId).executeTakeFirstOrThrow();
    assert.equal(revived.activo, true);
    assert.equal(Number(revived.stock_minimo), 7);
    await assert.rejects(s.inventory.create({ name: row.nombre, unit: 'g', minStock: 1, perishable: false }), /Ya existe/);
  } finally { await s.db.destroy(); }
});

test('editar un insumo cambia nombre, mínimo y perecible; un nombre repetido responde 400', integration, async () => {
  const s = services();
  try {
    const { ingredientId } = await isolatedProduct(s, 1);
    const other = await isolatedProduct(s, 1);
    const name = `Insumo editado ${crypto.randomUUID().slice(0, 8)}`;
    await s.inventory.update(ingredientId, { name: `  ${name} `, minStock: 3, perishable: true });
    const row = await s.db.selectFrom('insumo').selectAll().where('id', '=', ingredientId).executeTakeFirstOrThrow();
    assert.equal(row.nombre, name);
    assert.equal(Number(row.stock_minimo), 3);
    assert.equal(row.perecible, true);
    await assert.rejects(s.inventory.update(other.ingredientId, { name }), /Ya existe/);
  } finally { await s.db.destroy(); }
});

test('eliminar un insumo que no existe responde 404', integration, async () => {
  const s = services();
  try {
    await assert.rejects(s.inventory.deactivate(crypto.randomUUID()), /no encontrado/);
  } finally { await s.db.destroy(); }
});
