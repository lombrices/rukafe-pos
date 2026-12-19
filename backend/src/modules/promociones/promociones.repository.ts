import { ConflictException, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

export interface PromotionInput { id?: string; name: string; price: number; active: boolean;
  items: Array<{ presentationId: string; qty: number }>; weekdays: number[] }

@Injectable()
export class PromocionesRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  async list() {
    const promotions = await this.db.selectFrom('promocion').selectAll().where('archivada_en', 'is', null)
      .orderBy('activa', 'desc').orderBy('nombre').execute();
    if (!promotions.length) return { promotions, items: [], days: [] };
    const ids = promotions.map((promotion) => promotion.id);
    const [items, days] = await Promise.all([
      this.db.selectFrom('promocion_item').selectAll().where('promocion_id', 'in', ids).execute(),
      this.db.selectFrom('promocion_dia').selectAll().where('promocion_id', 'in', ids).orderBy('dia_semana').execute(),
    ]);
    return { promotions, items, days };
  }
  async save(input: PromotionInput) {
    return this.db.transaction().execute(async (tx) => {
      let id = input.id;
      if (id) {
        const old = await tx.selectFrom('promocion').select('id').where('id', '=', id)
          .where('archivada_en', 'is', null).executeTakeFirst();
        if (!old) return null;
        const open = await tx.selectFrom('comanda_item').innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
          .select('comanda_item.id').where('comanda_item.promocion_id', '=', id)
          .where('comanda.estado', '=', 'abierta').executeTakeFirst();
        if (open) throw new ConflictException('Promoción usada en comanda abierta');
        await tx.updateTable('promocion').set({ nombre: input.name, monto: input.price, activa: input.active })
          .where('id', '=', id).execute();
        await tx.deleteFrom('promocion_item').where('promocion_id', '=', id).execute();
        await tx.deleteFrom('promocion_dia').where('promocion_id', '=', id).execute();
      } else {
        const created = await tx.insertInto('promocion').values({ nombre: input.name, monto: input.price,
          activa: input.active }).returning('id').executeTakeFirstOrThrow();
        id = created.id;
      }
      for (const item of input.items) await tx.insertInto('promocion_item').values({ promocion_id: id,
        presentacion_id: item.presentationId, cantidad: item.qty }).execute();
      for (const day of input.weekdays) await tx.insertInto('promocion_dia').values({ promocion_id: id,
        dia_semana: day }).execute();
      return { id };
    });
  }
  async disable(id: string) {
    return this.db.transaction().execute(async (tx) => {
      const open = await tx.selectFrom('comanda_item').innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
        .select('comanda_item.id').where('comanda_item.promocion_id', '=', id)
        .where('comanda.estado', '=', 'abierta').executeTakeFirst();
      if (open) throw new ConflictException('Promoción usada en comanda abierta');
      return tx.updateTable('promocion').set({ activa: false, archivada_en: new Date() })
        .where('id', '=', id).where('archivada_en', 'is', null).returning('id').executeTakeFirst();
    });
  }
}
