import assert from 'node:assert/strict';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Database } from '../src/database/db.types.js';
import { AdicionalesRepository } from '../src/modules/adicionales/adicionales.repository.js';
import { AdicionalesService } from '../src/modules/adicionales/adicionales.service.js';
import { CartaRepository } from '../src/modules/carta/carta.repository.js';
import { CartaService } from '../src/modules/carta/carta.service.js';
import { CartaWriteRepository } from '../src/modules/carta/carta-write.repository.js';
import { CartaWriteService } from '../src/modules/carta/carta-write.service.js';
import { ComandasRepository } from '../src/modules/comandas/comandas.repository.js';
import { ComandasService } from '../src/modules/comandas/comandas.service.js';
import { ComprasRepository } from '../src/modules/compras/compras.repository.js';
import { ComprasService } from '../src/modules/compras/compras.service.js';
import { InventarioRepository } from '../src/modules/inventario/inventario.repository.js';
import { InventarioService } from '../src/modules/inventario/inventario.service.js';
import { CobrosRepository } from '../src/modules/cobros/cobros.repository.js';
import { CobrosService } from '../src/modules/cobros/cobros.service.js';
import { DashboardRepository } from '../src/modules/dashboard/dashboard.repository.js';
import { DashboardService } from '../src/modules/dashboard/dashboard.service.js';

export const integration = { skip: process.env.RUKAFE_INTEGRATION_TEST !== '1' };

/** Arma los services contra la base de pruebas, sin Nest, para probar transacciones reales. */
export function services() {
  assert.ok(process.env.DATABASE_URL?.includes('test') || process.env.CI === 'true', 'Se requiere una base de pruebas');
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: process.env.DATABASE_URL }) }) });
  const carta = new CartaService(new CartaRepository(db));
  const cartaWrite = new CartaWriteService(new CartaWriteRepository(db));
  const orders = new ComandasService(new ComandasRepository(db), carta);
  const inventory = new InventarioService(new InventarioRepository(db), carta, orders);
  const purchases = new ComprasService(new ComprasRepository(db));
  const sales = new CobrosService(new CobrosRepository(db), orders, carta, inventory);
  const dashboard = new DashboardService(new DashboardRepository(db));
  const groups = new AdicionalesService(new AdicionalesRepository(db));
  return { db, carta, cartaWrite, orders, inventory, purchases, sales, dashboard, groups };
}

/** Crea un insumo y un producto que consume `qty` de él, para aislar cada prueba del resto de la carta. */
export async function isolatedProduct(s: ReturnType<typeof services>, qty: number, price = 2000) {
  const suffix = crypto.randomUUID().slice(0, 8);
  const ingredient = await s.inventory.create({ name: `Insumo prueba ${suffix}`, unit: 'g', minStock: 1, perishable: false });
  const category = (await s.carta.getCarta()).categories.find((row) => row.id !== 'promociones');
  assert.ok(category);
  const product = await s.cartaWrite.saveProduct({ name: `Producto prueba ${suffix}`, categoryId: category.id,
    seasonal: false, active: true, optionGroupIds: [], presentations: [{ name: 'Taza', prices: { servir: price, llevar: price },
      recipe: { servir: [{ ingredientId: ingredient.id, qty }] } }] });
  const presentation = (await s.carta.getCarta()).products.find((row) => row.id === product.id)!.presentations[0];
  return { ingredientId: ingredient.id, productId: product.id, presentationId: presentation.id, price };
}

export async function userId(db: Kysely<Database>) {
  return (await db.selectFrom('usuario').select('id').executeTakeFirstOrThrow()).id;
}
