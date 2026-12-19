import { ConflictException, Injectable } from '@nestjs/common';
import { Kysely, sql, type Transaction } from 'kysely';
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
  /**
   * Guarda el grupo con un número fijo de consultas, sin importar cuántos adicionales tenga:
   * con Supabase cada consulta es un viaje de red, así que nada va de a una por opción.
   * Devuelve el id del grupo y el id de cada adicional, en el mismo orden de `input.options`.
   */
  save(input: GroupInput) {
    return this.db.transaction().execute(async (tx) => {
      const values = { nombre: input.name, min_sel: input.min, max_sel: input.max, activo: true };
      const group = input.id
        ? await tx.updateTable('grupo_opcion').set(values).where('id', '=', input.id).returning('id').executeTakeFirst()
        : await tx.insertInto('grupo_opcion').values(values).returning('id').executeTakeFirstOrThrow();
      if (!group) return null;
      const id = group.id;
      const oldOptions = input.id
        ? await tx.selectFrom('opcion').select(['id', 'nombre', 'activo']).where('grupo_opcion_id', '=', id).execute()
        : [];
      // Primero se respetan los ids que manda el editor; un adicional sin id reutiliza la fila
      // que tenga su mismo nombre (por ejemplo uno quitado antes), porque el nombre es único por grupo.
      const claimed = new Set<string>();
      const optionIds = input.options.map((option) => {
        const match = option.id && oldOptions.find((row) => row.id === option.id);
        if (match) claimed.add(match.id);
        return match ? match.id : undefined;
      });
      input.options.forEach((option, index) => {
        if (optionIds[index]) return;
        const match = oldOptions.find((row) => !claimed.has(row.id) && row.nombre === option.name);
        if (match) { claimed.add(match.id); optionIds[index] = match.id; }
      });
      const removed = oldOptions.filter((row) => row.activo && !claimed.has(row.id)).map((row) => row.id);
      if (await this.usedInOpenOrder(tx, removed)) throw new ConflictException('Adicional usado en comanda abierta');
      if (removed.length) await tx.updateTable('opcion').set({ activo: false }).where('id', 'in', removed).execute();
      const updates = input.options.flatMap((option, index) => optionIds[index]
        ? [sql`(${optionIds[index]}::uuid, ${option.name}::text, ${option.price}::integer)`] : []);
      if (updates.length) {
        await sql`UPDATE opcion SET nombre = v.nombre, monto = v.monto, activo = true
          FROM (VALUES ${sql.join(updates)}) AS v(id, nombre, monto) WHERE opcion.id = v.id`.execute(tx);
      }
      const fresh = input.options.filter((_, index) => !optionIds[index]);
      if (fresh.length) {
        const created = await tx.insertInto('opcion').values(fresh.map((option) => ({ grupo_opcion_id: id,
          nombre: option.name, monto: option.price, activo: true }))).returning(['id', 'nombre']).execute();
        const byName = new Map(created.map((row) => [row.nombre, row.id]));
        input.options.forEach((option, index) => { optionIds[index] ??= byName.get(option.name); });
      }
      const ids = optionIds as string[];
      if (claimed.size) await tx.deleteFrom('opcion_receta_linea').where('opcion_id', 'in', [...claimed]).execute();
      const lines = input.options.flatMap((option, index) => option.recipe.map((line) => ({
        opcion_id: ids[index], insumo_id: line.ingredientId, cantidad: line.qty })));
      if (lines.length) await tx.insertInto('opcion_receta_linea').values(lines).execute();
      return { id, optionIds: ids };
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
