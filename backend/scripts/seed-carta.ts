// Carga la carta inicial del café (packages/domain/fixtures/carta-inicial.ts) en una base de
// producción: categorías, líneas, productos con tamaños y precios, y grupos de adicionales.
// No crea insumos ni recetas: el dueño los configura después desde Carta e Inventario.
//
//   npm run db:seed-carta             carga la carta; solo si la carta de la base está vacía
//   npm run db:seed-carta -- --prueba hace toda la carga en una transacción y la deshace al final
//
// Usa MIGRATION_DATABASE_URL o DATABASE_URL, igual que db:apply. Corre db:apply antes.
import pg from 'pg';
import { productProblems } from '@rukafe/domain/rules/catalog';
import { initialCategories, initialLines, initialOptionGroups, initialProducts } from '../../packages/domain/fixtures/carta-inicial.js';
const { Client } = pg;

const dryRun = process.argv.includes('--prueba');

async function main() {
  const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL o DATABASE_URL requerido');
  const categories = initialCategories();
  const lines = initialLines();
  const groups = initialOptionGroups();
  const products = initialProducts();
  for (const product of products) {
    const problems = productProblems(product);
    if (problems.length) throw new Error(`${product.name}: ${problems.join(', ')}`);
  }

  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query('BEGIN');
    const { rows: [existing] } = await db.query<Record<string, string>>(`SELECT
      (SELECT count(*) FROM categoria) AS categorias, (SELECT count(*) FROM linea) AS lineas,
      (SELECT count(*) FROM producto) AS productos, (SELECT count(*) FROM grupo_opcion) AS adicionales,
      (SELECT count(*) FROM promocion) AS promociones`);
    const hasCatalog = Object.values(existing).some((value) => Number(value) > 0);
    if (hasCatalog && !dryRun) {
      throw new Error(`La carta de esta base no está vacía (${Object.entries(existing).map(([k, v]) => `${k}: ${v}`).join(', ')}). ` +
        'La carta inicial solo se carga una vez, en una base nueva.');
    }
    if (hasCatalog) {
      // Solo en --prueba y dentro de la transacción que se deshace: libera los nombres únicos.
      await db.query(`UPDATE categoria SET nombre = nombre || ' [prueba ' || id || ']'`);
      await db.query(`UPDATE linea SET nombre = nombre || ' [prueba ' || id || ']'`);
    }

    const categoryIds = new Map<string, string>();
    for (const [order, category] of categories.entries()) {
      const { rows } = await db.query<{ id: string }>('INSERT INTO categoria (nombre, orden) VALUES ($1, $2) RETURNING id', [category.name, order]);
      categoryIds.set(category.id, rows[0].id);
    }
    const lineIds = new Map<string, string>();
    for (const line of lines) {
      const { rows } = await db.query<{ id: string }>('INSERT INTO linea (nombre) VALUES ($1) RETURNING id', [line.name]);
      lineIds.set(line.id, rows[0].id);
    }
    const groupIds = new Map<string, string>();
    for (const group of groups) {
      const { rows } = await db.query<{ id: string }>('INSERT INTO grupo_opcion (nombre, min_sel, max_sel) VALUES ($1, $2, $3) RETURNING id',
        [group.name, group.min, group.max]);
      groupIds.set(group.id, rows[0].id);
      for (const option of group.options) {
        await db.query('INSERT INTO opcion (grupo_opcion_id, nombre, monto) VALUES ($1, $2, $3)', [rows[0].id, option.name, option.price]);
      }
    }
    let presentations = 0;
    let prices = 0;
    for (const [order, product] of products.entries()) {
      const categoryId = categoryIds.get(product.categoryId);
      if (!categoryId) throw new Error(`${product.name}: categoría ${product.categoryId} desconocida`);
      const lineId = product.lineId ? lineIds.get(product.lineId) : null;
      if (product.lineId && !lineId) throw new Error(`${product.name}: línea ${product.lineId} desconocida`);
      const { rows: [row] } = await db.query<{ id: string }>(`INSERT INTO producto (categoria_id, linea_id, nombre, de_temporada, activo, orden)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [categoryId, lineId, product.name, product.seasonal, product.active, order]);
      for (const [presentationOrder, presentation] of product.presentations.entries()) {
        const { rows: [pres] } = await db.query<{ id: string }>(
          'INSERT INTO presentacion (producto_id, nombre, orden) VALUES ($1, $2, $3) RETURNING id', [row.id, presentation.name, presentationOrder]);
        presentations++;
        for (const mode of ['servir', 'llevar'] as const) {
          const amount = presentation.prices[mode];
          if (amount === undefined) continue;
          await db.query('INSERT INTO precio (presentacion_id, modalidad, monto) VALUES ($1, $2, $3)', [pres.id, mode, amount]);
          prices++;
        }
      }
      for (const [groupOrder, groupKey] of product.optionGroupIds.entries()) {
        const groupId = groupIds.get(groupKey);
        if (!groupId) throw new Error(`${product.name}: adicional ${groupKey} desconocido`);
        await db.query('INSERT INTO producto_grupo_opcion (producto_id, grupo_opcion_id, orden) VALUES ($1, $2, $3)', [row.id, groupId, groupOrder]);
      }
    }

    // Lectura de vuelta: cuántos productos se venden en cada modalidad.
    const { rows: [check] } = await db.query<{ servir: string; llevar: string }>(`SELECT
      count(DISTINCT p.id) FILTER (WHERE pr.modalidad = 'servir') AS servir,
      count(DISTINCT p.id) FILTER (WHERE pr.modalidad = 'llevar') AS llevar
      FROM producto p JOIN presentacion pe ON pe.producto_id = p.id JOIN precio pr ON pr.presentacion_id = pe.id
      WHERE p.id IN (SELECT id FROM producto WHERE categoria_id = ANY($1::uuid[]))`, [[...categoryIds.values()]]);
    console.log(`${categories.length} categorías, ${lines.length} líneas, ${groups.length} grupos de adicionales, ` +
      `${products.length} productos, ${presentations} presentaciones, ${prices} precios ` +
      `(${check.servir} productos para servir, ${check.llevar} para llevar). Sin insumos ni recetas.`);

    if (dryRun) {
      await db.query('ROLLBACK');
      console.log('Prueba: todo se cargó bien y se deshizo. La base quedó igual que antes.');
    } else {
      await db.query('COMMIT');
      console.log('Carta inicial cargada.');
    }
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await db.end();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
