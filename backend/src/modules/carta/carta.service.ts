import { Injectable, Optional } from '@nestjs/common';
import type { CatalogResponse } from '@rukafe/domain/api';
import type { Category, Line, OptionGroup, Presentation, Product, RecipeLine } from '@rukafe/domain/types';
import { weekdayMon0 } from '@rukafe/domain/rules/dates';
import type { Transaction } from 'kysely';
import type { Database } from '../../database/db.types.js';
import { CartaCache } from './carta-cache.js';
import { CartaRepository } from './carta.repository.js';

@Injectable()
export class CartaService {
  constructor(private readonly repo: CartaRepository, @Optional() private readonly cache?: CartaCache) {}

  /** Dentro de una transacción (cobro) se lee siempre de la base; fuera, de la copia en memoria. */
  async getCarta(now = new Date(), tx?: Transaction<Database>): Promise<CatalogResponse> {
    const rows = tx || !this.cache ? await this.repo.snapshot(tx) : await this.cache.get(() => this.repo.snapshot());
    const categories: Category[] = [
      { id: 'promociones', name: 'Promociones' },
      // Las eliminadas con historial no vuelven a Carta ni a Vender.
      ...rows.categories.filter((category) => category.nombre !== 'Promociones' && !category.archivada_en)
        .map((category) => ({ id: category.id, name: category.nombre, hidden: category.oculta })),
    ];
    const lines: Line[] = rows.lines.map((line) => ({ id: line.id, name: line.nombre }));
    const optionGroups: OptionGroup[] = rows.groups.filter((group) => group.activo).map((group) => ({
      id: group.id, name: group.nombre, min: group.min_sel, max: group.max_sel,
      options: rows.options.filter((option) => option.grupo_opcion_id === group.id && option.activo).map((option) => ({
        id: option.id, name: option.nombre, price: option.monto,
        recipe: rows.optionRecipes.filter((recipe) => recipe.opcion_id === option.id)
          .map((recipe) => ({ ingredientId: recipe.insumo_id, qty: Number(recipe.cantidad) })),
      })),
    }));
    const prices = new Map<string, Presentation['prices']>();
    // La copia en memoria trae todos los precios: aquí se queda con los vigentes a `now`.
    const nowMs = now.getTime();
    for (const row of rows.prices) {
      if (new Date(row.vigente_desde).getTime() > nowMs) continue;
      const current = prices.get(row.presentacion_id) ?? {};
      if (row.disponible) current[row.modalidad] = row.monto;
      else delete current[row.modalidad];
      prices.set(row.presentacion_id, current);
    }
    const recipeFor = (presentationId: string) => {
      const selected = rows.recipes.filter((row) => row.presentacion_id === presentationId);
      const mapLines = (mode: 'servir' | 'llevar'): RecipeLine[] => selected
        .filter((line) => line.modalidad === null || line.modalidad === mode)
        .map((line) => ({ ingredientId: line.insumo_id, qty: Number(line.cantidad) }));
      const hasTakeaway = selected.some((line) => line.modalidad === 'llevar');
      return { servir: mapLines('servir'), llevar: hasTakeaway ? mapLines('llevar') : undefined };
    };
    const presentations = rows.presentations.filter((row) => row.activa).map((row): Presentation => ({
      id: row.id, name: row.nombre, prices: prices.get(row.id) ?? {}, recipe: recipeFor(row.id),
    }));
    const products: Product[] = rows.products.map((row) => ({
      id: row.id, name: row.nombre, categoryId: row.categoria_id, lineId: row.linea_id ?? undefined,
      seasonal: row.de_temporada, active: row.activo && !row.archivado_en, archived: !!row.archivado_en,
      presentations: rows.presentations.filter((presentation) => presentation.producto_id === row.id && presentation.activa)
        .map((presentation) => presentations.find((item) => item.id === presentation.id)!),
      optionGroupIds: rows.productGroups.filter((group) => group.producto_id === row.id)
        .map((group) => group.grupo_opcion_id),
    }));
    const productByPresentation = new Map(rows.presentations.map((row) => [row.id, row.producto_id]));
    const promoProducts: Product[] = rows.promotions.map((row) => ({
      id: row.id, name: row.nombre, categoryId: 'promociones', seasonal: false,
      active: row.activa && !row.archivada_en, archived: !!row.archivada_en,
      presentations: [{ id: row.id, name: 'Promo', prices: { servir: row.monto, llevar: row.monto }, recipe: { servir: [] } }],
      optionGroupIds: [],
      promo: {
        items: rows.promotionItems.filter((item) => item.promocion_id === row.id).map((item) => ({
          productId: productByPresentation.get(item.presentacion_id)!, presentationId: item.presentacion_id, qty: item.cantidad,
        })),
        weekdays: rows.promotionDays.filter((day) => day.promocion_id === row.id).map((day) => day.dia_semana),
      },
    }));
    const weekday = weekdayMon0(now);
    return { categories, lines, optionGroups, products: [...products, ...promoProducts],
      promosToday: promoProducts.filter((product) => product.active && product.promo?.weekdays.includes(weekday)) };
  }
}
