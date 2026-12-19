import { Injectable } from '@nestjs/common';
import { Kysely, type Transaction } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Guests } from '@rukafe/domain/types';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class ComandasRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  async snapshot(state: 'abierta' | 'cobrada' | 'anulada' = 'abierta') {
    let ordersQuery = this.db.selectFrom('comanda').leftJoin('mesa', 'mesa.id', 'comanda.mesa_id')
      .selectAll('comanda').select('mesa.numero as mesa_numero').where('comanda.estado', '=', state);
    ordersQuery = state === 'abierta' ? ordersQuery.orderBy('comanda.abierta_en')
      : ordersQuery.orderBy('comanda.cerrada_en', 'desc').limit(100);
    const orders = await ordersQuery.execute();
    if (!orders.length) return { orders, items: [], options: [] };
    const orderIds = orders.map((order) => order.id);
    const items = await this.db.selectFrom('comanda_item').selectAll().where('comanda_id', 'in', orderIds)
      .orderBy('creado_en').execute();
    const options = items.length ? await this.db.selectFrom('comanda_item_opcion').selectAll()
      .where('comanda_item_id', 'in', items.map((item) => item.id)).execute() : [];
    return { orders, items, options };
  }
  table(number: number) { return this.db.selectFrom('mesa').selectAll().where('numero', '=', number).executeTakeFirst(); }
  async open(order: { tableId: string | null; name: string | null; mode: 'servir' | 'llevar'; guests: Guests | null }, userId: string) {
    return this.db.insertInto('comanda').values({ mesa_id: order.tableId, nombre_cliente: order.name, modalidad: order.mode,
      adultos: order.guests?.adults ?? null, ninos: order.guests?.children ?? null, usuario_id: userId, cerrada_en: null })
      .returning('id').executeTakeFirstOrThrow();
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
  async addItem(orderId: string, presentationId: string | null, promotionId: string | null,
    optionIds: string[], quantity: number) {
    return this.db.transaction().execute(async (tx) => {
      const order = await this.lock(tx, orderId);
      if (!order || order.estado !== 'abierta') return null;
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
    });
  }
  async setQuantity(orderId: string, itemId: string, quantity: number) {
    return this.db.transaction().execute(async (tx) => {
      const order = await this.lock(tx, orderId);
      if (!order || order.estado !== 'abierta') return false;
      const item = await tx.selectFrom('comanda_item').select('id').where('id', '=', itemId)
        .where('comanda_id', '=', orderId).executeTakeFirst();
      if (!item) return false;
      if (quantity === 0) await tx.deleteFrom('comanda_item').where('id', '=', itemId).execute();
      else await tx.updateTable('comanda_item').set({ cantidad: quantity }).where('id', '=', itemId).execute();
      return true;
    });
  }
  async cancel(id: string) {
    return this.db.updateTable('comanda').set({ estado: 'anulada', cerrada_en: new Date() })
      .where('id', '=', id).where('estado', '=', 'abierta').returning('id').executeTakeFirst();
  }
  close(tx: Transaction<Database>, id: string) {
    return tx.updateTable('comanda').set({ estado: 'cobrada', cerrada_en: new Date() }).where('id', '=', id).execute();
  }
}
