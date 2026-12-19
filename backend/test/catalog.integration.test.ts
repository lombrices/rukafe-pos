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

test('eliminar categoría borra los productos sin historial y archiva los que tienen',
  integration, async () => {
    const { db, carta: read, cartaWrite: write } = services();
    try {
      const suffix = crypto.randomUUID().slice(0, 8);
      const draft = (name: string, categoryId: string) => ({ name, categoryId, seasonal: false, active: true,
        optionGroupIds: [], presentations: [{ name: 'Unidad', prices: { servir: 1000 }, recipe: { servir: [] } }] });
      // Categoría vacía o con productos nunca usados: desaparece de la base.
      const empty = await write.createCategory(`Vacía ${suffix}`);
      const unused = await write.saveProduct(draft(`Sin uso ${suffix}`, empty.id));
      await write.deleteCategory(empty.id);
      assert.equal(await db.selectFrom('categoria').select('id').where('id', '=', empty.id).executeTakeFirst(), undefined);
      assert.equal(await db.selectFrom('producto').select('id').where('id', '=', unused.id).executeTakeFirst(), undefined);

      // Un producto con historial (estuvo en una promoción ya apagada) se archiva y la categoría queda archivada.
      const name = `Con historial ${suffix}`;
      const category = await write.createCategory(name);
      const fresh = await write.saveProduct(draft(`Nuevo ${suffix}`, category.id));
      const used = await write.saveProduct(draft(`Usado ${suffix}`, category.id));
      const presentation = (await read.getCarta()).products.find((row) => row.id === used.id)!.presentations[0];
      const promo = await db.insertInto('promocion').values({ nombre: `Promo ${suffix}`, monto: 500, activa: false })
        .returning('id').executeTakeFirstOrThrow();
      await db.insertInto('promocion_item').values({ promocion_id: promo.id, presentacion_id: presentation.id, cantidad: 1 }).execute();
      await write.deleteCategory(category.id);
      const after = await read.getCarta();
      assert.ok(!after.categories.some((row) => row.id === category.id));
      assert.equal(await db.selectFrom('producto').select('id').where('id', '=', fresh.id).executeTakeFirst(), undefined);
      const stored = await db.selectFrom('producto').select(['activo', 'archivado_en']).where('id', '=', used.id).executeTakeFirstOrThrow();
      assert.equal(stored.activo, false);
      assert.ok(stored.archivado_en);
      await assert.rejects(() => write.deleteCategory(category.id), { name: 'NotFoundException' });
      // Crear otra con el mismo nombre recupera la archivada, vacía.
      const again = await write.createCategory(name);
      assert.equal(again.id, category.id);
      assert.ok((await read.getCarta()).categories.some((row) => row.id === category.id));
      assert.ok(!(await read.getCarta()).products.some((row) => row.categoryId === category.id && !row.archived));
      await db.deleteFrom('promocion').where('id', '=', promo.id).execute();
    } finally { await db.destroy(); }
  });

test('guardar adicionales en lote devuelve el grupo con sus ids y reutiliza el nombre de uno quitado',
  integration, async () => {
    const { db, carta, inventory, groups } = services();
    try {
      const suffix = crypto.randomUUID().slice(0, 8);
      const ingredient = await inventory.create({ name: `Insumo adicional ${suffix}`, unit: 'ml', minStock: 1, perishable: false });
      const recipe = [{ ingredientId: ingredient.id, qty: 15 }];
      const created = await groups.save({ name: ` Syrups ${suffix} `, min: 0, max: 2, options: [
        { name: 'Vainilla', price: 500, recipe }, { name: 'Caramelo ', price: 600, recipe: [] }] });
      assert.equal(created.name, `Syrups ${suffix}`);
      assert.deepEqual(created.options.map((option) => option.name), ['Vainilla', 'Caramelo']);
      assert.ok(created.options.every((option) => option.id));
      const [vainilla, caramelo] = created.options;
      // Agrega uno, quita Caramelo y cambia la receta y el precio de Vainilla.
      const edited = await groups.save({ id: created.id, name: created.name, min: 0, max: 2, options: [
        { id: vainilla.id, name: 'Vainilla', price: 700, recipe: [{ ingredientId: ingredient.id, qty: 20 }] },
        { name: 'Avellana', price: 500, recipe }] });
      assert.equal(edited.options[0].id, vainilla.id);
      const stored = (await carta.getCarta()).optionGroups.find((group) => group.id === created.id);
      assert.ok(stored);
      assert.deepEqual(stored.options.map((option) => [option.name, option.price, option.recipe]).sort(),
        [['Avellana', 500, recipe], ['Vainilla', 700, [{ ingredientId: ingredient.id, qty: 20 }]]]);
      // Volver a agregar Caramelo, sin id, reactiva su fila en vez de chocar con el nombre único.
      const again = await groups.save({ id: created.id, name: created.name, min: 0, max: 3, options: [
        ...edited.options, { name: 'Caramelo', price: 650, recipe: [] }] });
      assert.equal(again.options[2].id, caramelo.id);
      const rows = await db.selectFrom('opcion').select(['nombre', 'activo', 'monto']).where('grupo_opcion_id', '=', created.id)
        .orderBy('nombre').execute();
      assert.deepEqual(rows, [{ nombre: 'Avellana', activo: true, monto: 500 }, { nombre: 'Caramelo', activo: true, monto: 650 },
        { nombre: 'Vainilla', activo: true, monto: 700 }]);
      await groups.disable(created.id);
    } finally { await db.destroy(); }
  });
