'use client';

import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CatalogResponse } from '@rukafe/domain/api';
import type { Category, OptionGroup, Product, ProductDraft, Unit } from '@rukafe/domain/types';
import { availableToday, cupIngredients, isPromo, PROMO_CATEGORY_ID } from '@rukafe/domain/rules/catalog';
import { createIngredient as postIngredient, getCatalog, getIngredients, getOrders, patch, post, remove } from '../../infrastructure/api';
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
  const queryClient = useQueryClient();
  const canEdit = useIsOwner();
  const catalogQuery = useQuery({ queryKey: ['carta'], queryFn: getCatalog });
  const ingredientsQuery = useQuery({ queryKey: ['inventario'], queryFn: getIngredients });
  const ordersQuery = useQuery({ queryKey: ['comandas'], queryFn: () => getOrders('abierta') });
  const [error, setError] = useState<string | null>(null);
  const [removingIds, setRemovingIds] = useState<Set<string>>(() => new Set());
  const [pendingEdits, setPendingEdits] = useState<Map<string, Partial<Product>>>(() => new Map());
  const activeRequests = useRef(new Set<string>());
  const [updatingActiveIds, setUpdatingActiveIds] = useState<Set<string>>(() => new Set());
  const [pendingActive, setPendingActive] = useState<Map<string, boolean>>(() => new Map());
  const [savingGroupIds, setSavingGroupIds] = useState<Set<string>>(() => new Set());
  /** Cambios de categoría (nombre, oculta, eliminada) que se ven al tiro mientras la API responde. */
  const [pendingCategories, setPendingCategories] = useState<Map<string, Partial<Category> | 'removed'>>(() => new Map());
  const catalog = catalogQuery.data ?? EMPTY;
  const visibleProducts = useMemo(() => catalog.products.filter((product) =>
    !product.archived && !removingIds.has(product.id)).map((product) => {
    const edited = pendingEdits.get(product.id);
    const shown = edited ? { ...product, ...edited } : product;
    return pendingActive.has(product.id) ? { ...shown, active: pendingActive.get(product.id)! } : shown;
  }), [catalog.products, removingIds, pendingEdits, pendingActive]);
  const ingredients = useMemo(() => (ingredientsQuery.data ?? []).filter((i) => i.active), [ingredientsQuery.data]);
  const promos = visibleProducts.filter(isPromo);

  /** Ejecuta una escritura, refresca lo que pudo cambiar y deja el error visible si falla. */
  const write = <T,>(request: () => Promise<T>) => {
    setError(null);
    return request().then((result) => {
      void refresh(['carta', 'inventario', 'comandas']);
      return result;
    }, (cause) => { setError(errorText(cause)); void refresh(['carta']); return undefined; });
  };

  const categories = useMemo(() => catalog.categories.filter((c) => c.id !== PROMO_CATEGORY_ID).flatMap((c) => {
    const pending = pendingCategories.get(c.id);
    if (pending === 'removed') return [];
    return [pending ? { ...c, ...pending } : c];
  }), [catalog.categories, pendingCategories]);

  /**
   * Escritura de categoría optimista: se ve al tiro y el cambio se suelta recién cuando llega la
   * carta nueva, para que no vuelva a aparecer lo de antes por un instante.
   */
  const categoryWrite = async <T,>(id: string, change: Partial<Category> | 'removed', request: () => Promise<T>) => {
    setError(null);
    setPendingCategories((current) => new Map(current).set(id, change));
    await queryClient.cancelQueries({ queryKey: ['carta'] });
    try {
      const result = await request();
      await queryClient.invalidateQueries({ queryKey: ['carta'] }).catch(() => undefined);
      void refresh(['inventario', 'comandas']);
      return result;
    } catch (cause) {
      setError(errorText(cause));
      await queryClient.invalidateQueries({ queryKey: ['carta'] }).catch(() => undefined);
      return undefined;
    } finally {
      setPendingCategories((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      });
    }
  };

  const countByCategory = useMemo(() => {
    const m = new Map<string, { total: number; seasonal: number; activeSeasonal: number }>();
    for (const p of visibleProducts) {
      const c = m.get(p.categoryId) ?? { total: 0, seasonal: 0, activeSeasonal: 0 };
      c.total++;
      if (p.seasonal) c.seasonal++;
      if (p.seasonal && p.active) c.activeSeasonal++;
      m.set(p.categoryId, c);
    }
    return m;
  }, [visibleProducts]);

  const productsOf = (categoryId: string, filter: CatalogFilter) =>
    visibleProducts.filter((p) => p.categoryId === categoryId && (filter === 'todo' || (filter === 'temporada') === p.seasonal));

  const saveProduct = async (draft: ProductDraft) => {
    const id = knownId(draft.id);
    const previous = id ? catalog.products.find((product) => product.id === id) : undefined;
    const edited: Partial<Product> = { name: draft.name.trim(), categoryId: draft.categoryId,
      lineId: draft.lineId, seasonal: draft.seasonal, active: draft.active,
      presentations: draft.presentations, optionGroupIds: draft.optionGroupIds, promo: draft.promo };
    setError(null);
    if (previous) {
      setPendingEdits((current) => new Map(current).set(id!, edited));
      await queryClient.cancelQueries({ queryKey: ['carta'] });
    }
    try {
      let result: unknown;
      if (draft.promo || draft.categoryId === PROMO_CATEGORY_ID) {
        result = await (id ? patch(`/promociones/${id}`, promoBody(draft)) : post('/promociones', promoBody(draft)));
      } else {
        const body = { name: draft.name.trim(), categoryId: draft.categoryId, lineId: draft.lineId || undefined,
          seasonal: draft.seasonal, active: draft.active, optionGroupIds: draft.optionGroupIds,
          presentations: draft.presentations.map((p) => ({ id: knownId(p.id), name: p.name.trim(), prices: p.prices, recipe: p.recipe })) };
        result = await (id ? patch(`/carta/productos/${id}`, body) : post('/carta/productos', body));
      }
      await queryClient.invalidateQueries({ queryKey: ['carta'] }).catch(() => undefined);
      void refresh(['inventario', 'comandas']);
      return result;
    } catch (cause) {
      setError(errorText(cause));
      void refresh(['carta']);
      return undefined;
    } finally {
      if (id) setPendingEdits((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      });
    }
  };

  const productById = (id: string) => visibleProducts.find((p) => p.id === id);
  const removeProduct = async (id: string) => {
    const promo = isPromo(productById(id) ?? { categoryId: '' } as Product);
    setError(null);
    setRemovingIds((current) => new Set(current).add(id));
    try {
      await queryClient.cancelQueries({ queryKey: ['carta'] });
      const result = await (promo ? remove(`/promociones/${id}`) : remove(`/carta/productos/${id}`));
      // Keep the product absent even if the confirming read fails.
      queryClient.setQueryData<CatalogResponse>(['carta'], (current) => current && ({
        ...current, products: current.products.map((product) => product.id === id
          ? { ...product, archived: true, active: false } : product),
      }));
      await queryClient.invalidateQueries({ queryKey: ['carta'] }).catch(() => undefined);
      void refresh(['inventario', 'comandas']);
      return result;
    } catch (cause) {
      setError(errorText(cause));
      void refresh(['carta']);
      return undefined;
    } finally {
      setRemovingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };
  const setActive = async (id: string, active: boolean) => {
    const product = productById(id);
    if (!product || activeRequests.current.has(id)) return;
    activeRequests.current.add(id);
    setUpdatingActiveIds(new Set(activeRequests.current));
    setPendingActive((current) => new Map(current).set(id, active));
    setError(null);
    const previous = product.active;
    try {
      await queryClient.cancelQueries({ queryKey: ['carta'] });
      queryClient.setQueryData<CatalogResponse>(['carta'], (current) => current && ({
        ...current, products: current.products.map((item) => item.id === id ? { ...item, active } : item),
      }));
      if (isPromo(product)) await patch(`/promociones/${id}`, { ...promoBody(product), active });
      else await patch(`/carta/productos/${id}/activo`, { active });
      queryClient.setQueryData<CatalogResponse>(['carta'], (current) => current && ({
        ...current, products: current.products.map((item) => item.id === id ? { ...item, active } : item),
      }));
    } catch (cause) {
      setPendingActive((current) => new Map(current).set(id, previous));
      queryClient.setQueryData<CatalogResponse>(['carta'], (current) => current && ({
        ...current, products: current.products.map((item) => item.id === id ? { ...item, active: previous } : item),
      }));
      setError(errorText(cause));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['carta'] }).catch(() => undefined);
      setPendingActive((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      });
      activeRequests.current.delete(id);
      setUpdatingActiveIds(new Set(activeRequests.current));
    }
  };

  /** Cambia solo los grupos de adicionales en el caché de la carta, sin pedirla entera otra vez. */
  const updateGroups = (change: (current: CatalogResponse) => Partial<CatalogResponse>) =>
    queryClient.setQueryData<CatalogResponse>(['carta'], (current) => current && { ...current, ...change(current) });

  /**
   * El grupo aparece al tiro con lo escrito; al responder la API se reemplaza por el guardado
   * (con sus ids reales). Si falla, la carta se vuelve a pedir y queda el error visible.
   */
  const saveOptionGroup = async (g: OptionGroup) => {
    const id = knownId(g.id);
    const tempId = id ?? `nuevo-${crypto.randomUUID()}`;
    const body = { name: g.name.trim(), min: g.min, max: g.max,
      options: g.options.map((o) => ({ id: knownId(o.id), name: o.name.trim(), price: o.price, recipe: o.recipe })) };
    const draft: OptionGroup = { ...body, id: tempId, options: body.options.map((o) => ({ ...o, id: o.id ?? '' })) };
    const replace = (groupId: string, next: OptionGroup) => updateGroups((current) => ({
      optionGroups: current.optionGroups.some((group) => group.id === groupId)
        ? current.optionGroups.map((group) => group.id === groupId ? next : group)
        : [...current.optionGroups, next],
    }));
    setError(null);
    setSavingGroupIds((current) => new Set(current).add(tempId));
    await queryClient.cancelQueries({ queryKey: ['carta'] });
    replace(tempId, draft);
    try {
      const saved = await (id ? patch<OptionGroup>(`/adicionales/grupos/${id}`, body) : post<OptionGroup>('/adicionales/grupos', body));
      replace(tempId, saved);
      // Las recetas y precios de adicionales pesan en lo comprometido y en los subtotales: se refrescan de fondo.
      void refresh(['inventario', 'comandas']);
      return saved;
    } catch (cause) {
      setError(errorText(cause));
      void refresh(['carta']);
      return undefined;
    } finally {
      setSavingGroupIds((current) => {
        const next = new Set(current);
        next.delete(tempId);
        return next;
      });
    }
  };
  const removeOptionGroup = async (id: string) => {
    setError(null);
    await queryClient.cancelQueries({ queryKey: ['carta'] });
    updateGroups((current) => ({
      optionGroups: current.optionGroups.filter((group) => group.id !== id),
      products: current.products.map((product) => product.optionGroupIds.includes(id)
        ? { ...product, optionGroupIds: product.optionGroupIds.filter((groupId) => groupId !== id) } : product),
    }));
    try {
      const result = await remove(`/adicionales/grupos/${id}`);
      void refresh(['inventario', 'comandas']);
      return result;
    } catch (cause) {
      setError(errorText(cause));
      void refresh(['carta']);
      return undefined;
    }
  };

  return {
    loading: catalogQuery.isPending || ingredientsQuery.isPending,
    loadError: catalogQuery.error ?? ingredientsQuery.error,
    error, dismissError: () => setError(null),
    /** Solo el dueño edita la carta; el barista la ve. */
    canEdit,
    categories,
    lines: catalog.lines,
    optionGroups: catalog.optionGroups,
    products: visibleProducts,
    ingredients,
    /** Insumo real de cada vaso, para reconocer y armar la receta para llevar. */
    cups: cupIngredients(ingredients),
    countOf: (categoryId: string) => countByCategory.get(categoryId) ?? { total: 0, seasonal: 0, activeSeasonal: 0 },
    productsOf,
    lineName: (id?: string) => catalog.lines.find((l) => l.id === id)?.name,
    addCategory: (name: string) => write(() => post<{ id: string }>('/carta/categorias', { name: name.trim() })).then((r) => r?.id),
    updateCategory: (id: string, change: Partial<Omit<Category, 'id'>>) =>
      categoryWrite(id, change, () => patch(`/carta/categorias/${id}`, change)),
    /** Elimina la categoría con sus productos; la API archiva lo que tenga historial. */
    removeCategory: (id: string) => categoryWrite(id, 'removed', () => remove(`/carta/categorias/${id}`)),
    saveProduct,
    /**
     * Crea un insumo desde la receta de un producto (mínimo 0, no perecible; se afina en Inventario)
     * y espera a tenerlo en la lista para poder elegirlo. Devuelve su id, o undefined si falló.
     */
    createIngredient: async (name: string, unit: Unit) => {
      const created = await write(() => postIngredient({ name: name.trim(), unit, minStock: 0, perishable: false }));
      if (created) await queryClient.refetchQueries({ queryKey: ['inventario'] });
      return created?.id;
    },
    /** Lo oculta al pulsar; si la API falla, lo muestra otra vez y presenta el error. */
    removeProduct,
    setActive,
    isUpdatingActive: (id: string) => updatingActiveIds.has(id),
    saveOptionGroup,
    removeOptionGroup,
    /** Grupo que se está guardando: se ve con lo escrito, pero no se edita hasta que la API responda. */
    isSavingGroup: (id: string) => savingGroupIds.has(id),
    /** Grupo nuevo que todavía no tiene id de la base: un producto aún no puede ofrecerlo. */
    isUnsavedGroup: (id: string) => !knownId(id),
    groupUsage: (id: string) => visibleProducts.filter((p) => p.optionGroupIds.includes(id)).length,
    promos,
    promosToday: promos.filter((p) => p.active && availableToday(p, today)),
    today,
    promoCandidates: visibleProducts.filter((p) => !isPromo(p)),
    inOpenOrders: (p: Product) => (ordersQuery.data ?? []).some((o) => o.items.some((i) => i.productId === p.id)),
  };
}
