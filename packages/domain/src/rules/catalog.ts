// Reglas de la carta: identificadores, validación de precios y promociones.

import type { Mode, OptionGroup, Presentation, Product, PromoDeal, Recipe, RecipeLine } from '../types';
import { parseYmd, weekdayMon0, WEEKDAYS_SHORT } from './dates';
import { findPresentation, itemName } from './pricing';

/** "Torta Celestial" → "torta-celestial" (sin tildes ni símbolos). */
export const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';

/** Texto sin tildes ni mayúsculas, para comparar «cafe» con «Café». */
export const plainText = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Palabras de una búsqueda, ya sin tildes ni mayúsculas; vacío si no hay nada que buscar. */
export const searchWords = (query: string) => plainText(query).split(/\s+/).filter(Boolean);

/** El texto contiene todas las palabras, en cualquier orden y sin importar tildes. */
export const matchesSearch = (text: string, words: string[]) => {
  const haystack = plainText(text);
  return words.every((word) => haystack.includes(word));
};

/** Id nuevo que no choca con los existentes: "pizza", "pizza-2", "pizza-3"… */
export const uniqueId = (base: string, taken: Iterable<string>) => {
  const set = new Set(taken);
  const root = slug(base);
  if (!set.has(root)) return root;
  let n = 2;
  while (set.has(`${root}-${n}`)) n++;
  return `${root}-${n}`;
};

/** Una presentación se puede vender si tiene precio en al menos una modalidad. */
/** Categoría fija de la carta: siempre existe, aunque hoy no haya ninguna promoción. */
export const PROMO_CATEGORY_ID = 'promociones';

export const isPromo = (p: Pick<Product, 'categoryId'>) => p.categoryId === PROMO_CATEGORY_ID;

/** Se puede vender hoy: los productos normales siempre; una promo solo en sus días. */
export const availableToday = (p: Pick<Product, 'promo'>, today: string) =>
  !p.promo || p.promo.weekdays.includes(weekdayMon0(parseYmd(today)));

/** "Todos los días", "Mar a Vie" o "Lun, Mié, Sáb". */
export const weekdaysLabel = (days: number[]) => {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7) return 'Todos los días';
  if (d.length === 0) return 'Ningún día';
  const run = d.length >= 3 && d[d.length - 1] - d[0] === d.length - 1;
  return run ? `${WEEKDAYS_SHORT[d[0]]} a ${WEEKDAYS_SHORT[d[d.length - 1]]}` : d.map((x) => WEEKDAYS_SHORT[x]).join(', ');
};

/** "1 Capuchino · Taza + 1 Porción de kuchen". */
export const promoContents = (products: Product[], deal: PromoDeal) =>
  deal.items
    .map((i) => {
      const { product, presentation } = findPresentation(products, i.productId, i.presentationId);
      return product && presentation ? `${i.qty} ${itemName(product, presentation)}` : null;
    })
    .filter(Boolean)
    .join(' + ');

export const isSellable = (p: Presentation) => Object.values(p.prices).some((v) => v != null && v > 0);

/** Problemas que impiden guardar un producto. Lista vacía = se puede guardar. */
export const productProblems = (p: Pick<Product, 'name' | 'presentations' | 'promo'>): string[] => {
  const out: string[] = [];
  if (!p.name.trim()) out.push('Falta el nombre del producto.');
  if (p.promo) {
    if (p.promo.items.length === 0) out.push('Agrega al menos un producto a la promoción.');
    if (p.promo.items.some((i) => !i.productId || !i.presentationId || !(i.qty > 0))) out.push('Cada producto de la promoción necesita un tamaño y una cantidad.');
    if (p.promo.weekdays.length === 0) out.push('Elige al menos un día para la promoción.');
  }
  if (p.presentations.length === 0) out.push('Agrega al menos un tamaño o formato.');
  if (p.presentations.some((x) => !x.name.trim())) out.push('Cada tamaño necesita un nombre.');
  if (p.presentations.some((x) => !isSellable(x))) out.push('Cada tamaño necesita un precio para servir, para llevar o ambos.');
  if (p.presentations.some((x) => x.recipe.servir.some((l) => !l.ingredientId || !(l.qty > 0))))
    out.push('Cada insumo de la receta necesita un insumo elegido y una cantidad mayor que 0.');
  const names = p.presentations.map((x) => x.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) out.push('Hay dos tamaños con el mismo nombre.');
  return out;
};

