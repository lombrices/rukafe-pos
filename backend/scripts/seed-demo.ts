import { createHash } from 'node:crypto';
import pg from 'pg';
const { Client } = pg;
import { seedCategories, seedLines, seedOptionGroups, seedProducts } from '../../packages/domain/fixtures/catalog.js';
import { seedIngredients, TABLES } from '../../packages/domain/fixtures/seed.js';
import { addDays, parseYmd, ymd } from '@rukafe/domain/rules/dates';

const id = (kind: string, slug: string) => {
  const bytes = createHash('sha256').update(`rukafe-demo:${kind}:${slug}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL requerido');
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('BEGIN');
    const guard = await db.query(`SELECT
      (SELECT count(*) FROM categoria) AS categorias,
      (SELECT count(*) FROM producto) AS productos,
      (SELECT count(*) FROM insumo) AS insumos,
      (SELECT count(*) FROM mesa) AS mesas,
      (SELECT count(*) FROM usuario) AS usuarios`);
    if (Object.values(guard.rows[0]).some((value) => Number(value) > 0)) {
      throw new Error('La base ya contiene datos. La carga de ejemplo solo se ejecuta una vez sobre tablas vacías.');
    }

    const now = new Date();
    const today = ymd(now);
    const day = (offset: number) => ymd(addDays(parseYmd(today), offset));
    const categories = seedCategories();
    const lines = seedLines();
    const groups = seedOptionGroups();
    const products = seedProducts();
    const ingredients = seedIngredients(day);
    const normalProducts = products.filter((product) => !product.promo);
    const promotions = products.filter((product) => product.promo);
    const systemUser = id('usuario', 'carga-inicial');
    await db.query(`INSERT INTO usuario (id, nombre, email, password_hash, rol, activo)
      VALUES ($1, 'Carga inicial de ejemplo', 'seed@rukafe.invalid', 'disabled', 'dueno', false)`, [systemUser]);

    for (const [order, category] of categories.entries()) {
      await db.query('INSERT INTO categoria (id, nombre, orden, oculta) VALUES ($1, $2, $3, $4)',
        [id('categoria', category.id), category.name, order, category.hidden ?? false]);
    }
    for (const line of lines) {
      await db.query('INSERT INTO linea (id, nombre) VALUES ($1, $2)', [id('linea', line.id), line.name]);
    }
    for (const ingredient of ingredients) {
      const ingredientId = id('insumo', ingredient.id);
      await db.query(`INSERT INTO insumo (id, nombre, unidad, stock_minimo, perecible)
        VALUES ($1, $2, $3, $4, $5)`,
      [ingredientId, ingredient.name, ingredient.unit, ingredient.minStock, ingredient.perishable]);
      const lots = ingredient.perishable
        ? ingredient.lots.map((lot) => ({ qty: lot.qty, expires: lot.expires }))
        : [{ qty: ingredient.stock, expires: null }];
      for (const [index, lot] of lots.entries()) {
        if (lot.qty <= 0) continue;
        const lotId = id('lote', `${ingredient.id}:${index}`);
        await db.query(`INSERT INTO lote (id, insumo_id, cantidad_inicial, cantidad_disponible, costo_unitario, vence_en)
          VALUES ($1, $2, $3, $3, $4, $5)`,
        [lotId, ingredientId, lot.qty, ingredient.unitCost, lot.expires]);
        await db.query(`INSERT INTO movimiento_inventario
          (insumo_id, lote_id, tipo, cantidad, motivo, usuario_id)
          VALUES ($1, $2, 'ajuste', $3, 'Carga inicial de ejemplo', $4)`,
        [ingredientId, lotId, lot.qty, systemUser]);
      }
    }
    for (const group of groups) {
      const groupId = id('grupo', group.id);
      await db.query('INSERT INTO grupo_opcion (id, nombre, min_sel, max_sel) VALUES ($1, $2, $3, $4)',
        [groupId, group.name, group.min, group.max]);
      for (const option of group.options) {
        const optionId = id('opcion', option.id);
        await db.query('INSERT INTO opcion (id, grupo_opcion_id, nombre, monto, activo) VALUES ($1, $2, $3, $4, true)',
          [optionId, groupId, option.name, option.price]);
        for (const recipe of option.recipe) {
          await db.query('INSERT INTO opcion_receta_linea (opcion_id, insumo_id, cantidad) VALUES ($1, $2, $3)',
            [optionId, id('insumo', recipe.ingredientId), recipe.qty]);
        }
      }
    }
    for (const [order, product] of normalProducts.entries()) {
      const productId = id('producto', product.id);
      await db.query(`INSERT INTO producto
        (id, categoria_id, linea_id, nombre, de_temporada, activo, orden)
        VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [productId, id('categoria', product.categoryId), product.lineId ? id('linea', product.lineId) : null,
        product.name, product.seasonal, product.active, order]);
      for (const [presentationOrder, presentation] of product.presentations.entries()) {
        const presentationId = id('presentacion', presentation.id);
        await db.query('INSERT INTO presentacion (id, producto_id, nombre, orden) VALUES ($1, $2, $3, $4)',
          [presentationId, productId, presentation.name, presentationOrder]);
        for (const mode of ['servir', 'llevar'] as const) {
          const amount = presentation.prices[mode];
          if (amount !== undefined) {
            await db.query('INSERT INTO precio (presentacion_id, modalidad, monto) VALUES ($1, $2, $3)',
              [presentationId, mode, amount]);
          }
        }
        if (presentation.recipe.llevar) {
          for (const mode of ['servir', 'llevar'] as const) {
            for (const recipe of presentation.recipe[mode] ?? []) {
              await db.query('INSERT INTO receta_linea (presentacion_id, modalidad, insumo_id, cantidad) VALUES ($1, $2, $3, $4)',
                [presentationId, mode, id('insumo', recipe.ingredientId), recipe.qty]);
            }
          }
        } else {
          for (const recipe of presentation.recipe.servir) {
            await db.query('INSERT INTO receta_linea (presentacion_id, modalidad, insumo_id, cantidad) VALUES ($1, NULL, $2, $3)',
              [presentationId, id('insumo', recipe.ingredientId), recipe.qty]);
          }
        }
      }
      for (const [groupOrder, groupId] of product.optionGroupIds.entries()) {
        await db.query('INSERT INTO producto_grupo_opcion (producto_id, grupo_opcion_id, orden) VALUES ($1, $2, $3)',
          [productId, id('grupo', groupId), groupOrder]);
      }
    }
    for (const promotion of promotions) {
      const promoId = id('promocion', promotion.id);
      const amount = promotion.presentations[0]?.prices.servir;
      if (amount === undefined || !promotion.promo) throw new Error(`Promoción incompleta: ${promotion.id}`);
      await db.query('INSERT INTO promocion (id, nombre, monto, activa) VALUES ($1, $2, $3, $4)',
        [promoId, promotion.name, amount, promotion.active]);
      for (const item of promotion.promo.items) {
        await db.query('INSERT INTO promocion_item (promocion_id, presentacion_id, cantidad) VALUES ($1, $2, $3)',
          [promoId, id('presentacion', item.presentationId), item.qty]);
      }
      for (const weekday of promotion.promo.weekdays) {
        await db.query('INSERT INTO promocion_dia (promocion_id, dia_semana) VALUES ($1, $2)', [promoId, weekday]);
      }
    }
    for (let number = 1; number <= TABLES; number++) {
      await db.query('INSERT INTO mesa (id, numero) VALUES ($1, $2)', [id('mesa', String(number)), number]);
    }
    await db.query('COMMIT');
    console.log(JSON.stringify({ categories: categories.length, products: normalProducts.length,
      promotions: promotions.length, ingredients: ingredients.length, tables: TABLES }));
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { await db.end(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
