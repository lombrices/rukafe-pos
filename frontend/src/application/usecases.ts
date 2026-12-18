// Casos de uso: orquestan las reglas del dominio sobre el estado de la app.
// Son funciones puras (estado → estado), así se prueban sin React.

import type { AppState, CartItem, Category, Ingredient, Mode, OptionGroup, PaymentMethod, Photo, PhotoTag, Product, Sale } from '@rukafe/domain/types';
import { localIso, ymd } from '@rukafe/domain/rules/dates';
import { consume, purchase, requirementsFor, shortages, type Purchase } from '@rukafe/domain/rules/inventory';
import { cartSubtotal, findOptions, findPresentation, itemKey, itemName, itemRecipe, itemUnitPrice, promoDiscount, recipeCost } from '@rukafe/domain/rules/pricing';
import { PROMO_CATEGORY_ID, productProblems, uniqueId } from '@rukafe/domain/rules/catalog';
import type { Idea } from '@rukafe/domain/rules/suggestions';
import { orderLabel } from '@rukafe/domain/rules/orders';

export interface CheckoutInput {
  cart: CartItem[];
  mode: Mode;
  tip: number;
  payment: PaymentMethod;
}

export type CheckoutResult =
  | { ok: true; state: AppState; sale: Sale; consumed: { ingredient: Ingredient; qty: number }[] }
  | { ok: false; reason: 'vacio' }
  | { ok: false; reason: 'stock'; missing: { ingredient: Ingredient; needed: number }[] };

/** Registrar una venta: valida stock, descuenta insumos por receta y guarda la venta con su propina. */
export const checkout = (state: AppState, input: CheckoutInput, now = new Date()): CheckoutResult => {
  if (input.cart.length === 0) return { ok: false, reason: 'vacio' };
  const today = ymd(now);
  const req = requirementsFor(input.cart, state, input.mode);
  const missing = shortages(req, state.ingredients);
  if (missing.length) return { ok: false, reason: 'stock', missing };

  const lines: Sale['lines'] = input.cart.flatMap((item) => {
    const { product, presentation } = findPresentation(state.products, item.productId, item.presentationId);
    if (!product || !presentation) return [];
    const options = findOptions(state, item.optionIds);
    return [{
      productId: product.id,
      presentationId: presentation.id,
      options: options.length ? options.map((o) => ({ id: o.id, name: o.name, price: o.price })) : undefined,
      name: itemName(product, presentation, options),
      qty: item.qty,
      unitPrice: itemUnitPrice(state, item, input.mode, promoDiscount(state.promos, product.id, today)),
      unitCost: Math.round(recipeCost(itemRecipe(state, item, input.mode), state.ingredients)),
    }];
  });
  const subtotal = cartSubtotal(input.cart, state, input.mode, state.promos, today);
  const promo = state.promos.find((p) => p.date === today && lines.some((l) => p.productIds.includes(l.productId)));
  const sale: Sale = {
    id: `v-${now.getTime()}`,
    at: localIso(now),
    mode: input.mode,
    lines,
    subtotal,
    tip: input.tip,
    total: subtotal + input.tip,
    payment: input.payment,
    promoId: promo?.id,
  };
  const consumed = [...req].map(([id, qty]) => ({ ingredient: state.ingredients.find((i) => i.id === id)!, qty }));
  return {
    ok: true,
    sale,
    consumed,
    state: { ...state, ingredients: consume(state.ingredients, req), sales: [...state.sales, sale] },
  };
};

export const registerPurchase = (state: AppState, p: Purchase): AppState => ({
  ...state,
  ingredients: purchase(state.ingredients, p),
});

export const toggleSkip = (state: AppState, slotId: string, date: string): AppState => ({
  ...state,
  slots: state.slots.map((s) =>
    s.id !== slotId
      ? s
      : { ...s, skipDates: s.skipDates.includes(date) ? s.skipDates.filter((d) => d !== date) : [...s.skipDates, date] },
  ),
});

export const setPause = (state: AppState, active: boolean, until?: string): AppState => ({
  ...state,
  pause: { active, until: active ? until : undefined },
});

export const pinPhoto = (state: AppState, slotId: string, date: string, photoId?: string): AppState => ({
  ...state,
  slots: state.slots.map((s) => {
    if (s.id !== slotId) return s;
    const pinned = { ...(s.pinned ?? {}) };
    if (photoId) pinned[date] = photoId;
    else delete pinned[date];
    return { ...s, pinned };
  }),
});

export const addPhoto = (state: AppState, photo: Omit<Photo, 'id'>): AppState => ({
  ...state,
  photos: [...state.photos, { ...photo, id: `ph-${Date.now()}-${state.photos.length}` }],
});

