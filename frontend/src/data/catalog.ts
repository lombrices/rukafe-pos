// Carta base de Ruka.fe, cargada desde la carta real (Menú Ruka.fe, Menú Marley y
// Menú para llevar, diciembre 2026). Precios de la carta; recetas referenciales.
// La pastelería y las tortas no tienen precio en la carta: sus precios son referenciales.
//
// Regla de la carta: para servir hay un precio único (Taza); para llevar hay tamaños
// (Chico, Mediano, Grande). Si una presentación no tiene precio en una modalidad, no se ofrece en ella.

import type { Category, Line, OptionGroup, Presentation, Product, RecipeLine } from '@rukafe/domain/types';
import { PROMO_CATEGORY_ID, slug } from '@rukafe/domain/rules/catalog';

export const seedCategories = (): Category[] => [
  { id: PROMO_CATEGORY_ID, name: 'Promociones' },
  { id: 'calientes', name: 'Calientes' },
  { id: 'te', name: 'Té e infusiones' },
  { id: 'frias', name: 'Frías' },
  { id: 'helados', name: 'Helados' },
  { id: 'pasteleria', name: 'Pastelería' },
  { id: 'tortas', name: 'Tortas' },
  { id: 'panes', name: 'Panes y pizzas' },
];

export const seedLines = (): Line[] => [
  { id: 'especialidad', name: 'Especialidad' },
  { id: 'marley', name: 'Marley' },
];

type R = [string, number][];
const lines = (r: R = []): RecipeLine[] => r.map(([ingredientId, qty]) => ({ ingredientId, qty }));

type Size = 'Chico' | 'Mediano' | 'Grande';
/** Para llevar suma el vaso con tapa de su tamaño. */
const cup = (r: R, size: Size = 'Mediano'): R => [...r, [`vaso-${size.toLowerCase()}`, 1]];

/** Presentación solo para servir. */
const taza = (id: string, price: number, r: R, name = 'Taza'): Presentation => ({
  id: `${id}-taza`, name, prices: { servir: price }, recipe: { servir: lines(r) },
});

/** Presentación solo para llevar (tamaño de vaso). */
const vaso = (id: string, size: Size, price: number, r: R): Presentation => ({
  id: `${id}-${size.toLowerCase()}`, name: size, prices: { llevar: price }, recipe: { servir: lines(r), llevar: lines(cup(r, size)) },
});

/** Mismo precio para servir y para llevar. `llevaVaso` agrega un vaso mediano con tapa al llevar. */
const unidad = (id: string, price: number, r: R = [], llevaVaso = false, name = 'Unidad'): Presentation => ({
  id: `${id}-${slug(name)}`, name, prices: { servir: price, llevar: price },
  recipe: { servir: lines(r), llevar: llevaVaso ? lines(cup(r)) : undefined },
});

const product = (
  id: string, name: string, categoryId: string, presentations: Presentation[],
  extra: Partial<Pick<Product, 'lineId' | 'seasonal' | 'active' | 'optionGroupIds'>> = {},
): Product => ({ id, name, categoryId, presentations, seasonal: false, active: true, optionGroupIds: [], ...extra });

export const seedOptionGroups = (): OptionGroup[] => [
  {
    id: 'syrup', name: 'Syrup', min: 0, max: 2,
    options: ['Vainilla', 'Caramelo', 'Avellana', 'Irish cream'].map((n) => ({
      id: `syrup-${slug(n)}`, name: n, price: 500, recipe: [],
    })),
  },
  {
    id: 'adicional-marley', name: 'Adicional Marley', min: 0, max: 3,
    options: ['Chai', 'Canela', 'Vainilla'].map((n) => ({ id: `marley-${n.toLowerCase()}`, name: n, price: 500, recipe: [] })),
  },
  {
    id: 'bano', name: 'Baño', min: 0, max: 1,
    options: [{ id: 'bano-chocolate', name: 'Baño de chocolate', price: 500, recipe: [] }],
  },
];

// Las recetas usan solo los insumos esenciales de data/seed.ts. Cantidades referenciales.
const ESP = { lineId: 'especialidad' };
const MAR = { lineId: 'marley' };
const SYRUP = { ...ESP, optionGroupIds: ['syrup'] };
const MAR_ADD = { ...MAR, optionGroupIds: ['adicional-marley'] };

/** Bebida de especialidad: Taza para servir y los tamaños para llevar que dice la carta. */
const esp = (id: string, name: string, servir: number, sizes: [Size, number, R][], r: R, extra = {}) =>
  product(id, name, 'calientes', [taza(id, servir, r), ...sizes.map(([s, p, rr]) => vaso(id, s, p, rr))], { ...ESP, ...extra });

