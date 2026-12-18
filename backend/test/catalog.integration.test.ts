import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import type { Database } from '../src/database/db.types';
import { CartaRepository } from '../src/modules/carta/carta.repository';
import { CartaService } from '../src/modules/carta/carta.service';
import { CartaWriteRepository } from '../src/modules/carta/carta-write.repository';
import { CartaWriteService } from '../src/modules/carta/carta-write.service';

test('editar producto conserva el historial de precios y desactiva presentaciones retiradas',
  { skip: process.env.RUKAFE_INTEGRATION_TEST !== '1' }, async () => {
    assert.ok(process.env.DATABASE_URL?.includes('test') || process.env.CI === 'true', 'Se requiere una base de pruebas');
    const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) }) });
    try {
      const read = new CartaService(new CartaRepository(db));
      const write = new CartaWriteService(new CartaWriteRepository(db));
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
