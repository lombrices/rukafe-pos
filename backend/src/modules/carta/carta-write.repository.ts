import { ConflictException, Injectable } from '@nestjs/common';
import type { Presentation, Product } from '@rukafe/domain/types';
import { Kysely, sql } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

export type ProductInput = Omit<Product, 'id' | 'promo' | 'presentations'> & {
  id?: string; presentations: Array<Omit<Presentation, 'id'> & { id?: string }>;
};

type Mode = 'servir' | 'llevar';
export type LatestPrice = { monto: number; disponible: boolean };

/**
 * Precios a insertar al guardar: uno nuevo solo cuando cambia el monto o la disponibilidad,
 * así el historial de precios queda limpio. `latest` es el último precio por
 * `${presentacionId}:${modalidad}`; una presentación nueva no tiene ninguno.
 */
export function priceRows(drafts: Array<{ presentationId: string; prices: Partial<Record<Mode, number>> }>,
  latest: ReadonlyMap<string, LatestPrice>) {
  return drafts.flatMap(({ presentationId, prices }) => (['servir', 'llevar'] as const).flatMap((mode) => {
    const current = latest.get(`${presentationId}:${mode}`);
    const amount = prices[mode];
    if (amount === undefined ? !current?.disponible : current?.disponible && current.monto === amount) return [];
    return [{ presentacion_id: presentationId, modalidad: mode, monto: amount ?? 0, disponible: amount !== undefined }];
  }));
}

