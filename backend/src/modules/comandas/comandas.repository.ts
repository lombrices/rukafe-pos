import { Injectable } from '@nestjs/common';
import { Kysely, sql, type Transaction } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Guests } from '@rukafe/domain/types';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class ComandasRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  transaction<T>(fn: (tx: Transaction<Database>) => Promise<T>) { return this.db.transaction().execute(fn); }
  /**
   * Serializa los agregados a comandas: dos cajas que suman a la vez no pueden comprometer
   * el mismo stock libre. Se libera al terminar la transacción.
   */
  async lockStock(tx: Transaction<Database>) {
    await sql`SELECT pg_advisory_xact_lock(hashtext('rukafe:stock-comprometido'))`.execute(tx);
  }
  /** Stock de cada insumo: suma de sus lotes (perecibles o no). */
  stock(tx: Transaction<Database>, ingredientIds: string[]) {
    return tx.selectFrom('insumo').leftJoin('lote', 'lote.insumo_id', 'insumo.id')
      .select(['insumo.id', 'insumo.nombre', 'insumo.unidad'])
      .select((eb) => eb.fn.coalesce(eb.fn.sum<string>('lote.cantidad_disponible'), sql<string>`0`).as('stock'))
      .where('insumo.id', 'in', ingredientIds).groupBy('insumo.id').execute();
  }
  async snapshot(state: 'abierta' | 'cobrada' | 'anulada' = 'abierta', db: Kysely<Database> = this.db) {
    let ordersQuery = db.selectFrom('comanda').leftJoin('mesa', 'mesa.id', 'comanda.mesa_id')
      .selectAll('comanda').select('mesa.numero as mesa_numero').where('comanda.estado', '=', state);
    ordersQuery = state === 'abierta' ? ordersQuery.orderBy('comanda.abierta_en')
      : ordersQuery.orderBy('comanda.cerrada_en', 'desc').limit(100);
    const orders = await ordersQuery.execute();
    if (!orders.length) return { orders, items: [], options: [] };
    const orderIds = orders.map((order) => order.id);
    const items = await db.selectFrom('comanda_item').selectAll().where('comanda_id', 'in', orderIds)
      .orderBy('creado_en').execute();
    const options = items.length ? await db.selectFrom('comanda_item_opcion').selectAll()
      .where('comanda_item_id', 'in', items.map((item) => item.id)).execute() : [];
    return { orders, items, options };
  }
  table(number: number) { return this.db.selectFrom('mesa').selectAll().where('numero', '=', number).executeTakeFirst(); }
  async open(order: { tableId: string | null; name: string | null; mode: 'servir' | 'llevar'; guests: Guests | null }, userId: string) {
    return this.db.insertInto('comanda').values({ mesa_id: order.tableId, nombre_cliente: order.name, modalidad: order.mode,
      adultos: order.guests?.adults ?? null, ninos: order.guests?.children ?? null, usuario_id: userId, cerrada_en: null })
      .returning('id').executeTakeFirstOrThrow();
  }
  async setPeople(id: string, people: number) {
    const row = await this.db.updateTable('comanda').set({ adultos: people, ninos: 0 })
      .where('id', '=', id).where('estado', '=', 'abierta').where('modalidad', '=', 'servir')
      .returning('id').executeTakeFirst();
    return row !== undefined;
  }
  get(id: string) { return this.db.selectFrom('comanda').selectAll().where('id', '=', id).executeTakeFirst(); }
  async lock(tx: Transaction<Database>, id: string) {
    return tx.selectFrom('comanda').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  }
  async items(tx: Transaction<Database>, orderId: string) {
    const items = await tx.selectFrom('comanda_item').selectAll().where('comanda_id', '=', orderId).execute();
    const options = items.length ? await tx.selectFrom('comanda_item_opcion').selectAll()
      .where('comanda_item_id', 'in', items.map((item) => item.id)).execute() : [];
    return { items, options };
  }
  /** Suma a la línea igual (misma presentación o promo y mismos adicionales) o crea una nueva. Comanda ya bloqueada. */
  async addItem(tx: Transaction<Database>, orderId: string, presentationId: string | null, promotionId: string | null,
    optionIds: string[], quantity: number) {
    const { items, options } = await this.items(tx, orderId);
    const same = items.find((item) => item.presentacion_id === presentationId && item.promocion_id === promotionId &&
      JSON.stringify(options.filter((option) => option.comanda_item_id === item.id).map((option) => option.opcion_id).sort()) ===
      JSON.stringify([...optionIds].sort()));
    if (same) {
      await tx.updateTable('comanda_item').set({ cantidad: same.cantidad + quantity }).where('id', '=', same.id).execute();
      return same.id;
    }
    const item = await tx.insertInto('comanda_item').values({ comanda_id: orderId, presentacion_id: presentationId,
      promocion_id: promotionId, cantidad: quantity }).returning('id').executeTakeFirstOrThrow();
    for (const optionId of optionIds) {
      await tx.insertInto('comanda_item_opcion').values({ comanda_item_id: item.id, opcion_id: optionId }).execute();
    }
    return item.id;
  }
  async setQuantity(tx: Transaction<Database>, itemId: string, quantity: number) {
    if (quantity === 0) await tx.deleteFrom('comanda_item').where('id', '=', itemId).execute();
    else await tx.updateTable('comanda_item').set({ cantidad: quantity }).where('id', '=', itemId).execute();
  }
  openAtTable(tx: Transaction<Database>, tableId: string) {
    return tx.selectFrom('comanda').select('id').where('mesa_id', '=', tableId).where('estado', '=', 'abierta').executeTakeFirst();
  }
  moveTable(tx: Transaction<Database>, id: string, tableId: string) {
    return tx.updateTable('comanda').set({ mesa_id: tableId }).where('id', '=', id).execute();
  }
  /** Pasa líneas y personas de una comanda a otra (ambas bloqueadas) y cierra la de origen vacía. */
  async mergeInto(tx: Transaction<Database>, sourceId: string, targetId: string) {
    const { items, options } = await this.items(tx, sourceId);
    for (const item of [...items].sort((a, b) => a.creado_en.getTime() - b.creado_en.getTime())) {
      const optionIds = options.filter((option) => option.comanda_item_id === item.id).map((option) => option.opcion_id);
      await this.addItem(tx, targetId, item.presentacion_id, item.promocion_id, optionIds, item.cantidad);
    }
    const [source, target] = await Promise.all([this.lock(tx, sourceId), this.lock(tx, targetId)]);
    const people = (row: typeof source) => (row?.adultos ?? 0) + (row?.ninos ?? 0);
    await tx.updateTable('comanda').set({ adultos: Math.min(99, Math.max(1, people(source) + people(target))), ninos: 0 })
      .where('id', '=', targetId).execute();
    await tx.deleteFrom('comanda_item').where('comanda_id', '=', sourceId).execute();
    await tx.updateTable('comanda').set({ estado: 'anulada', cerrada_en: new Date() }).where('id', '=', sourceId).execute();
  }
  /** Borra de verdad las comandas canceladas hace más de `days` días (nunca una con venta). */
  purgeTrash(days: number) {
    return this.db.deleteFrom('comanda').where('estado', '=', 'anulada')
      .where('cerrada_en', '<', sql<Date>`now() - make_interval(days => ${days})`)
      .where(({ not, exists, selectFrom }) => not(exists(selectFrom('venta').select('venta.id').whereRef('venta.comanda_id', '=', 'comanda.id'))))
      .execute();
  }
  async hasItems(tx: Transaction<Database>, id: string) {
    return (await tx.selectFrom('comanda_item').select('id').where('comanda_id', '=', id).executeTakeFirst()) !== undefined;
  }
  reopen(tx: Transaction<Database>, id: string) {
    return tx.updateTable('comanda').set({ estado: 'abierta', cerrada_en: null }).where('id', '=', id).execute();
  }
  async deleteCancelled(id: string) {
    const row = await this.db.deleteFrom('comanda').where('id', '=', id).where('estado', '=', 'anulada')
      .where(({ not, exists, selectFrom }) => not(exists(selectFrom('venta').select('venta.id').whereRef('venta.comanda_id', '=', 'comanda.id'))))
      .returning('id').executeTakeFirst();
    return row !== undefined;
  }
  async cancel(id: string) {
    return this.db.updateTable('comanda').set({ estado: 'anulada', cerrada_en: new Date() })
      .where('id', '=', id).where('estado', '=', 'abierta').returning('id').executeTakeFirst();
  }
  close(tx: Transaction<Database>, id: string) {
    return tx.updateTable('comanda').set({ estado: 'cobrada', cerrada_en: new Date() }).where('id', '=', id).execute();
  }
}
