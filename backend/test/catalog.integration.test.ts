import { test } from 'node:test';
import assert from 'node:assert/strict';
import { integration, services } from './helpers.js';

test('editar producto conserva el historial de precios y desactiva presentaciones retiradas',
  integration, async () => {
    const { db, carta: read, cartaWrite: write } = services();
    try {
      const category = (await read.getCarta()).categories.find((row) => row.id !== 'promociones');
      assert.ok(category);
      const name = `Prueba ${crypto.randomUUID()}`;
      const created = await write.saveProduct({ name, categoryId: category.id, seasonal: false, active: true,
        optionGroupIds: [], presentations: [{ name: 'Taza', prices: { servir: 1000, llevar: 1200 },
          recipe: { servir: [] } }, { name: 'Grande', prices: { servir: 1500 }, recipe: { servir: [] } }] });
      const first = (await read.getCarta()).products.find((row) => row.id === created.id);
      assert.ok(first);
      assert.equal(first.presentations.length, 2);
      const updated = await write.saveProduct({ id: created.id, name, categoryId: category.id, seasonal: false, active: true,
        optionGroupIds: [], presentations: [{ ...first.presentations[0], prices: { servir: 1300 } }] });
      assert.equal(updated.id, created.id);
      const second = (await read.getCarta()).products.find((row) => row.id === created.id);
      assert.ok(second);
      assert.equal(second.presentations.length, 1);
      assert.equal(second.presentations[0].prices.servir, 1300);
      assert.equal(second.presentations[0].prices.llevar, undefined);
      assert.equal((await db.selectFrom('precio').select('id').where('presentacion_id', '=', first.presentations[0].id).execute()).length, 4);
    } finally { await db.destroy(); }
  });

test('eliminar producto lo archiva sin borrar sus presentaciones ni permitir reactivarlo',
  integration, async () => {
    const { db, carta: read, cartaWrite: write } = services();
    try {
      const category = (await read.getCarta()).categories.find((row) => row.id !== 'promociones');
      assert.ok(category);
      const created = await write.saveProduct({ name: `Archivado ${crypto.randomUUID()}`,
        categoryId: category.id, seasonal: false, active: true, optionGroupIds: [],
        presentations: [{ name: 'Unidad', prices: { servir: 1000 }, recipe: { servir: [] } }] });
      const before = (await read.getCarta()).products.find((row) => row.id === created.id);
      assert.ok(before);
      await write.archiveProduct(created.id);
      const after = (await read.getCarta()).products.find((row) => row.id === created.id);
      assert.equal(after?.archived, true);
      assert.equal(after?.active, false);
      assert.equal(after?.presentations[0]?.id, before.presentations[0].id);
      const stored = await db.selectFrom('producto').select(['activo', 'archivado_en'])
        .where('id', '=', created.id).executeTakeFirstOrThrow();
      assert.equal(stored.activo, false);
      assert.ok(stored.archivado_en);
      await assert.rejects(() => write.setActive(created.id, true), { name: 'NotFoundException' });
    } finally { await db.destroy(); }
  });
