import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class MesasRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  list() {
    return this.db.selectFrom('mesa').leftJoin('comanda', (join) => join.onRef('comanda.mesa_id', '=', 'mesa.id')
      .on('comanda.estado', '=', 'abierta'))
      .select(['mesa.id', 'mesa.numero', 'mesa.activa', 'comanda.id as comandaId'])
      .orderBy('mesa.numero').execute();
  }
}
