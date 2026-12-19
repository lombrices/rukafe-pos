import { ConflictException, Injectable } from '@nestjs/common';
import type { Presentation, Product } from '@rukafe/domain/types';
import { Kysely } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

export type ProductInput = Omit<Product, 'id' | 'promo' | 'presentations'> & {
  id?: string; presentations: Array<Omit<Presentation, 'id'> & { id?: string }>;
};

@Injectable()
export class CartaWriteRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  createCategory(name: string) {
    return this.db.insertInto('categoria').values({ nombre: name,
      orden: 1000 }).returning('id').executeTakeFirstOrThrow();
  }
  updateCategory(id: string, values: { name?: string; hidden?: boolean }) {
    return this.db.updateTable('categoria').set({
      ...(values.name !== undefined ? { nombre: values.name } : {}),
      ...(values.hidden !== undefined ? { oculta: values.hidden } : {}),
    }).where('id', '=', id).returning('id').executeTakeFirst();
  }
  async disableCategory(id: string) {
    return this.db.updateTable('categoria').set({ oculta: true }).where('id', '=', id).returning('id').executeTakeFirst();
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
  async saveProduct(input: ProductInput) {
    return this.db.transaction().execute(async (tx) => {
      let id = input.id;
      const existing = id ? await tx.selectFrom('producto').select('id').where('id', '=', id)
        .where('archivado_en', 'is', null).executeTakeFirst() : undefined;
      if (id && !existing) return null;
      if (id) {
        await tx.updateTable('producto').set({ nombre: input.name, categoria_id: input.categoryId,
          linea_id: input.lineId ?? null, de_temporada: input.seasonal, activo: input.active,
          actualizado_en: new Date() }).where('id', '=', id).execute();
      } else {
        const row = await tx.insertInto('producto').values({ nombre: input.name, categoria_id: input.categoryId,
          linea_id: input.lineId ?? null, de_temporada: input.seasonal, activo: input.active })
          .returning('id').executeTakeFirstOrThrow();
        id = row.id;
      }
      const old = await tx.selectFrom('presentacion').selectAll().where('producto_id', '=', id).execute();
      const used = new Set<string>();
      for (let index = 0; index < input.presentations.length; index++) {
        const draft = input.presentations[index];
        const retained = old.find((item) => item.id === draft.id);
        let presentationId: string;
        if (retained) {
          presentationId = retained.id;
          await tx.updateTable('presentacion').set({ nombre: draft.name, orden: index, activa: true })
            .where('id', '=', presentationId).execute();
        } else {
          const row = await tx.insertInto('presentacion').values({ producto_id: id, nombre: draft.name,
            orden: index, activa: true }).returning('id').executeTakeFirstOrThrow();
          presentationId = row.id;
        }
        used.add(presentationId);
        for (const mode of ['servir', 'llevar'] as const) {
          const current = await tx.selectFrom('precio').select(['monto', 'disponible'])
            .where('presentacion_id', '=', presentationId).where('modalidad', '=', mode)
            .orderBy('vigente_desde', 'desc').executeTakeFirst();
          const amount = draft.prices[mode];
          if ((amount === undefined && !current?.disponible) ||
            (amount !== undefined && current?.disponible && current.monto === amount)) continue;
          if (amount === undefined && !current) continue;
          await tx.insertInto('precio').values({ presentacion_id: presentationId, modalidad: mode,
            monto: amount ?? 0, disponible: amount !== undefined }).execute();
        }
        await tx.deleteFrom('receta_linea').where('presentacion_id', '=', presentationId).execute();
        const lines = draft.recipe.llevar === undefined
          ? draft.recipe.servir.map((line) => ({ ...line, mode: null }))
          : [...draft.recipe.servir.map((line) => ({ ...line, mode: 'servir' as const })),
            ...draft.recipe.llevar.map((line) => ({ ...line, mode: 'llevar' as const }))];
        for (const line of lines) await tx.insertInto('receta_linea').values({ presentacion_id: presentationId,
          modalidad: line.mode, insumo_id: line.ingredientId, cantidad: line.qty }).execute();
      }
      for (const previous of old) {
        if (!used.has(previous.id)) {
          const linkedPromo = await tx.selectFrom('promocion_item').innerJoin('promocion', 'promocion.id', 'promocion_item.promocion_id')
            .select('promocion_item.promocion_id').where('promocion_item.presentacion_id', '=', previous.id)
            .where('promocion.activa', '=', true).executeTakeFirst();
          const linkedOrder = await tx.selectFrom('comanda_item').innerJoin('comanda', 'comanda.id', 'comanda_item.comanda_id')
            .select('comanda_item.id').where('comanda_item.presentacion_id', '=', previous.id)
            .where('comanda.estado', '=', 'abierta').executeTakeFirst();
          if (linkedPromo || linkedOrder) throw new ConflictException('Presentación usada en promoción o comanda abierta');
          await tx.updateTable('presentacion').set({ activa: false }).where('id', '=', previous.id).execute();
        }
      }
      await tx.deleteFrom('producto_grupo_opcion').where('producto_id', '=', id).execute();
      for (let index = 0; index < input.optionGroupIds.length; index++) {
        await tx.insertInto('producto_grupo_opcion').values({ producto_id: id,
          grupo_opcion_id: input.optionGroupIds[index], orden: index }).execute();
      }
      return { id };
    });
  }
}
