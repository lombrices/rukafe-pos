import { useMemo } from 'react';
import type { Category, OptionGroup, Product } from '../../domain/types';
import { seedCategories, seedLines, seedOptionGroups, seedProducts } from '../../data/catalog';
import { availableToday, isPromo, PROMO_CATEGORY_ID } from '../../domain/rules/catalog';
import * as uc from '../usecases';
import { useStore } from '../store';

export type CatalogFilter = 'todo' | 'siempre' | 'temporada';

/**
 * Estado y acciones de la pantalla Carta: categorías, productos con sus tamaños y precios,
 * temporada y adicionales. Todo se guarda en el estado de la app y se ve al tiro en Vender.
 */
export function useCatalog() {
  const { state, apply, today } = useStore();
  const promos = state.products.filter(isPromo);

  const countByCategory = useMemo(() => {
    const m = new Map<string, { total: number; seasonal: number; activeSeasonal: number }>();
    for (const p of state.products) {
      const c = m.get(p.categoryId) ?? { total: 0, seasonal: 0, activeSeasonal: 0 };
      c.total++;
      if (p.seasonal) c.seasonal++;
      if (p.seasonal && p.active) c.activeSeasonal++;
      m.set(p.categoryId, c);
    }
    return m;
  }, [state.products]);

  const productsOf = (categoryId: string, filter: CatalogFilter) =>
    state.products.filter(
      (p) => p.categoryId === categoryId && (filter === 'todo' || (filter === 'temporada') === p.seasonal),
    );

  return {
    /** Categorías de productos; Promociones tiene su propia pestaña. */
    categories: state.categories.filter((c) => c.id !== PROMO_CATEGORY_ID),
    lines: state.lines,
    optionGroups: state.optionGroups,
    products: state.products,
    /** Insumos del inventario, para armar las recetas. */
    ingredients: state.ingredients,
    countOf: (categoryId: string) => countByCategory.get(categoryId) ?? { total: 0, seasonal: 0, activeSeasonal: 0 },
    productsOf,
    lineName: (id?: string) => state.lines.find((l) => l.id === id)?.name,
    addCategory: (name: string) => {
      const before = new Set(state.categories.map((c) => c.id));
      const next = uc.addCategory(state, name);
      apply(() => next);
      return next.categories.find((c) => !before.has(c.id))?.id;
    },
    updateCategory: (id: string, patch: Partial<Omit<Category, 'id'>>) => apply((s) => uc.updateCategory(s, id, patch)),
    removeCategory: (id: string) => apply((s) => uc.removeCategory(s, id)),
    saveProduct: (draft: uc.ProductDraft) => apply((s) => uc.saveProduct(s, draft)),
    removeProduct: (id: string) => apply((s) => uc.removeProduct(s, id)),
    setActive: (id: string, active: boolean) => apply((s) => uc.setProductActive(s, id, active)),
    saveOptionGroup: (g: OptionGroup) => apply((s) => uc.saveOptionGroup(s, g)),
    removeOptionGroup: (id: string) => apply((s) => uc.removeOptionGroup(s, id)),
    /** Cuántos productos ofrecen un grupo, para avisar antes de borrarlo. */
    groupUsage: (id: string) => state.products.filter((p) => p.optionGroupIds.includes(id)).length,
    /** Vuelve a la carta base (la carta real cargada al inicio). No toca ventas ni inventario. */
    restoreBase: () =>
      apply((s) => uc.replaceCatalog(s, { categories: seedCategories(), lines: seedLines(), optionGroups: seedOptionGroups(), products: seedProducts() })),
    /** Promociones: productos de la categoría fija, con lo que incluyen y sus días. */
    promos,
    promosToday: promos.filter((p) => p.active && availableToday(p, today)),
    today,
    /** Productos que pueden ir dentro de una promoción (todos menos otras promociones). */
    promoCandidates: state.products.filter((p) => !isPromo(p)),
    /** Productos en comandas abiertas: avisa antes de borrar. */
    inOpenOrders: (p: Product) => state.orders.some((o) => o.items.some((i) => i.productId === p.id)),
  };
}
