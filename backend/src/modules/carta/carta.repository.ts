import { Injectable } from '@nestjs/common';
import { Kysely, sql, type Selectable, type Transaction } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

type CatalogSnapshot = {
  categories: Selectable<Database['categoria']>[];
  lines: Selectable<Database['linea']>[];
  products: Selectable<Database['producto']>[];
  presentations: Selectable<Database['presentacion']>[];
  prices: Selectable<Database['precio']>[];
  recipes: Selectable<Database['receta_linea']>[];
  groups: Selectable<Database['grupo_opcion']>[];
  options: Selectable<Database['opcion']>[];
  productGroups: Selectable<Database['producto_grupo_opcion']>[];
  optionRecipes: Selectable<Database['opcion_receta_linea']>[];
  promotions: Selectable<Database['promocion']>[];
  promotionItems: Selectable<Database['promocion_item']>[];
  promotionDays: Selectable<Database['promocion_dia']>[];
};

@Injectable()
export class CartaRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}

  async snapshot(executor: Kysely<Database> | Transaction<Database> = this.db): Promise<CatalogSnapshot> {
    // A single database round trip matters when Supabase is in another region.
    // JSON timestamps are strings; the catalog mapper only reads their presence.
    const result = await sql<CatalogSnapshot>`
      SELECT
        (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden), '[]'::jsonb) FROM categoria t) AS categories,
        (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.nombre), '[]'::jsonb) FROM linea t) AS lines,
        (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden), '[]'::jsonb) FROM producto t) AS products,
        (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden), '[]'::jsonb) FROM presentacion t) AS presentations,
        (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.vigente_desde), '[]'::jsonb) FROM precio t
          WHERE t.vigente_desde <= ${new Date()}) AS prices,
        (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM receta_linea t) AS recipes,
        (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM grupo_opcion t) AS groups,
        (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM opcion t) AS options,
        (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.orden), '[]'::jsonb) FROM producto_grupo_opcion t) AS "productGroups",
        (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM opcion_receta_linea t) AS "optionRecipes",
        (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM promocion t) AS promotions,
        (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM promocion_item t) AS "promotionItems",
        (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) FROM promocion_dia t) AS "promotionDays"
    `.execute(executor);
    return result.rows[0];
  }
}
