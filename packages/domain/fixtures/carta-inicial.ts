// Carta inicial del café para la base de producción, tomada de las cartas impresas
// (Menú Rüka.fe, Menú Marley y Menú para llevar). Solo productos, tamaños, precios y
// adicionales: sin insumos ni recetas, que el dueño configura después desde Carta.
//
// Regla de la carta: para servir hay un precio único (Taza); para llevar hay tamaños
// (Chico, Mediano, Grande). Una presentación sin precio en una modalidad no se ofrece en ella.
// Frías, helados y pastelería tienen el mismo precio para servir y para llevar.

import type { Category, Line, OptionGroup, Presentation, Product } from '../src/types';

export const initialCategories = (): Category[] => [
  { id: 'calientes', name: 'Calientes' },
  { id: 'te', name: 'Té e infusiones' },
  { id: 'frias', name: 'Frías' },
  { id: 'helados', name: 'Helados' },
  { id: 'pasteleria', name: 'Pastelería' },
];

export const initialLines = (): Line[] => [
  { id: 'especialidad', name: 'Especialidad' },
  { id: 'marley', name: 'Marley' },
];

export const initialOptionGroups = (): OptionGroup[] => [
  {
    id: 'syrup', name: 'Syrup', min: 0, max: 2,
    options: ['Vainilla', 'Caramello', 'Avellana', 'Irish cream'].map((name) => ({ id: `syrup-${name}`, name, price: 500, recipe: [] })),
  },
  {
    id: 'adicional-marley', name: 'Adicional Marley', min: 0, max: 3,
    options: ['Chai', 'Canela', 'Vainilla'].map((name) => ({ id: `marley-${name}`, name, price: 500, recipe: [] })),
  },
  {
    id: 'bano', name: 'Baño', min: 0, max: 1,
    options: [{ id: 'bano-chocolate', name: 'Baño de chocolate', price: 500, recipe: [] }],
  },
];

type Size = 'Chico' | 'Mediano' | 'Grande';
const NO_RECIPE = { servir: [] };

/** Solo para servir. */
const taza = (price: number, name = 'Taza'): Presentation => ({ id: '', name, prices: { servir: price }, recipe: NO_RECIPE });
/** Solo para llevar, por tamaño de vaso. */
const vaso = (size: Size, price: number): Presentation => ({ id: '', name: size, prices: { llevar: price }, recipe: NO_RECIPE });
/** Mismo precio para servir y para llevar. */
const unidad = (price: number, name = 'Unidad'): Presentation => ({ id: '', name, prices: { servir: price, llevar: price }, recipe: NO_RECIPE });

const product = (id: string, name: string, categoryId: string, presentations: Presentation[],
  extra: Partial<Pick<Product, 'lineId' | 'seasonal' | 'active' | 'optionGroupIds'>> = {}): Product =>
  ({ id, name, categoryId, presentations, seasonal: false, active: true, optionGroupIds: [], ...extra });

const ESP = { lineId: 'especialidad' };
const SYRUP = { ...ESP, optionGroupIds: ['syrup'] };
const MAR = { lineId: 'marley' };
const MAR_ADD = { ...MAR, optionGroupIds: ['adicional-marley'] };

/** Bebida caliente: Taza para servir y los tamaños para llevar de la carta. */
const caliente = (id: string, name: string, servir: number, sizes: [Size, number][], extra = {}) =>
  product(id, name, 'calientes', [taza(servir), ...sizes.map(([size, price]) => vaso(size, price))], extra);