export const retagPhoto = (state: AppState, photoId: string, tag: PhotoTag): AppState => ({
  ...state,
  photos: state.photos.map((p) => (p.id === photoId ? { ...p, tag } : p)),
});

export const removePhoto = (state: AppState, photoId: string): AppState => ({
  ...state,
  photos: state.photos.filter((p) => p.id !== photoId),
});

/** Agenda una idea como publicación de un día; si es promo, la activa en el POS ese día. */
export const scheduleIdea = (state: AppState, idea: Idea, text: string, date: string, time: string, kind: 'historia' | 'post'): AppState => {
  const slotId = `sl-${idea.id}-${date}`;
  const slots = [
    ...state.slots.filter((s) => s.id !== slotId),
    { id: slotId, kind, weekdays: [], date, time, tag: idea.tag, text, skipDates: [] },
  ];
  const promos = idea.promo
    ? [
        ...state.promos.filter((p) => !(p.date === date && p.title === idea.title)),
        { id: `promo-${idea.id}-${date}`, title: idea.title, date, productIds: idea.promo.productIds, discountPct: idea.promo.discountPct },
      ]
    : state.promos;
  return { ...state, slots, promos };
};

export const updateSlotText = (state: AppState, slotId: string, text: string): AppState => ({
  ...state,
  slots: state.slots.map((s) => (s.id === slotId ? { ...s, text } : s)),
});

export const setWeather = (state: AppState, weatherC: number): AppState => ({ ...state, weatherC });

// ——— Comandas abiertas ———
// Una mesa queda abierta mientras el cliente sigue pidiendo. El inventario se descuenta
// al cobrar, pero lo pedido en comandas abiertas ya se considera comprometido.

export const openOrder = (
  state: AppState,
  o: { id: string; table: number | null; mode: Mode; name?: string },
  now = new Date(),
): AppState =>
  o.table != null && state.orders.some((x) => x.table === o.table)
    ? state // la mesa ya tiene comanda abierta
    : { ...state, orders: [...state.orders, { ...o, items: [], openedAt: localIso(now) }] };

/** Suma o resta unidades de una línea (producto, presentación y adicionales). Si llega a 0, la línea se quita. */
export const changeOrderItem = (
  state: AppState, orderId: string, productId: string, presentationId: string, delta: number, optionIds: string[] = [],
): AppState => ({
  ...state,
  orders: state.orders.map((o) => {
    if (o.id !== orderId) return o;
    const key = itemKey(productId, presentationId, optionIds);
    const found = o.items.find((i) => i.key === key);
    const items = found
      ? o.items.flatMap((i) => (i.key !== key ? [i] : i.qty + delta <= 0 ? [] : [{ ...i, qty: i.qty + delta }]))
      : delta > 0
        ? [...o.items, { key, productId, presentationId, ...(optionIds.length ? { optionIds: [...optionIds].sort() } : {}), qty: delta }]
        : o.items;
    return { ...o, items };
  }),
});

export const cancelOrder = (state: AppState, orderId: string): AppState => ({
  ...state,
  orders: state.orders.filter((o) => o.id !== orderId),
});

/** Cobrar una comanda: registra la venta (descuenta insumos) y cierra la mesa. */
export const payOrder = (state: AppState, orderId: string, tip: number, payment: PaymentMethod, now = new Date()): CheckoutResult => {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return { ok: false, reason: 'vacio' };
  const r = checkout(state, { cart: order.items, mode: order.mode, tip, payment }, now);
  if (!r.ok) return r;
  const sale = { ...r.sale, label: orderLabel(order) };
  const sales = [...r.state.sales.slice(0, -1), sale];
  return { ...r, sale, state: cancelOrder({ ...r.state, sales }, orderId) };
};

// ——— Carta ———
// Categorías, productos, precios y temporada. Desactivar no borra: el producto vuelve
// con su precio y su receta. El historial de ventas guarda copia de nombres y precios,
// así que editar la carta no cambia el Dashboard.

export const addCategory = (state: AppState, name: string): AppState => ({
  ...state,
  categories: [...state.categories, { id: uniqueId(name, state.categories.map((c) => c.id)), name: name.trim() }],
});

/** Promociones es fija: no se renombra, no se oculta ni se borra. */
export const updateCategory = (state: AppState, id: string, patch: Partial<Omit<Category, 'id'>>): AppState => id === PROMO_CATEGORY_ID ? state : ({
  ...state,
  categories: state.categories.map((c) => (c.id === id ? { ...c, ...patch, name: (patch.name ?? c.name).trim() } : c)),
});

/** Solo se borra una categoría vacía; si tiene productos, se oculta. */
export const removeCategory = (state: AppState, id: string): AppState =>
  id === PROMO_CATEGORY_ID || state.products.some((p) => p.categoryId === id) ? state : { ...state, categories: state.categories.filter((c) => c.id !== id) };

