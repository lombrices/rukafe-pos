import { Injectable } from '@nestjs/common';
import { Kysely, type Transaction } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class CartaRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}

  async snapshot(executor: Kysely<Database> | Transaction<Database> = this.db) {
    const db = executor;
    const [categories, lines, products, presentations, prices, recipes, groups, options,
      productGroups, optionRecipes, promotions, promotionItems, promotionDays] = await Promise.all([
      db.selectFrom('categoria').selectAll().orderBy('orden').execute(),
      db.selectFrom('linea').selectAll().orderBy('nombre').execute(),
      db.selectFrom('producto').selectAll().orderBy('orden').execute(),
      db.selectFrom('presentacion').selectAll().orderBy('orden').execute(),
      db.selectFrom('precio').selectAll().where('vigente_desde', '<=', new Date()).orderBy('vigente_desde').execute(),
      db.selectFrom('receta_linea').selectAll().execute(),
      db.selectFrom('grupo_opcion').selectAll().execute(),
      db.selectFrom('opcion').selectAll().execute(),
      db.selectFrom('producto_grupo_opcion').selectAll().orderBy('orden').execute(),
      db.selectFrom('opcion_receta_linea').selectAll().execute(),
      db.selectFrom('promocion').selectAll().execute(),
      db.selectFrom('promocion_item').selectAll().execute(),
      db.selectFrom('promocion_dia').selectAll().execute(),
    ]);
    return { categories, lines, products, presentations, prices, recipes, groups, options,
      productGroups, optionRecipes, promotions, promotionItems, promotionDays };
  }
}