@Injectable()
export class CartaWriteRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  async createCategory(name: string) {
    // Una categoría eliminada con historial conserva su nombre (único): se recupera en vez de chocar.
    const revived = await this.db.updateTable('categoria').set({ archivada_en: null, oculta: false })
      .where('nombre', '=', name).where('archivada_en', 'is not', null).returning('id').executeTakeFirst();
    return revived ?? this.db.insertInto('categoria').values({ nombre: name,
      orden: 1000 }).returning('id').executeTakeFirstOrThrow();
  }
  updateCategory(id: string, values: { name?: string; hidden?: boolean }) {
    return this.db.updateTable('categoria').set({
      ...(values.name !== undefined ? { nombre: values.name } : {}),
      ...(values.hidden !== undefined ? { oculta: values.hidden } : {}),
    }).where('id', '=', id).where('archivada_en', 'is', null).returning('id').executeTakeFirst();
  }
  /**
   * Elimina la categoría con todos sus productos. Lo que nunca se usó se borra de la base;
   * lo que estuvo en comandas o promociones queda archivado para no romper ese historial
   * (las ventas guardan su propia copia del nombre y el precio).
   */
  deleteCategory(id: string) {
    return this.db.transaction().execute(async (tx) => {
      const category = await tx.selectFrom('categoria').select('id').where('id', '=', id)
        .where('archivada_en', 'is', null).forUpdate().executeTakeFirst();
      if (!category) return undefined;
      const products = await tx.selectFrom('producto').select(['id', 'nombre'])
        .where('categoria_id', '=', id).execute();
      const productIds = products.map((p) => p.id);
      const nameOf = (productId: string) => products.find((p) => p.id === productId)?.nombre ?? 'Un producto';
      let kept = false;
      if (productIds.length > 0) {
        const presentations = await tx.selectFrom('presentacion').select(['id', 'producto_id'])
          .where('producto_id', 'in', productIds).execute();
        const presentationIds = presentations.map((p) => p.id);
        const productOf = (presentationId: string) => presentations.find((p) => p.id === presentationId)!.producto_id;
        if (presentationIds.length > 0) {
          const open = await tx.selectFrom('comanda_item').innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
            .select('comanda_item.presentacion_id').where('comanda_item.presentacion_id', 'in', presentationIds)
            .where('comanda.estado', '=', 'abierta').executeTakeFirst();
          if (open?.presentacion_id) throw new ConflictException(`${nameOf(productOf(open.presentacion_id))} está en una comanda abierta`);
          const openPromo = await tx.selectFrom('promocion_item')
            .innerJoin('comanda_item', 'comanda_item.promocion_id', 'promocion_item.promocion_id')
            .innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
            .select('promocion_item.presentacion_id').where('promocion_item.presentacion_id', 'in', presentationIds)
            .where('comanda.estado', '=', 'abierta').executeTakeFirst();
          if (openPromo) throw new ConflictException(`${nameOf(productOf(openPromo.presentacion_id))} está en una promoción de una comanda abierta`);
          const activePromo = await tx.selectFrom('promocion_item').innerJoin('promocion', 'promocion.id', 'promocion_item.promocion_id')
            .select(['promocion_item.presentacion_id', 'promocion.nombre']).where('promocion_item.presentacion_id', 'in', presentationIds)
            .where('promocion.activa', '=', true).where('promocion.archivada_en', 'is', null).executeTakeFirst();
          if (activePromo) throw new ConflictException(`${nameOf(productOf(activePromo.presentacion_id))} está en la promoción activa «${activePromo.nombre}»`);
        }
        const inOrders = presentationIds.length === 0 ? [] : await tx.selectFrom('comanda_item').select('presentacion_id')
          .where('presentacion_id', 'in', presentationIds).distinct().execute();
        const inPromos = presentationIds.length === 0 ? [] : await tx.selectFrom('promocion_item').select('presentacion_id')
          .where('presentacion_id', 'in', presentationIds).distinct().execute();
        // venta_detalle no tiene clave foránea, pero el Dashboard agrupa por la categoría del producto vendido.
        const sold = await tx.selectFrom('venta_detalle').select('producto_id')
          .where('producto_id', 'in', productIds).distinct().execute();
        const withHistory = new Set([
          ...[...inOrders, ...inPromos].flatMap((r) => r.presentacion_id ? [productOf(r.presentacion_id)] : []),
          ...sold.map((r) => r.producto_id),
        ]);
        const erasable = productIds.filter((productId) => !withHistory.has(productId));
        const archivable = productIds.filter((productId) => withHistory.has(productId));
        if (erasable.length > 0) {
          const erasablePresentations = presentations.filter((p) => erasable.includes(p.producto_id)).map((p) => p.id);
          // precio no borra en cascada; presentación, receta y adicionales sí.
          if (erasablePresentations.length > 0) await tx.deleteFrom('precio').where('presentacion_id', 'in', erasablePresentations).execute();
          await tx.deleteFrom('producto').where('id', 'in', erasable).execute();
        }
        if (archivable.length > 0) {
          await tx.updateTable('producto').set({ activo: false, archivado_en: new Date(), actualizado_en: new Date() })
            .where('id', 'in', archivable).where('archivado_en', 'is', null).execute();
          kept = true;
        }
      }
      if (kept) {
        await tx.updateTable('categoria').set({ archivada_en: new Date(), oculta: true }).where('id', '=', id).execute();
      } else {
        await tx.deleteFrom('categoria').where('id', '=', id).execute();
      }
      return { id };
    });
  }
  setActive(id: string, active: boolean) {
    return this.db.updateTable('producto').set({ activo: active, actualizado_en: new Date() })
      .where('id', '=', id).where('archivado_en', 'is', null).returning('id').executeTakeFirst();
  }
  archiveProduct(id: string) {
    return this.db.transaction().execute(async (tx) => {
      const open = await tx.selectFrom('comanda_item').innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
        .innerJoin('presentacion', 'presentacion.id', 'comanda_item.presentacion_id')
        .select('comanda_item.id').where('presentacion.producto_id', '=', id)
        .where('comanda.estado', '=', 'abierta').executeTakeFirst();
      if (open) throw new ConflictException('Producto usado en una comanda abierta');
      const activePromo = await tx.selectFrom('promocion_item').innerJoin('promocion', 'promocion.id', 'promocion_item.promocion_id')
        .innerJoin('presentacion', 'presentacion.id', 'promocion_item.presentacion_id')
        .select('promocion.id').where('presentacion.producto_id', '=', id)
        .where('promocion.activa', '=', true).where('promocion.archivada_en', 'is', null).executeTakeFirst();
      if (activePromo) throw new ConflictException('Producto usado en una promoción activa');
      const openPromo = await tx.selectFrom('promocion_item')
        .innerJoin('presentacion', 'presentacion.id', 'promocion_item.presentacion_id')
        .innerJoin('comanda_item', 'comanda_item.promocion_id', 'promocion_item.promocion_id')
        .innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
        .select('comanda_item.id').where('presentacion.producto_id', '=', id)
        .where('comanda.estado', '=', 'abierta').executeTakeFirst();
      if (openPromo) throw new ConflictException('Producto usado en una promoción de una comanda abierta');
      return tx.updateTable('producto').set({ activo: false, archivado_en: new Date(), actualizado_en: new Date() })
        .where('id', '=', id).where('archivado_en', 'is', null).returning('id').executeTakeFirst();
    });
  }
  /**
   * Guarda un producto con sus presentaciones, precios, recetas y adicionales en una transacción.
   * Las consultas van agrupadas (una por tabla, no una por presentación ni por línea): con
   * Supabase en otra región cada viaje cuesta ~100-200 ms, así que el número de viajes es lo
   * que decide cuánto tarda guardar.
   */
  async saveProduct(input: ProductInput) {
    return this.db.transaction().execute(async (tx) => {
      let id = input.id;
      if (id) {
        const updated = await tx.updateTable('producto').set({ nombre: input.name, categoria_id: input.categoryId,
          linea_id: input.lineId ?? null, de_temporada: input.seasonal, activo: input.active,
          actualizado_en: new Date() }).where('id', '=', id).where('archivado_en', 'is', null)
          .returning('id').executeTakeFirst();
        if (!updated) return null;
      } else {
        const row = await tx.insertInto('producto').values({ nombre: input.name, categoria_id: input.categoryId,
          linea_id: input.lineId ?? null, de_temporada: input.seasonal, activo: input.active })
          .returning('id').executeTakeFirstOrThrow();
        id = row.id;
      }
      const productId = id;

      // Presentaciones actuales con el último precio de cada modalidad, en un solo viaje.
      const old = input.id ? await tx.selectFrom('presentacion as p')
        .leftJoinLateral((eb) => eb.selectFrom('precio').distinctOn('modalidad')
          .select(['modalidad', 'monto', 'disponible']).whereRef('precio.presentacion_id', '=', 'p.id')
          .orderBy('modalidad').orderBy('vigente_desde', 'desc').as('pr'), (join) => join.onTrue())
        .select(['p.id', 'pr.modalidad', 'pr.monto', 'pr.disponible'])
        .where('p.producto_id', '=', productId).execute() : [];
      const oldIds = new Set(old.map((row) => row.id));
      const latest = new Map<string, LatestPrice>();
      for (const row of old) {
        if (row.modalidad && row.monto !== null && row.disponible !== null) {
          latest.set(`${row.id}:${row.modalidad}`, { monto: row.monto, disponible: row.disponible });
        }
      }

      // Cada borrador conserva su presentación (si el id es de este producto) o recibe un id nuevo.
      const drafts = input.presentations.map((draft, index) => ({
        draft, index, retained: !!draft.id && oldIds.has(draft.id),
        presentationId: draft.id && oldIds.has(draft.id) ? draft.id : crypto.randomUUID(),
      }));
      const used = new Set(drafts.map((d) => d.presentationId));
      const removed = [...oldIds].filter((presentationId) => !used.has(presentationId));

      // Antes de escribir nada más: lo que se quita no puede estar en una promoción activa ni en una comanda abierta.
      if (removed.length > 0) {
        const { linked } = await tx.selectNoFrom((eb) => eb.or([
          eb.exists(eb.selectFrom('promocion_item').innerJoin('promocion', 'promocion.id', 'promocion_item.promocion_id')
            .select('promocion_item.promocion_id').where('promocion_item.presentacion_id', 'in', removed)
            .where('promocion.activa', '=', true)),
          eb.exists(eb.selectFrom('comanda_item').innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
            .select('comanda_item.id').where('comanda_item.presentacion_id', 'in', removed)
            .where('comanda.estado', '=', 'abierta')),
        ]).as('linked')).executeTakeFirstOrThrow();
        if (linked) throw new ConflictException('Presentación usada en promoción o comanda abierta');
        await tx.updateTable('presentacion').set({ activa: false }).where('id', 'in', removed).execute();
      }

      const retained = drafts.filter((d) => d.retained);
      if (retained.length > 0) {
        await sql`UPDATE presentacion AS p SET nombre = v.nombre, orden = v.orden, activa = true
          FROM (VALUES ${sql.join(retained.map((d) => sql`(${d.presentationId}::uuid, ${d.draft.name}, ${d.index}::int)`))})
            AS v(id, nombre, orden)
          WHERE p.id = v.id`.execute(tx);
      }
      const created = drafts.filter((d) => !d.retained);
      if (created.length > 0) {
        await tx.insertInto('presentacion').values(created.map((d) => ({ id: d.presentationId, producto_id: productId,
          nombre: d.draft.name, orden: d.index, activa: true }))).execute();
      }

      const prices = priceRows(drafts.map((d) => ({ presentationId: d.presentationId, prices: d.draft.prices })), latest);
      if (prices.length > 0) await tx.insertInto('precio').values(prices).execute();

      // Las recetas se reemplazan enteras (un producto nuevo todavía no tiene).
      const reused = drafts.filter((d) => d.retained).map((d) => d.presentationId);
      if (reused.length > 0) await tx.deleteFrom('receta_linea').where('presentacion_id', 'in', reused).execute();
      const recipeLines = drafts.flatMap(({ draft, presentationId }) => {
        const lines = draft.recipe.llevar === undefined
          ? draft.recipe.servir.map((line) => ({ ...line, mode: null }))
          : [...draft.recipe.servir.map((line) => ({ ...line, mode: 'servir' as const })),
            ...draft.recipe.llevar.map((line) => ({ ...line, mode: 'llevar' as const }))];
        return lines.map((line) => ({ presentacion_id: presentationId, modalidad: line.mode,
          insumo_id: line.ingredientId, cantidad: line.qty }));
      });
      if (recipeLines.length > 0) await tx.insertInto('receta_linea').values(recipeLines).execute();

      if (input.id) await tx.deleteFrom('producto_grupo_opcion').where('producto_id', '=', productId).execute();
      if (input.optionGroupIds.length > 0) {
        await tx.insertInto('producto_grupo_opcion').values(input.optionGroupIds.map((groupId, index) => ({
          producto_id: productId, grupo_opcion_id: groupId, orden: index }))).execute();
      }
      return { id: productId };
    });
  }
}