/** Una promoción pierde los productos o tamaños que ya no están en la carta. */
const prunePromos = (products: Product[]): Product[] =>
  products.map((p) =>
    p.promo
      ? { ...p, promo: { ...p.promo, items: p.promo.items.filter((i) => products.some((x) => x.id === i.productId && !x.promo && x.presentations.some((v) => v.id === i.presentationId))) } }
      : p,
  );

export type ProductDraft = Omit<Product, 'id'> & { id?: string };

/** Crea o actualiza un producto. Devuelve el estado sin cambios si el producto tiene problemas. */
export const saveProduct = (state: AppState, draft: ProductDraft): AppState => {
  if (productProblems(draft).length) return state;
  const id = draft.id ?? uniqueId(draft.name, state.products.map((p) => p.id));
  const taken = new Set<string>();
  // Presentaciones nuevas reciben un id estable a partir de su nombre.
  const presentations = draft.presentations.map((pr) => {
    const pid = pr.id && !taken.has(pr.id) ? pr.id : uniqueId(`${id}-${pr.name}`, taken);
    taken.add(pid);
    return { ...pr, id: pid, name: pr.name.trim() };
  });
  const product: Product = { ...draft, id, name: draft.name.trim(), presentations };
  const exists = state.products.some((p) => p.id === id);
  const kept = new Set(presentations.map((p) => p.id));
  return {
    ...state,
    products: prunePromos(exists ? state.products.map((p) => (p.id === id ? product : p)) : [...state.products, product]),
    // Un tamaño que se quitó sale también de las comandas abiertas.
    orders: state.orders.map((o) => ({ ...o, items: o.items.filter((i) => i.productId !== id || kept.has(i.presentationId)) })),
  };
};

/** Quita un producto de la carta. Las comandas abiertas que lo tengan lo pierden. */
export const removeProduct = (state: AppState, id: string): AppState => ({
  ...state,
  products: prunePromos(state.products.filter((p) => p.id !== id)),
  orders: state.orders.map((o) => ({ ...o, items: o.items.filter((i) => i.productId !== id) })),
});

export const setProductActive = (state: AppState, id: string, active: boolean): AppState => ({
  ...state,
  products: state.products.map((p) => (p.id === id ? { ...p, active } : p)),
});

/** Crea (id vacío) o actualiza un grupo de adicionales. Los adicionales nuevos reciben id a partir del nombre. */
export const saveOptionGroup = (state: AppState, group: OptionGroup): AppState => {
  const id = group.id || uniqueId(group.name, state.optionGroups.map((g) => g.id));
  const taken = new Set(state.optionGroups.flatMap((g) => (g.id === id ? [] : g.options.map((o) => o.id))));
  const options = group.options.map((o) => {
    const oid = o.id && !taken.has(o.id) ? o.id : uniqueId(`${id}-${o.name}`, taken);
    taken.add(oid);
    return { ...o, id: oid, name: o.name.trim() };
  });
  const saved = { ...group, id, name: group.name.trim(), options, max: Math.max(1, Math.min(group.max, options.length)) };
  return {
    ...state,
    optionGroups: state.optionGroups.some((g) => g.id === id)
      ? state.optionGroups.map((g) => (g.id === id ? saved : g))
      : [...state.optionGroups, saved],
  };
};

/** Borra un grupo de adicionales: sale de los productos que lo ofrecían y de las comandas abiertas. */
export const removeOptionGroup = (state: AppState, id: string): AppState => {
  const gone = new Set(state.optionGroups.find((g) => g.id === id)?.options.map((o) => o.id) ?? []);
  return {
    ...state,
    optionGroups: state.optionGroups.filter((g) => g.id !== id),
    products: state.products.map((p) => ({ ...p, optionGroupIds: p.optionGroupIds.filter((x) => x !== id) })),
    orders: state.orders.map((o) => ({
      ...o,
      items: o.items.map((i) => {
        if (!i.optionIds?.some((x) => gone.has(x))) return i;
        const optionIds = i.optionIds.filter((x) => !gone.has(x));
        return { ...i, optionIds, key: itemKey(i.productId, i.presentationId, optionIds) };
      }),
    })),
  };
};

/** Reemplaza la carta completa (por ejemplo, volver a la carta base). Ventas e inventario no cambian. */
export const replaceCatalog = (state: AppState, catalog: Pick<AppState, 'categories' | 'lines' | 'optionGroups' | 'products'>): AppState => {
  const ids = new Set(catalog.products.map((p) => p.id));
  return {
    ...state,
    ...catalog,
    // Lo que ya no existe en la carta sale de las comandas abiertas.
    orders: state.orders.map((o) => ({ ...o, items: o.items.filter((i) => ids.has(i.productId)) })),
  };
};