export const seedProducts = (): Product[] => [
  // ——— Calientes · Café de especialidad ———
  ...([['60', '60%', 'choco-dark'], ['62', '62%', 'choco-dark'], ['blanco', 'blanco', 'choco-blanco']] as const).map(([k, label, choco]) =>
    esp(`chocolate-${k}`, `Chocolate caliente ${label}`, 3900,
      [['Mediano', 3900, [[choco, 30], ['leche', 250]]], ['Grande', 4500, [[choco, 40], ['leche', 330]]]],
      [[choco, 30], ['leche', 200]]),
  ),
  esp('espresso', 'Espresso', 2000, [['Chico', 2000, [['cafe', 9]]]], [['cafe', 9]]),
  esp('doble', 'Doble espresso', 2500, [['Chico', 2500, [['cafe', 18]]]], [['cafe', 18]]),
  esp('americano', 'Americano', 3000, [['Mediano', 3000, [['cafe', 18]]], ['Grande', 3500, [['cafe', 27]]]], [['cafe', 18]], SYRUP),
  esp('capuchino', 'Capuchino', 3500, [['Mediano', 3500, [['cafe', 18], ['leche', 220]]]], [['cafe', 18], ['leche', 150]], SYRUP),
  esp('mocaccino', 'Mocaccino', 3700,
    [['Mediano', 3700, [['cafe', 18], ['leche', 200], ['choco-dark', 15]]], ['Grande', 4300, [['cafe', 18], ['leche', 280], ['choco-dark', 20]]]],
    [['cafe', 18], ['leche', 150], ['choco-dark', 15]], SYRUP),
  esp('latte', 'Latte', 3700, [['Grande', 3900, [['cafe', 18], ['leche', 300]]]], [['cafe', 18], ['leche', 200]], SYRUP),
  esp('chai', 'Chai latte', 3700, [['Grande', 3900, [['leche', 300]]]], [['leche', 200]], SYRUP),
  esp('gold', 'Gold latte', 3700, [['Grande', 3900, [['leche', 300]]]], [['leche', 200]], SYRUP),
  esp('matcha', 'Matcha latte', 3700, [['Grande', 3900, [['leche', 300]]]], [['leche', 200]], SYRUP),

  // ——— Calientes · Marley, café de grano ———
  product('chocolate-marley', 'Chocolate caliente Marley', 'calientes', [
    taza('chocolate-marley', 3500, [['leche', 200]]),
    vaso('chocolate-marley', 'Mediano', 3000, [['leche', 250]]),
    vaso('chocolate-marley', 'Grande', 3500, [['leche', 330]]),
  ], MAR),
  product('espresso-marley', 'Espresso Marley', 'calientes', [
    taza('espresso-marley', 2000, [['cafe-marley', 9]]), vaso('espresso-marley', 'Chico', 2000, [['cafe-marley', 9]]),
  ], MAR),
  product('doble-marley', 'Doble espresso Marley', 'calientes', [
    taza('doble-marley', 2500, [['cafe-marley', 18]]), vaso('doble-marley', 'Chico', 2500, [['cafe-marley', 18]]),
  ], MAR),
  product('americano-marley', 'Americano Marley', 'calientes', [
    taza('americano-marley', 3000, [['cafe-marley', 18]]),
    vaso('americano-marley', 'Mediano', 2700, [['cafe-marley', 18]]),
    vaso('americano-marley', 'Grande', 3000, [['cafe-marley', 27]]),
  ], MAR_ADD),
  ...([['capuchino', 'Capuchino', 3500, 150], ['mocaccino', 'Mocaccino', 3700, 150], ['latte', 'Latte', 3700, 200]] as const).map(
    ([id, name, servir, milk]) =>
      product(`${id}-marley`, `${name} Marley`, 'calientes', [
        taza(`${id}-marley`, servir, [['cafe-marley', 18], ['leche', milk]]),
        vaso(`${id}-marley`, 'Mediano', 3000, [['cafe-marley', 18], ['leche', milk + 70]]),
        vaso(`${id}-marley`, 'Grande', 3500, [['cafe-marley', 18], ['leche', milk + 150]]),
      ], MAR_ADD),
  ),

  // ——— Té e infusiones ———
  ...([['infusion', 'Infusión'], ['cacao', 'Infusión cáscaras de cacao'], ['cascara', 'Infusión cáscaras de café']] as const).map(
    ([id, name]) => product(id, name, 'te', [
      taza(id, 2900, [], '250 cc'), vaso(id, 'Mediano', 2900, []), vaso(id, 'Grande', 2900, []),
    ]),
  ),
  product('tetera', 'Tetera', 'te', [taza('tetera', 5000, [], '500 cc')]),

  // ——— Frías (mismo precio para servir y para llevar) ———
  product('jugo', 'Jugo natural', 'frias', [unidad('jugo', 3500, [], true)]),
  product('cafehelado', 'Café helado con helado', 'frias', [unidad('cafehelado', 4300, [['cafe', 18], ['helado', 80]], true)]),
  product('batido', 'Batido (leche y fruta)', 'frias', [unidad('batido', 4000, [['leche', 200]], true)]),
  product('frappuccino', 'Frappuccino', 'frias', [unidad('frappuccino', 4000, [['cafe', 18], ['leche', 150]], true)]),
  product('tehelado', 'Té e infusión con hielo', 'frias', [unidad('tehelado', 3500, [], true)]),
  product('matchahelado', 'Matcha latte con hielo', 'frias', [unidad('matchahelado', 4000, [['leche', 200]], true)]),
  product('bebida', 'Bebida', 'frias', [unidad('bebida', 2000, [])]),
  product('agua', 'Agua', 'frias', [unidad('agua', 1500, [])]),
  product('lata', 'Jugo en lata', 'frias', [unidad('lata', 2000, [])]),
  product('kombucha', 'Kombucha', 'frias', [unidad('kombucha', 3500, [])]),

  // ——— Helados ———
  product('helado', 'Helado artesanal', 'helados', [
    unidad('helado', 2000, [['helado', 120]], false, 'Simple'),
    unidad('helado', 2800, [['helado', 220]], false, 'Doble'),
  ], { optionGroupIds: ['bano'] }),
  product('copa', 'Copa de helado con salsa', 'helados', [unidad('copa', 4000, [['helado', 200]])]),
  product('soft', 'Barquillo soft', 'helados', [unidad('soft', 1500, [])], { seasonal: true, optionGroupIds: ['bano'] }),

  // ——— Pastelería (vitrina; precios referenciales). Se descuenta por porción o unidad. ———
  ...([['maracuya', 'Maracuyá'], ['frambuesa', 'Frambuesa'], ['arandano', 'Arándano']] as const).map(([id, n]) =>
    product(`cheesecake-${id}`, `Cheesecake de ${n.toLowerCase()}`, 'pasteleria', [unidad(`cheesecake-${id}`, 3800, [], false, 'Porción')], { seasonal: true }),
  ),
  product('kuchen', 'Kuchen sureño', 'pasteleria', [unidad('kuchen', 3200, [], false, 'Porción')], { seasonal: true }),
  product('pielimon', 'Pie de limón', 'pasteleria', [unidad('pielimon', 3300, [['porc-pie', 1]], false, 'Porción')], { seasonal: true }),
  product('tiramisu', 'Tiramisú', 'pasteleria', [unidad('tiramisu', 3900, [], false, 'Porción')], { seasonal: true, active: false }),
  product('muffin', 'Muffin', 'pasteleria', [unidad('muffin', 2200, [])]),
  product('dona', 'Dona', 'pasteleria', [unidad('dona', 2000, [])]),

  // ——— Tortas (precios referenciales). Una torta entera equivale a 12 porciones. ———
  ...([
    ['celestial', 'Torta celestial', 4000, 30000, false],
    ['tortachoco', 'Torta de chocolate', 4200, 32000, false],
    ['tresleches', 'Torta tres leches', 4000, 30000, true],
  ] as const).map(([id, name, porcion, entera, seasonal]) =>
    product(id, name, 'tortas', [
      unidad(id, porcion, [], false, 'Porción'),
      unidad(id, entera, [], false, 'Entera'),
    ], { seasonal, active: !seasonal }),
  ),

  // ——— Panes y pizzas. Las pizzas son de reventa: 1 unidad por venta, por sabor. ———
  product('pizza', 'Pizza', 'panes', (['Napolitana', 'Queso', 'Pepperoni', 'Vegetariana'] as const).map((n) =>
    unidad('pizza', 6000, [[`pizza-${n.toLowerCase()}`, 1]], false, n))),
  product('ciabatta', 'Pan ciabatta', 'panes', [unidad('ciabatta', 4000, [['ciabatta', 1]])]),

  // ——— Promociones: juntan productos de la carta con un precio propio, solo algunos días ———
  promo('promo-once', 'Once: capuchino + kuchen', 5900, [['capuchino', 'capuchino-taza', 1], ['kuchen', 'kuchen-porcion', 1]], [1, 2, 3, 4]),
];

/** Promoción: una sola presentación con el mismo precio para servir y llevar; la receta sale de lo que incluye. */
export const promoPresentation = (price?: number): Presentation => ({
  id: 'promo', name: 'Promo', prices: { servir: price, llevar: price }, recipe: { servir: [] },
});

function promo(id: string, name: string, price: number, items: [string, string, number][], weekdays: number[]): Product {
  return {
    ...product(id, name, PROMO_CATEGORY_ID, [promoPresentation(price)]),
    promo: { items: items.map(([productId, presentationId, qty]) => ({ productId, presentationId, qty })), weekdays },
  };
}
