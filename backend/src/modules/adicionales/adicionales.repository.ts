import { ConflictException, Injectable } from '@nestjs/common';
import { Kysely, type Transaction } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

export interface OptionInput { id?: string; name: string; price: number; recipe: Array<{ ingredientId: string; qty: number }> }
export interface GroupInput { id?: string; name: string; min: number; max: number; options: OptionInput[] }

@Injectable()
export class AdicionalesRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  async usedInOpenOrder(tx: Transaction<Database>, optionIds: string[]) {
    if (!optionIds.length) return false;
    const used = await tx.selectFrom('comanda_item_opcion')
      .innerJoin('comanda_item', 'comanda_item.id', 'comanda_item_opcion.comanda_item_id')
      .innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
      .select('comanda_item_opcion.opcion_id').where('comanda.estado', '=', 'abierta')
      .where('comanda_item_opcion.opcion_id', 'in', optionIds).executeTakeFirst();
    return Boolean(used);
  }
  async list() {
    const groups = await this.db.selectFrom('grupo_opcion').selectAll().where('activo', '=', true).orderBy('nombre').execute();
    const options = groups.length ? await this.db.selectFrom('opcion').selectAll().where('activo', '=', true)
      .where('grupo_opcion_id', 'in', groups.map((group) => group.id)).orderBy('nombre').execute() : [];
    const recipes = options.length ? await this.db.selectFrom('opcion_receta_linea').selectAll()
      .where('opcion_id', 'in', options.map((option) => option.id)).execute() : [];
    return { groups, options, recipes };
  }
  save(input: GroupInput) {
    return this.db.transaction().execute(async (tx) => {
      let id = input.id;
      if (id) {
        const old = await tx.selectFrom('grupo_opcion').select('id').where('id', '=', id).executeTakeFirst();
        if (!old) return null;
        await tx.updateTable('grupo_opcion').set({ nombre: input.name, min_sel: input.min,
          max_sel: input.max, activo: true }).where('id', '=', id).execute();
      } else {
        const created = await tx.insertInto('grupo_opcion').values({ nombre: input.name, min_sel: input.min,
          max_sel: input.max, activo: true }).returning('id').executeTakeFirstOrThrow();
        id = created.id;
      }
      const oldOptions = await tx.selectFrom('opcion').selectAll().where('grupo_opcion_id', '=', id).execute();
      const kept = new Set<string>();
      for (const option of input.options) {
        const existing = oldOptions.find((row) => row.id === option.id);
        let optionId: string;
        if (existing) {
          optionId = existing.id;
          await tx.updateTable('opcion').set({ nombre: option.name, monto: option.price, activo: true })
            .where('id', '=', optionId).execute();
        } else {
          const created = await tx.insertInto('opcion').values({ grupo_opcion_id: id, nombre: option.name,
            monto: option.price, activo: true }).returning('id').executeTakeFirstOrThrow();
          optionId = created.id;
        }
        kept.add(optionId);
        await tx.deleteFrom('opcion_receta_linea').where('opcion_id', '=', optionId).execute();
        for (const line of option.recipe) await tx.insertInto('opcion_receta_linea').values({
          opcion_id: optionId, insumo_id: line.ingredientId, cantidad: line.qty }).execute();
      }
      const removed = oldOptions.filter((row) => row.activo && !kept.has(row.id)).map((row) => row.id);
      if (await this.usedInOpenOrder(tx, removed)) throw new ConflictException('Adicional usado en comanda abierta');
      if (removed.length) await tx.updateTable('opcion').set({ activo: false }).where('id', 'in', removed).execute();
      return { id };
    });
  }
  async disable(id: string) {
    return this.db.transaction().execute(async (tx) => {
      const group = await tx.selectFrom('grupo_opcion').select('id').where('id', '=', id).executeTakeFirst();
      if (!group) return null;
      const options = await tx.selectFrom('opcion').select('id').where('grupo_opcion_id', '=', id).execute();
      if (await this.usedInOpenOrder(tx, options.map((option) => option.id))) {
        throw new ConflictException('Grupo usado en comanda abierta');
      }
      await tx.updateTable('grupo_opcion').set({ activo: false }).where('id', '=', id).execute();
      await tx.deleteFrom('producto_grupo_opcion').where('grupo_opcion_id', '=', id).execute();
      return { id };
    });
  }
}
