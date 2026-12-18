import type { AppState, CartItem, Ingredient, Mode, Option, Presentation, Product, Promo, RecipeLine } from '../types';

/** Lo que las reglas necesitan de la carta: productos y grupos de adicionales. */
export type Catalog = Pick<AppState, 'products' | 'optionGroups'>;

export const clp = (n: number) =>
  '$' + Math.round(n).toLocaleString('es-CL', { maximumFractionDigits: 0 });

export const findPresentation = (products: Product[], productId: string, presentationId: string) => {
  const product = products.find((p) => p.id === productId);
  const presentation = product?.presentations.find((v) => v.id === presentationId);
  return { product, presentation };
};

/** Precio de la presentación en la modalidad, o undefined si no se ofrece en ella. */
export const priceFor = (presentation: Presentation, mode: Mode): number | undefined => presentation.prices[mode];

export const offeredIn = (presentation: Presentation, mode: Mode) => priceFor(presentation, mode) != null;

/** Presentaciones que se venden en una modalidad (por ejemplo, solo Taza para servir). */
export const presentationsFor = (product: Product, mode: Mode) => product.presentations.filter((p) => offeredIn(p, mode));

export const recipeFor = (presentation: Presentation, mode: Mode): RecipeLine[] =>
  mode === 'llevar' && presentation.recipe.llevar ? presentation.recipe.llevar : presentation.recipe.servir;

/** Opciones elegidas, buscadas en todos los grupos de la carta. */
export const findOptions = (catalog: Pick<Catalog, 'optionGroups'>, optionIds: string[] = []): Option[] =>
  optionIds.flatMap((id) => {
    for (const g of catalog.optionGroups) {
      const o = g.options.find((x) => x.id === id);
      if (o) return [o];
    }
    return [];
  });

/** Receta completa de una línea de comanda: presentación más adicionales. */
export const itemRecipe = (catalog: Catalog, item: Pick<CartItem, 'productId' | 'presentationId' | 'optionIds'>, mode: Mode): RecipeLine[] => {
  const { product, presentation } = findPresentation(catalog.products, item.productId, item.presentationId);
  if (!presentation) return [];
  // Una promoción descuenta lo de cada producto que incluye (sus recetas actuales).
  if (product?.promo)
    return product.promo.items.flatMap((i) => {
      const { product: inner, presentation: pres } = findPresentation(catalog.products, i.productId, i.presentationId);
      if (!pres || inner?.promo) return [];
      return recipeFor(pres, mode).map((l) => ({ ...l, qty: l.qty * i.qty }));
    });
  return [...recipeFor(presentation, mode), ...findOptions(catalog, item.optionIds).flatMap((o) => o.recipe)];
};

/** Descuento de promo vigente hoy para un producto (0 si no hay). */
export const promoDiscount = (promos: Promo[], productId: string, today: string) =>
  promos.find((p) => p.date === today && p.productIds.includes(productId))?.discountPct ?? 0;

/** Precio base de la presentación con descuento, redondeado a la decena. 0 si no se ofrece. */
export const unitPrice = (presentation: Presentation, mode: Mode, discountPct = 0) =>
  Math.round(((priceFor(presentation, mode) ?? 0) * (1 - discountPct / 100)) / 10) * 10;

/** Precio unitario de una línea: presentación (con promo) más adicionales (sin descuento). */
export const itemUnitPrice = (catalog: Catalog, item: Pick<CartItem, 'productId' | 'presentationId' | 'optionIds'>, mode: Mode, discountPct = 0) => {
  const { presentation } = findPresentation(catalog.products, item.productId, item.presentationId);
  if (!presentation) return 0;
  return unitPrice(presentation, mode, discountPct) + findOptions(catalog, item.optionIds).reduce((s, o) => s + o.price, 0);
};

/** Nombres de presentación que no aportan en la comanda ni en el historial. */
const PLAIN = new Set(['Normal', 'Taza', 'Unidad']);

/** Nombre de una línea de venta: "Capuchino · Grande + Vainilla". */
export const itemName = (product: Product, presentation: Presentation, options: Option[] = []) =>
  `${product.name}${PLAIN.has(presentation.name) ? '' : ` · ${presentation.name}`}${options.length ? ` + ${options.map((o) => o.name).join(', ')}` : ''}`;

/** Identificador estable de una línea: mismo producto, presentación y adicionales = misma línea. */
export const itemKey = (productId: string, presentationId: string, optionIds: string[] = []) =>
  [productId, presentationId, ...[...optionIds].sort()].join(':');

/** Costo de los insumos clave de una unidad (base del margen estimado). */
export const recipeCost = (lines: RecipeLine[], ingredients: Ingredient[]) =>
  lines.reduce((sum, l) => sum + l.qty * (ingredients.find((i) => i.id === l.ingredientId)?.unitCost ?? 0), 0);

export const cartSubtotal = (cart: CartItem[], catalog: Catalog, mode: Mode, promos: Promo[], today: string) =>
  cart.reduce((sum, item) => sum + itemUnitPrice(catalog, item, mode, promoDiscount(promos, item.productId, today)) * item.qty, 0);
