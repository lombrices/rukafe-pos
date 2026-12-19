import type { CartItem, Ingredient, Mode, OpenOrder } from '../types';
import { daysBetween } from './dates';
import { findPresentation, itemRecipe, offeredIn, type Catalog } from './pricing';

/** Suma lo que consume un pedido completo, insumo por insumo (presentación más adicionales). */
export const requirementsFor = (cart: CartItem[], catalog: Catalog, mode: Mode) => {
  const req = new Map<string, number>();
  for (const item of cart)
    for (const line of itemRecipe(catalog, item, mode))
      req.set(line.ingredientId, (req.get(line.ingredientId) ?? 0) + line.qty * item.qty);
  return req;
};

/** Lo que tienen comprometido todas las comandas abiertas (cada una con su modo). */
export const requirementsForOrders = (orders: OpenOrder[], catalog: Catalog) => {
  const total = new Map<string, number>();
  for (const o of orders)
    for (const [id, q] of requirementsFor(o.items, catalog, o.mode)) total.set(id, (total.get(id) ?? 0) + q);
  return total;
};

/** Stock libre: lo que queda menos lo comprometido en comandas abiertas. */
export const freeStock = (ingredients: Ingredient[], reserved: Map<string, number>): Ingredient[] =>
  ingredients.map((i) => ({ ...i, stock: i.stock - (reserved.get(i.id) ?? 0) }));

/** Insumos que no alcanzan para el pedido. */
export const shortages = (req: Map<string, number>, ingredients: Ingredient[]) =>
  [...req].flatMap(([id, qty]) => {
    const ing = ingredients.find((i) => i.id === id);
    return ing && ing.stock < qty ? [{ ingredient: ing, needed: qty }] : [];
  });

/**
 * Insumos cuyo stock libre (lotes menos lo comprometido en comandas abiertas) no alcanza
 * para lo que pide una línea. Una línea sin receta nunca falta.
 */
export const stockShortages = (need: Map<string, number>, freeOf: (ingredientId: string) => number) =>
  [...need].flatMap(([ingredientId, needed]) => {
    const free = freeOf(ingredientId);
    // Tolerancia para los decimales de numeric(12,3).
    return needed - free > 1e-6 ? [{ ingredientId, needed, free }] : [];
  });

/** Texto del aviso: "No alcanza Leche (quedan 300 ml, se necesitan 450 ml)". */
export const shortageText = (items: { name: string; unit: Ingredient['unit']; needed: number; free: number }[]) =>
  items.length === 0 ? '' : `No alcanza ${items.map((s) =>
    `${s.name} (quedan ${fmtQty(Math.max(0, s.free), s.unit)}, se necesitan ${fmtQty(s.needed, s.unit)})`).join(', ')}`;

/** Cuántas unidades se pueden preparar de una línea con el stock actual. 0 si no se vende en esa modalidad. */
export const maxUnits = (
  catalog: Catalog,
  item: Pick<CartItem, 'productId' | 'presentationId' | 'optionIds'>,
  mode: Mode,
  ingredients: Ingredient[],
) => {
  const { presentation } = findPresentation(catalog.products, item.productId, item.presentationId);
  if (!presentation || !offeredIn(presentation, mode)) return 0;
  const need = new Map<string, number>();
  for (const l of itemRecipe(catalog, item, mode)) need.set(l.ingredientId, (need.get(l.ingredientId) ?? 0) + l.qty);
  if (need.size === 0) return Infinity;
  return Math.min(...[...need].map(([id, q]) => Math.floor((ingredients.find((i) => i.id === id)?.stock ?? 0) / q)));
};

/**
 * Descuenta insumos. En perecibles consume primero el lote que vence antes (FIFO por vencimiento).
 * Devuelve una lista nueva, sin mutar la original.
 */
export const consume = (ingredients: Ingredient[], req: Map<string, number>): Ingredient[] =>
  ingredients.map((ing) => {
    const qty = req.get(ing.id);
    if (!qty) return ing;
    if (!ing.perishable) return { ...ing, stock: Math.max(0, ing.stock - qty) };
    let left = qty;
    const lots = [...ing.lots]
      .sort((a, b) => a.expires.localeCompare(b.expires))
      .map((lot) => {
        const take = Math.min(lot.qty, left);
        left -= take;
        return { ...lot, qty: lot.qty - take };
      })
      .filter((lot) => lot.qty > 0);
    return { ...ing, lots, stock: lots.reduce((s, l) => s + l.qty, 0) };
  });

export interface Purchase {
  ingredientId: string;
  qty: number;
  unitCost: number;
  expires?: string;
}

/** Registra una compra: suma stock, guarda el lote si es perecible y recuerda la compra para "repetir". */
export const purchase = (ingredients: Ingredient[], p: Purchase): Ingredient[] =>
  ingredients.map((ing) => {
    if (ing.id !== p.ingredientId) return ing;
    const lots = ing.perishable && p.expires ? [...ing.lots, { qty: p.qty, expires: p.expires }] : ing.lots;
    return {
      ...ing,
      lots,
      stock: ing.perishable ? lots.reduce((s, l) => s + l.qty, 0) : ing.stock + p.qty,
      unitCost: p.unitCost,
      lastPurchase: { qty: p.qty, unitCost: p.unitCost },
    };
  });

export const isLow = (ing: Ingredient) => ing.stock <= ing.minStock;

/** Lote que vence antes y cuántos días le quedan. */
export const nextExpiry = (ing: Ingredient, today: string) => {
  if (!ing.perishable || ing.lots.length === 0) return undefined;
  const lot = [...ing.lots].sort((a, b) => a.expires.localeCompare(b.expires))[0];
  return { ...lot, days: daysBetween(today, lot.expires) };
};

export const EXPIRY_WARNING_DAYS = 2;

export const isExpiringSoon = (ing: Ingredient, today: string) => {
  const e = nextExpiry(ing, today);
  return !!e && e.days <= EXPIRY_WARNING_DAYS;
};

export const fmtQty = (qty: number, unit: Ingredient['unit']) => {
  if (unit === 'g' && qty >= 1000) return `${(qty / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} kg`;
  if (unit === 'ml' && qty >= 1000) return `${(qty / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} L`;
  return `${Math.round(qty).toLocaleString('es-CL')} ${unit === 'u' ? 'u' : unit}`;
};

/** Meta de cobertura para la barra de Inventario: la barra llena = 30 días de consumo. */
/**
 * Estado de un insumo para Inventario, sin estimaciones de consumo:
 * cuánto queda frente a la última compra, si está bajo el mínimo y qué lote vence pronto.
 */
export const stockHealth = (ing: Ingredient, today: string) => {
  const full = Math.max(ing.lastPurchase.qty, ing.minStock, ing.stock, 1);
  const level = ing.stock / full;
  const minLevel = ing.minStock / full;
  const low = isLow(ing);
  const expiry = nextExpiry(ing, today);
  const expiring = isExpiringSoon(ing, today);
  return { level, minLevel, low, expiry, expiring, attention: low || expiring };
};
