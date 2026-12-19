import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type { ApiTable } from '@rukafe/domain/api';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class MesasRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}

  list(): Promise<ApiTable[]> {
    return this.db.selectFrom('mesa').leftJoin('comanda', (join) => join.onRef('comanda.mesa_id', '=', 'mesa.id')
      .on('comanda.estado', '=', 'abierta'))
      .select(['mesa.id', 'mesa.numero', 'mesa.activa', 'comanda.id as comandaId'])
      .orderBy('mesa.numero').execute();
  }

  /** Agrega una mesa: reactiva el número inactivo más bajo o crea el siguiente. */
  add(): Promise<ApiTable> {
    return this.db.transaction().execute(async (tx) => {
      await sql`LOCK TABLE mesa IN SHARE ROW EXCLUSIVE MODE`.execute(tx);
      const inactive = await tx.selectFrom('mesa').select('id').where('activa', '=', false)
        .orderBy('numero').limit(1).executeTakeFirst();
      const row = inactive
        ? await tx.updateTable('mesa').set({ activa: true }).where('id', '=', inactive.id)
          .returning(['id', 'numero', 'activa']).executeTakeFirstOrThrow()
        : await tx.insertInto('mesa')
          .values({ numero: sql<number>`(SELECT coalesce(max(numero), 0) + 1 FROM mesa)` })
          .returning(['id', 'numero', 'activa']).executeTakeFirstOrThrow();
      return { ...row, comandaId: null };
    });
  }

  /** Quita una mesa sin borrarla (las ventas pasadas la siguen referenciando). */
  async deactivate(id: string): Promise<void> {
    const result = await this.db.updateTable('mesa').set({ activa: false }).where('id', '=', id)
      .where(({ not, exists, selectFrom }) => not(exists(selectFrom('comanda').select('comanda.id')
        .whereRef('comanda.mesa_id', '=', 'mesa.id').where('comanda.estado', '=', 'abierta'))))
      .executeTakeFirst();
    if (result.numUpdatedRows) return;
    const exists = await this.db.selectFrom('mesa').select('id').where('id', '=', id).executeTakeFirst();
    if (!exists) throw new NotFoundException('Mesa no encontrada');
    throw new ConflictException('La mesa tiene una comanda abierta');
  }

}