export const initialProducts = (): Product[] => [
  // ——— Calientes · Café de especialidad (Rüka.fe) ———
  caliente('chocolate-60', 'Chocolate caliente 60%', 3900, [['Mediano', 3900], ['Grande', 4500]], SYRUP),
  caliente('chocolate-62', 'Chocolate caliente 62%', 3900, [['Mediano', 3900], ['Grande', 4500]], SYRUP),
  caliente('chocolate-blanco', 'Chocolate caliente blanco 37%', 3900, [['Mediano', 3900], ['Grande', 4500]], SYRUP),
  caliente('espresso', 'Espresso', 2000, [['Chico', 2000]], ESP),
  caliente('doble', 'Doble espresso', 2500, [['Chico', 2500]], ESP),
  caliente('americano', 'Americano', 3000, [['Mediano', 3000], ['Grande', 3500]], SYRUP),
  caliente('capuchino', 'Capuchino', 3500, [['Mediano', 3500]], SYRUP),
  caliente('mocaccino', 'Mocaccino', 3700, [['Mediano', 3700], ['Grande', 4300]], SYRUP),
  caliente('latte', 'Latte', 3700, [['Grande', 3900]], SYRUP),
  caliente('chai', 'Chai latte', 3700, [['Grande', 3900]], SYRUP),
  caliente('gold', 'Gold latte', 3700, [['Grande', 3900]], SYRUP),
  caliente('matcha', 'Matcha latte', 3700, [['Grande', 3900]], SYRUP),

  // ——— Calientes · Café de grano (Marley) ———
  caliente('chocolate-marley', 'Chocolate caliente Marley', 3500, [['Mediano', 3000], ['Grande', 3500]], MAR_ADD),
  caliente('espresso-marley', 'Espresso Marley', 2000, [['Chico', 2000]], MAR),
  caliente('doble-marley', 'Doble espresso Marley', 2500, [['Chico', 2500]], MAR),
  caliente('americano-marley', 'Americano Marley', 3000, [['Mediano', 2700], ['Grande', 3000]], MAR_ADD),
  caliente('capuchino-marley', 'Capuchino Marley', 3500, [['Mediano', 3000], ['Grande', 3500]], MAR_ADD),
  caliente('mocaccino-marley', 'Mocaccino Marley', 3700, [['Mediano', 3000], ['Grande', 3500]], MAR_ADD),
  caliente('latte-marley', 'Latte Marley', 3700, [['Mediano', 3000], ['Grande', 3500]], MAR_ADD),

  // ——— Té e infusiones ———
  product('infusion', 'Infusión', 'te', [taza(2900, '250 cc'), taza(5000, 'Tetera 500 cc'), vaso('Mediano', 2900), vaso('Grande', 2900)]),
  product('infusion-cacao', 'Infusión cáscaras de cacao', 'te', [taza(2900, '250 cc'), vaso('Mediano', 2900), vaso('Grande', 2900)]),
  product('infusion-cafe', 'Infusión cáscaras de café', 'te', [taza(2900, '250 cc'), vaso('Mediano', 2900), vaso('Grande', 2900)]),

  // ——— Frías ———
  product('jugo-natural', 'Jugo natural', 'frias', [unidad(3500)]),
  product('cafe-helado', 'Café helado (con helado)', 'frias', [unidad(4300)]),
  product('batido', 'Batido (leche + fruta)', 'frias', [unidad(4000)]),
  product('frappuccino', 'Frappuccino', 'frias', [unidad(4000)]),
  product('te-hielo', 'Té e infusión (con hielo)', 'frias', [unidad(3500)]),
  product('matcha-hielo', 'Matcha latte (con hielo)', 'frias', [unidad(4000)]),
  product('bebida', 'Bebida', 'frias', [unidad(2000)]),
  product('agua', 'Agua', 'frias', [unidad(1500)]),
  product('jugo-lata', 'Jugo en lata', 'frias', [unidad(2000)]),
  product('kombucha', 'Kombucha', 'frias', [unidad(3500)]),

  // ——— Helados ———
  product('helado-artesanal', 'Helado artesanal', 'helados', [unidad(2000, 'Simple'), unidad(2800, 'Doble')], { optionGroupIds: ['bano'] }),
  product('copa-helado', 'Copa de helado + salsa', 'helados', [unidad(4000)]),
  product('barquillo-soft', 'Barquillo soft', 'helados', [unidad(1500)], { seasonal: true, optionGroupIds: ['bano'] }),

  // ——— Pastelería (la vitrina cambia: el dueño agrega lo que tenga) ———
  product('pizza', 'Pizza', 'pasteleria', [unidad(6000)]),
  product('pan-ciabatta', 'Pan ciabatta', 'pasteleria', [unidad(4000)]),
];
