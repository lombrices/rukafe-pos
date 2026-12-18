'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CatalogResponse } from '@rukafe/domain/api';
import type { Category, OptionGroup, Product, ProductDraft } from '@rukafe/domain/types';
import { availableToday, cupIngredients, isPromo, PROMO_CATEGORY_ID } from '@rukafe/domain/rules/catalog';
import { getCatalog, getIngredients, getOrders, patch, post, remove } from '../../infrastructure/api';
import { errorText, useIsOwner, useRefresh, useScreenState } from '../session';

export type CatalogFilter = 'todo' | 'siempre' | 'temporada';

const EMPTY: CatalogResponse = { categories: [], lines: [], products: [], optionGroups: [], promosToday: [] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ids que inventa el editor para filas nuevas (vacíos o 'promo'): la API solo acepta UUID existentes. */
const knownId = (id?: string) => id && UUID.test(id) ? id : undefined;

/** Cuerpo de PATCH/POST /promociones a partir del borrador del editor. */
const promoBody = (draft: ProductDraft | Product) => ({
  name: draft.name.trim(), price: draft.presentations[0]?.prices.servir ?? 0, active: draft.active,
  items: draft.promo?.items.map((item) => ({ presentationId: item.presentationId, qty: item.qty })) ?? [],
  weekdays: draft.promo?.weekdays ?? [],
});

/**
 * Estado y acciones de la pantalla Carta sobre la API: categorías, productos con sus tamaños
 * y precios, temporada, adicionales y promociones. Lo guardado se ve al tiro en Vender.
 */
export function useCatalog() {
  const { today } = useScreenState();
  const refresh = useRefresh();
  const canEdit = useIsOwner();
  const catalogQuery = useQuery({ queryKey: ['carta'], queryFn: getCatalog });
  const ingredientsQuery = useQuery({ queryKey: ['inventario'], queryFn: getIngredients });
  const ordersQuery = useQuery({ queryKey: ['comandas'], queryFn: () => getOrders('abierta') });
  const [error, setError] = useState<string | null>(null);
  const catalog = catalogQuery.data ?? EMPTY;
  const ingredients = useMemo(() => (ingredientsQuery.data ?? []).filter((i) => i.active), [ingredientsQuery.data]);
  const promos = catalog.products.filter(isPromo);

  /** Ejecuta una escritura, refresca lo que pudo cambiar y deja el error visible si falla. */
  const write = <T,>(request: () => Promise<T>) => {
    setError(null);
    return request().then(async (result) => { await refresh(); return result; },
      async (cause) => { setError(errorText(cause)); await refresh(); return undefined; });
  };

  const countByCategory = useMemo(() => {
    const m = new Map<string, { total: number; seasonal: number; activeSeasonal: number }>();
    for (const p of catalog.products) {
      const c = m.get(p.categoryId) ?? { total: 0, seasonal: 0, activeSeasonal: 0 };
      c.total++;
      if (p.seasonal) c.seasonal++;
      if (p.seasonal && p.active) c.activeSeasonal++;
      m.set(p.categoryId, c);
    }
    return m;
  }, [catalog.products]);

  const productsOf = (categoryId: string, filter: CatalogFilter) =>
    catalog.products.filter((p) => p.categoryId === categoryId && (filter === 'todo' || (filter === 'temporada') === p.seasonal));

  const saveProduct = (draft: ProductDraft) => {
    const id = knownId(draft.id);
    if (draft.promo || draft.categoryId === PROMO_CATEGORY_ID) {
      return write(() => id ? patch(`/promociones/${id}`, promoBody(draft)) : post('/promociones', promoBody(draft)));
    }
    const body = { name: draft.name.trim(), categoryId: draft.categoryId, lineId: draft.lineId || undefined,
      seasonal: draft.seasonal, active: draft.active, optionGroupIds: draft.optionGroupIds,
      presentations: draft.presentations.map((p) => ({ id: knownId(p.id), name: p.name.trim(), prices: p.prices, recipe: p.recipe })) };
    return write(() => id ? patch(`/carta/productos/${id}`, body) : post('/carta/productos', body));
  };

  const productById = (id: string) => catalog.products.find((p) => p.id === id);

  return {
    loading: catalogQuery.isPending || ingredientsQuery.isPending,
    loadError: catalogQuery.error ?? ingredientsQuery.error,
    error, dismissError: () => setError(null),
    /** Solo el dueño edita la carta; el barista la ve. */
    canEdit,
    categories: catalog.categories.filter((c) => c.id !== PROMO_CATEGORY_ID),
    lines: catalog.lines,
    optionGroups: catalog.optionGroups,
    products: catalog.products,
    ingredients,
    /** Insumo real de cada vaso, para reconocer y armar la receta para llevar. */
    cups: cupIngredients(ingredients),
    countOf: (categoryId: string) => countByCategory.get(categoryId) ?? { total: 0, seasonal: 0, activeSeasonal: 0 },
    productsOf,
    lineName: (id?: string) => catalog.lines.find((l) => l.id === id)?.name,
    addCategory: (name: string) => write(() => post<{ id: string }>('/carta/categorias', { name: name.trim() })).then((r) => r?.id),
    updateCategory: (id: string, change: Partial<Omit<Category, 'id'>>) => write(() => patch(`/carta/categorias/${id}`, change)),
    /** La categoría no se borra: se oculta, así las ventas pasadas conservan su origen. */
    removeCategory: (id: string) => write(() => remove(`/carta/categorias/${id}`)),
    saveProduct,
    /** Retira el producto de la carta (queda inactivo; el historial de ventas no cambia). */
    removeProduct: (id: string) => write(() => isPromo(productById(id) ?? { categoryId: '' } as Product)
      ? remove(`/promociones/${id}`) : remove(`/carta/productos/${id}`)),
    setActive: (id: string, active: boolean) => {
      const product = productById(id);
      if (product && isPromo(product)) return write(() => patch(`/promociones/${id}`, { ...promoBody(product), active }));
      return write(() => patch(`/carta/productos/${id}/activo`, { active }));
    },
    saveOptionGroup: (g: OptionGroup) => {
      const id = knownId(g.id);
      const body = { name: g.name.trim(), min: g.min, max: g.max,
        options: g.options.map((o) => ({ id: knownId(o.id), name: o.name.trim(), price: o.price, recipe: o.recipe })) };
      return write(() => id ? patch(`/adicionales/grupos/${id}`, body) : post('/adicionales/grupos', body));
    },
    removeOptionGroup: (id: string) => write(() => remove(`/adicionales/grupos/${id}`)),
    groupUsage: (id: string) => catalog.products.filter((p) => p.optionGroupIds.includes(id)).length,
    promos,
    promosToday: promos.filter((p) => p.active && availableToday(p, today)),
    today,
    promoCandidates: catalog.products.filter((p) => !isPromo(p)),
    inOpenOrders: (p: Product) => (ordersQuery.data ?? []).some((o) => o.items.some((i) => i.productId === p.id)),
  };
}