/** Rango de precios de un producto en una modalidad, para mostrar "$3.000 a $3.500". */
export const priceRange = (p: Product, mode: Mode) => {
  const prices = p.presentations.map((x) => x.prices[mode]).filter((v): v is number => v != null);
  return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : undefined;
};


/** Vasos con tapa que se suman al vender para llevar, por tamaño. */
export const CUP_IDS = ['vaso-chico', 'vaso-mediano', 'vaso-grande'] as const;
export type CupId = (typeof CUP_IDS)[number];
/** Id real del insumo de cada vaso (en la base son UUID); por defecto, el mismo nombre lógico. */
export type CupIngredients = Record<CupId, string>;
const IDENTITY_CUPS: CupIngredients = { 'vaso-chico': 'vaso-chico', 'vaso-mediano': 'vaso-mediano', 'vaso-grande': 'vaso-grande' };

/** Reconoce los vasos del inventario por su nombre (Vasos chicos, Vaso mediano…). */
export const cupIngredients = (ingredients: Array<{ id: string; name: string }>): Partial<CupIngredients> => {
  const out: Partial<CupIngredients> = {};
  for (const ing of ingredients) {
    const n = ing.name.toLowerCase();
    if (!n.startsWith('vaso')) continue;
    const cup = n.includes('chico') ? 'vaso-chico' : n.includes('mediano') ? 'vaso-mediano' : n.includes('grande') ? 'vaso-grande' : undefined;
    if (cup && !out[cup]) out[cup] = ing.id;
  }
  return out;
};

const sameLines = (a: RecipeLine[], b: RecipeLine[]) =>
  a.length === b.length && a.every((l, i) => l.ingredientId === b[i].ingredientId && l.qty === b[i].qty);

/** Vaso que suma la receta para llevar, si es la misma de servir más un vaso. */
export const cupOf = (r: Recipe, cups: Partial<CupIngredients> = IDENTITY_CUPS): CupId | undefined =>
  CUP_IDS.find((id) => !!cups[id] && !!r.llevar && sameLines(r.llevar, [...r.servir, { ingredientId: cups[id]!, qty: 1 }]));

/** Arma la receta desde lo que se edita en Carta: insumos base y el vaso que suma para llevar. */
export const buildRecipe = (servir: RecipeLine[], cup?: CupId, cups: Partial<CupIngredients> = IDENTITY_CUPS): Recipe => ({
  servir,
  llevar: cup && cups[cup] ? [...servir, { ingredientId: cups[cup]!, qty: 1 }] : undefined,
});

/** Presentación única de una promoción: mismo precio para servir y llevar, sin receta propia. */
export const promoPresentation = (price?: number): Presentation => ({
  id: 'promo', name: 'Promo', prices: { servir: price, llevar: price }, recipe: { servir: [] },
});

/** Vaso sugerido según el nombre del tamaño (Chico, Grande…); mediano si no se reconoce. */
export const suggestedCup = (presentationName: string): CupId => {
  const n = presentationName.toLowerCase();
  return n.includes('chico') ? 'vaso-chico' : n.includes('grande') ? 'vaso-grande' : 'vaso-mediano';
};

/**
 * Qué recetas usan un insumo: nombres de productos (cualquier tamaño o modalidad) y de
 * adicionales. Sirve para avisar antes de eliminar el insumo.
 */
export const ingredientUsage = (
  catalog: { products: Product[]; optionGroups: OptionGroup[] },
  ingredientId: string,
): { products: string[]; options: string[] } => {
  const uses = (lines?: RecipeLine[]) => !!lines?.some((l) => l.ingredientId === ingredientId);
  const products = catalog.products
    .filter((p) => !isPromo(p) && p.presentations.some((pr) => uses(pr.recipe.servir) || uses(pr.recipe.llevar)))
    .map((p) => p.name);
  const options = catalog.optionGroups.flatMap((g) => g.options.filter((o) => uses(o.recipe)).map((o) => o.name));
  return { products: [...new Set(products)], options: [...new Set(options)] };
};
