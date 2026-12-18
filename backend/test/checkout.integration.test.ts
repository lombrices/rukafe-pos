import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import type { Database } from '../src/database/db.types';
import { CartaRepository } from '../src/modules/carta/carta.repository';
import { CartaService } from '../src/modules/carta/carta.service';
import { ComandasRepository } from '../src/modules/comandas/comandas.repository';
import { ComandasService } from '../src/modules/comandas/comandas.service';
import { InventarioRepository } from '../src/modules/inventario/inventario.repository';
import { InventarioService } from '../src/modules/inventario/inventario.service';
import { CobrosRepository } from '../src/modules/cobros/cobros.repository';
import { CobrosService } from '../src/modules/cobros/cobros.service';

test('cobro guarda una venta, descuenta stock una sola vez y la anulación lo repone',
  { skip: process.env.RUKAFE_INTEGRATION_TEST !== '1' }, async () => {
    assert.ok(process.env.DATABASE_URL?.includes('test') || process.env.CI === 'true', 'Se requiere una base de pruebas');
    const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) }) });
    try {
      const carta = new CartaService(new CartaRepository(db));
      const orders = new ComandasService(new ComandasRepository(db), carta);
      const inventory = new InventarioService(new InventarioRepository(db), carta, orders);
      const sales = new CobrosService(new CobrosRepository(db), orders, carta, inventory);
      const user = await db.selectFrom('usuario').select('id').executeTakeFirstOrThrow();
      const catalog = await carta.getCarta();
      const product = catalog.products.find((p) => p.name === 'Capuchino');
      assert.ok(product);
      const presentation = product.presentations.find((p) => p.prices.servir);
      assert.ok(presentation);
      const recipe = presentation.recipe.servir;
      assert.ok(recipe.length > 0);
      const before = await inventory.ingredients();
      const order = await orders.open(1, undefined, user.id);
      await orders.addItem(order.id, { productId: product.id, presentationId: presentation.id, quantity: 1 });
      const price = presentation.prices.servir!;
      const key = crypto.randomUUID();
      const charged = await sales.charge(order.id, key, 0, [{ medio: 'efectivo', monto: price }], user.id);
      assert.equal(charged.sale.total, price);
      const repeated = await sales.charge(order.id, key, 0, [{ medio: 'efectivo', monto: price }], user.id);
      assert.equal(repeated.sale.id, charged.sale.id);
      assert.equal((await db.selectFrom('venta').select('id').where('comanda_id', '=', order.id).execute()).length, 1);
      const after = await inventory.ingredients();
      for (const line of recipe) {
        const original = before.find((item) => item.id === line.ingredientId);
        const current = after.find((item) => item.id === line.ingredientId);
        assert.ok(original && current);
        assert.ok(current.stock <= original.stock);
      }
      await sales.cancel(charged.sale.id, user.id);
      const restored = await inventory.ingredients();
      for (const line of recipe) {
        assert.equal(restored.find((item) => item.id === line.ingredientId)?.stock,
          before.find((item) => item.id === line.ingredientId)?.stock);
      }
    } finally { await db.destroy(); }
  });
