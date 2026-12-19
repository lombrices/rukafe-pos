import { BadRequestException, Injectable } from '@nestjs/common';
import { Kysely, type Transaction } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class InventarioRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  async snapshot() {
    const [ingredients, lots] = await Promise.all([
      this.db.selectFrom('insumo').selectAll().orderBy('nombre').execute(),
      this.db.selectFrom('lote').selectAll().orderBy('recibido_en', 'desc').execute(),
    ]);
    return { ingredients, lots };
  }
  /**
   * Crea el insumo o, si existe uno eliminado (inactivo) con el mismo nombre y unidad, lo reactiva.
   * Devuelve undefined si el nombre ya lo usa un insumo activo o uno eliminado de otra unidad.
   */
  createIngredient(data: { name: string; unit: 'g' | 'ml' | 'u'; minStock: number; perishable: boolean }) {
    return this.db.insertInto('insumo').values({ nombre: data.name, unidad: data.unit,
      stock_minimo: data.minStock, perecible: data.perishable })
      .onConflict((oc) => oc.column('nombre').doUpdateSet((eb) => ({ activo: true,
        stock_minimo: eb.ref('excluded.stock_minimo'), perecible: eb.ref('excluded.perecible') }))
        .where('insumo.activo', '=', false).whereRef('insumo.unidad', '=', 'excluded.unidad'))
      .returning('id').executeTakeFirst();
  }
  /** Desactiva el insumo y lo quita de las recetas de productos y adicionales, en una transacción. */
  deactivate(id: string) {
    return this.db.transaction().execute(async (tx) => {
      const row = await tx.updateTable('insumo').set({ activo: false }).where('id', '=', id).returning('id').executeTakeFirst();
      if (!row) return undefined;
      const recipes = await tx.deleteFrom('receta_linea').where('insumo_id', '=', id).executeTakeFirst();
      const options = await tx.deleteFrom('opcion_receta_linea').where('insumo_id', '=', id).executeTakeFirst();
      return { recipeLinesRemoved: Number(recipes.numDeletedRows) + Number(options.numDeletedRows) };
    });
  }
  updateIngredient(id: string, data: { name?: string; minStock?: number; perishable?: boolean }) {
    const values: Record<string, string | number | boolean> = {};
    if (data.name !== undefined) values.nombre = data.name;
    if (data.minStock !== undefined) values.stock_minimo = data.minStock;
    if (data.perishable !== undefined) values.perecible = data.perishable;
    return this.db.updateTable('insumo').set(values).where('id', '=', id).returning('id').executeTakeFirst();
  }
  exists(id: string) { return this.db.selectFrom('insumo').select('id').where('id', '=', id).executeTakeFirst(); }
  movements(ingredientId: string) {
    return this.db.selectFrom('movimiento_inventario').selectAll().where('insumo_id', '=', ingredientId)
      .orderBy('creado_en', 'desc').limit(200).execute();
  }
  async consume(tx: Transaction<Database>, ingredientId: string, quantity: number, saleId: string, userId: string) {
    const lots = await tx.selectFrom('lote').selectAll().where('insumo_id', '=', ingredientId)
      .where('cantidad_disponible', '>', '0').orderBy('vence_en', 'asc').orderBy('recibido_en')
      .forUpdate().execute();
    let remaining = quantity;
    let cost = 0;
    for (const lot of lots) {
      const take = Math.min(Number(lot.cantidad_disponible), remaining);
      if (take <= 0) continue;
      await tx.updateTable('lote').set({ cantidad_disponible: String(Math.max(0, Number((Number(lot.cantidad_disponible) - take).toFixed(3)))) })
        .where('id', '=', lot.id).execute();
      await tx.insertInto('movimiento_inventario').values({ insumo_id: ingredientId, lote_id: lot.id,
        tipo: 'venta', cantidad: -take, venta_id: saleId, compra_id: null,
        motivo: null, usuario_id: userId }).execute();
      cost += take * Number(lot.costo_unitario);
      remaining = Number((remaining - take).toFixed(3));
      if (remaining <= 0) break;
    }
    if (remaining > 0) {
      await tx.insertInto('movimiento_inventario').values({ insumo_id: ingredientId, lote_id: null,
        tipo: 'ajuste', cantidad: -remaining, venta_id: saleId, compra_id: null,
        motivo: 'faltante al cobrar', usuario_id: userId }).execute();
    }
    return { cost, missing: remaining };
  }
  async restore(tx: Transaction<Database>, saleId: string, userId: string) {
    const moves = await tx.selectFrom('movimiento_inventario').selectAll().where('venta_id', '=', saleId)
      .where('tipo', 'in', ['venta', 'ajuste']).orderBy('creado_en').execute();
    for (const move of moves) {
      if (move.lote_id) {
        const lot = await tx.selectFrom('lote').selectAll().where('id', '=', move.lote_id).forUpdate().executeTakeFirstOrThrow();
        await tx.updateTable('lote').set({ cantidad_disponible: String(Number(lot.cantidad_disponible) - Number(move.cantidad)) })
          .where('id', '=', move.lote_id).execute();
      }
      await tx.insertInto('movimiento_inventario').values({ insumo_id: move.insumo_id, lote_id: move.lote_id,
        tipo: 'anulacion', cantidad: -Number(move.cantidad), venta_id: saleId, compra_id: null,
        motivo: 'Anulación de venta', usuario_id: userId }).execute();
    }
  }
  async adjust(ingredientId: string, quantity: number, reason: string, userId: string) {
    return this.db.transaction().execute(async (tx) => {
      if (quantity > 0) {
        const row = await tx.insertInto('lote').values({ insumo_id: ingredientId,
          cantidad_inicial: quantity, cantidad_disponible: quantity, costo_unitario: 0, vence_en: null,
          compra_detalle_id: null }).returning('id').executeTakeFirstOrThrow();
        await tx.insertInto('movimiento_inventario').values({ insumo_id: ingredientId, lote_id: row.id,
          tipo: 'ajuste', cantidad: quantity, motivo: reason, usuario_id: userId, compra_id: null, venta_id: null }).execute();
        return;
      }
      let remaining = -quantity;
      const lots = await tx.selectFrom('lote').selectAll().where('insumo_id', '=', ingredientId)
        .where('cantidad_disponible', '>', '0').orderBy('vence_en', 'asc').orderBy('recibido_en')
        .forUpdate().execute();
      for (const item of lots) {
        const take = Math.min(Number(item.cantidad_disponible), remaining);
        if (!take) continue;
        await tx.updateTable('lote').set({ cantidad_disponible: String(Number(item.cantidad_disponible) - take) })
          .where('id', '=', item.id).execute();
        await tx.insertInto('movimiento_inventario').values({ insumo_id: ingredientId, lote_id: item.id,
          tipo: 'merma', cantidad: -take, motivo: reason, usuario_id: userId, compra_id: null, venta_id: null }).execute();
        remaining -= take;
        if (remaining <= 0) break;
      }
      if (remaining > 0) throw new BadRequestException('La merma excede el stock disponible');
    });
  }
}
