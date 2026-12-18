// Datos iniciales del prototipo: la carta real de Rukafe (data/catalog.ts), los insumos
// esenciales y 4 semanas de ventas simuladas para que el Dashboard tenga historial.

import type { AppState, Ingredient, Mode, Product, Sale, ScheduledSlot } from '@rukafe/domain/types';
import { addDays, localIso, parseYmd, weekdayMon0, ymd } from '@rukafe/domain/rules/dates';
import { findPresentation, itemKey, itemName, recipeCost, recipeFor, unitPrice } from '@rukafe/domain/rules/pricing';
import { seedCategories, seedLines, seedOptionGroups, seedProducts } from './catalog';
import { seedPhotos } from './photos';

export const STATE_VERSION = 9;

/** Días cerrados (0 = lunes). Su Instagram avisa "Lunes cerrado". */
export const CLOSED_WEEKDAYS = [0];

/** Mesas del local (por confirmar con el cliente). */
export const TABLES = 8;

export const seedIngredients = (day: (o: number) => string): Ingredient[] => {
  /** lots = [cantidad, vence en N días]: solo los perecibles tienen lotes y fecha de vencimiento. */
  const ing = (
    id: string, name: string, group: string, unit: Ingredient['unit'], stock: number, minStock: number,
    unitCost: number, buy: number, lots?: [number, number][],
  ): Ingredient => {
    const l = (lots ?? []).map(([qty, o]) => ({ qty, expires: day(o) }));
    return {
      id, name, group, unit, minStock, unitCost,
      perishable: !!lots,
      lots: l,
      stock: lots ? l.reduce((s, x) => s + x.qty, 0) : stock,
      lastPurchase: { qty: buy, unitCost },
    };
  };
  // Solo los insumos esenciales (decisión de Claudia, regla 80/20).
  const CAFE = 'Café y chocolatería', LACTEOS = 'Lácteos', HELADOS = 'Helados', PASTELERIA = 'Pastelería', SALADO = 'Salado', DESECHABLES = 'Desechables';
  return [
    ing('cafe', 'Café de especialidad en grano', CAFE, 'g', 3200, 1000, 28, 2000),
    ing('cafe-marley', 'Café Marley en grano', CAFE, 'g', 1400, 500, 18, 1000),
    ing('choco-dark', 'Chocolate dark 60–62%', CAFE, 'g', 1800, 600, 24, 2000),
    ing('choco-blanco', 'Chocolate blanco 37%', CAFE, 'g', 1200, 400, 26, 1000),
    ing('leche', 'Leche entera', LACTEOS, 'ml', 0, 4000, 1.2, 12000, [[3000, 1], [12000, 6]]),
    ing('crema', 'Crema para batir', LACTEOS, 'ml', 0, 500, 4.5, 1000, [[1100, 3]]),
    ing('helado', 'Helado artesanal', HELADOS, 'ml', 0, 2000, 6, 5000, [[6000, 20]]),
    // Pastelería: porciones listas en vitrina.
    ing('porc-pie', 'Porciones de pie de limón', PASTELERIA, 'u', 0, 6, 1200, 12, [[9, 4]]),
    // Pizzas de reventa (1 por venta) y pan para sándwiches.
    ing('pizza-napolitana', 'Pizza napolitana', SALADO, 'u', 0, 2, 3200, 6, [[5, 1], [4, 9]]),
    ing('pizza-queso', 'Pizza de queso', SALADO, 'u', 0, 2, 3000, 6, [[6, 8]]),
    ing('pizza-pepperoni', 'Pizza pepperoni', SALADO, 'u', 0, 2, 3400, 6, [[5, 8]]),
    ing('pizza-vegetariana', 'Pizza vegetariana', SALADO, 'u', 0, 2, 3300, 6, [[4, 8]]),
    ing('ciabatta', 'Pan ciabatta', SALADO, 'u', 0, 4, 900, 12, [[10, 3]]),
    ing('vaso-chico', 'Vasos chicos con tapa', DESECHABLES, 'u', 60, 30, 110, 100),
    ing('vaso-mediano', 'Vasos medianos con tapa', DESECHABLES, 'u', 45, 50, 130, 100),
    ing('vaso-grande', 'Vasos grandes con tapa', DESECHABLES, 'u', 70, 50, 150, 100),
  ];
};

const seedSlots = (): ScheduledSlot[] => [
  { id: 'sl-abrimos', kind: 'historia', weekdays: [1, 2, 3, 4, 5, 6], time: '09:45', tag: 'apertura',
    text: 'Abrimos a las 10:00 ☕ Te esperamos en Ruka.fe, Neltume.', skipDates: [] },
  { id: 'sl-vitrina', kind: 'historia', weekdays: [1, 2, 3, 4, 5, 6], time: '12:30', tag: 'producto',
    text: 'Hoy en la vitrina: cheesecake de maracuyá, kuchen sureño, muffins y donas.', skipDates: [] },
  { id: 'sl-cerrado', kind: 'historia', weekdays: [6], time: '19:30', tag: 'apertura',
    text: 'Recuerde: mañana lunes cerrado. ¡Los esperamos el martes!', skipDates: [] },
  { id: 'sl-tarde', kind: 'historia', weekdays: [4, 5, 6], time: '16:30', tag: 'ambiente',
    text: 'Tarde de chocolate caliente y conversación junto a la estufa.', skipDates: [] },
  { id: 'sl-post', kind: 'post', weekdays: [1, 4], time: '19:00', tag: 'producto',
    text: 'El favorito de la semana. ¿Ya lo probaste?', skipDates: [] },
];

// ——— Ventas históricas simuladas (deterministas) ———

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

/** Peso relativo de cada producto en la venta: [producto, presentación para servir, para llevar, peso]. */
const MIX: [string, string, string, number][] = [
  ['chocolate-60', 'chocolate-60-taza', 'chocolate-60-mediano', 10], ['chocolate-blanco', 'chocolate-blanco-taza', 'chocolate-blanco-grande', 4],
  ['chocolate-marley', 'chocolate-marley-taza', 'chocolate-marley-mediano', 5], ['capuchino', 'capuchino-taza', 'capuchino-mediano', 12],
  ['capuchino-marley', 'capuchino-marley-taza', 'capuchino-marley-grande', 4], ['americano', 'americano-taza', 'americano-grande', 9],
  ['americano-marley', 'americano-marley-taza', 'americano-marley-mediano', 4], ['latte', 'latte-taza', 'latte-grande', 7],
  ['espresso', 'espresso-taza', 'espresso-chico', 4], ['matcha', 'matcha-taza', 'matcha-grande', 3],
  ['infusion', 'infusion-taza', 'infusion-mediano', 3], ['kuchen', 'kuchen-porcion', 'kuchen-porcion', 7],
  ['cheesecake-maracuya', 'cheesecake-maracuya-porcion', 'cheesecake-maracuya-porcion', 4],
  ['cheesecake-frambuesa', 'cheesecake-frambuesa-porcion', 'cheesecake-frambuesa-porcion', 3],
  ['muffin', 'muffin-unidad', 'muffin-unidad', 4], ['dona', 'dona-unidad', 'dona-unidad', 3],
  ['pielimon', 'pielimon-porcion', 'pielimon-porcion', 4], ['celestial', 'celestial-porcion', 'celestial-porcion', 3],
  ['helado', 'helado-simple', 'helado-doble', 3], ['soft', 'soft-unidad', 'soft-unidad', 3],
  ['batido', 'batido-unidad', 'batido-unidad', 2], ['jugo', 'jugo-unidad', 'jugo-unidad', 2],
  ['pizza', 'pizza-napolitana', 'pizza-pepperoni', 3], ['pizza', 'pizza-queso', 'pizza-vegetariana', 3], ['ciabatta', 'ciabatta-unidad', 'ciabatta-unidad', 3],
  ['kombucha', 'kombucha-unidad', 'kombucha-unidad', 2], ['bebida', 'bebida-unidad', 'bebida-unidad', 3],
];
const MIX_TOTAL = MIX.reduce((s, m) => s + m[3], 0);

/** Tickets promedio por día de la semana (temporada baja: lunes y martes flojos). */
const DAY_TICKETS = [0, 5, 8, 9, 13, 22, 18]; // lunes cerrado
/** Peso por hora, de 10 a 20 h. */
const HOUR_W = [3, 5, 6, 8, 6, 5, 7, 9, 7, 4, 2];

const pick = <T,>(items: T[], weights: number[], x: number) => {
  let acc = 0;
  const total = weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((acc += weights[i] / total) >= x) return items[i];
  return items[items.length - 1];
};

export const PAST_PROMO_ID = 'promo-pizza';
const PAST_PROMO_PRODUCT = 'pizza';

const buildSale = (
  products: Product[], ingredients: Ingredient[], at: Date, rand: () => number, id: string, boost?: string[],
): Sale => {
  const mode: Mode = rand() < 0.35 ? 'llevar' : 'servir';
  const nItems = 1 + Math.floor(rand() * 3);
  const lines: Sale['lines'] = [];
  for (let i = 0; i < nItems; i++) {
    let x = rand() * MIX_TOTAL;
    let choice = MIX[0];
    for (const m of MIX) if ((x -= m[3] * (boost?.includes(m[0]) ? 4 : 1)) <= 0) { choice = m; break; }
    const { product, presentation } = findPresentation(products, choice[0], mode === 'servir' ? choice[1] : choice[2]);
    if (!product || !presentation) continue;
    const discount = boost?.includes(product.id) ? 30 : 0;
    const existing = lines.find((l) => l.presentationId === presentation.id);
    if (existing) existing.qty++;
    else
      lines.push({
        productId: product.id, presentationId: presentation.id, name: itemName(product, presentation),
        qty: 1, unitPrice: unitPrice(presentation, mode, discount),
        unitCost: Math.round(recipeCost(recipeFor(presentation, mode), ingredients)),
      });
  }
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const tip = rand() < 0.55 ? Math.round((subtotal * 0.1) / 100) * 100 : 0;
  return {
    id, at: localIso(at), mode, lines, subtotal, tip, total: subtotal + tip,
    payment: pick(['tarjeta', 'efectivo', 'transferencia'] as const, [6, 2, 2], rand()),
    promoId: boost ? PAST_PROMO_ID : undefined,
  };
};

const seedSales = (products: Product[], ingredients: Ingredient[], now: Date, promoDay: string): Sale[] => {
  const rand = rng(20261218);
  const sales: Sale[] = [];
  const today = ymd(now);
  for (let back = 28; back >= 0; back--) {
    const d = addDays(parseYmd(today), -back);
    const day = ymd(d);
    const base = DAY_TICKETS[weekdayMon0(d)];
    // En temporada baja la demanda es impredecible: algunos días casi nadie, otros llegan familias.
    const swing = rand() < 0.15 ? 0.3 : rand() < 0.15 ? 1.8 : 0.8 + rand() * 0.4;
    const tickets = Math.round(base * swing);
    for (let t = 0; t < tickets; t++) {
      const hour = pick(HOUR_W.map((_, i) => 10 + i), HOUR_W, rand());
      const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, Math.floor(rand() * 60), Math.floor(rand() * 60));
      if (at > now) continue; // hoy solo hasta la hora actual
      sales.push(buildSale(products, ingredients, at, rand, `h-${day}-${t}`, day === promoDay ? [PAST_PROMO_PRODUCT] : undefined));
    }
  }
  return sales.sort((a, b) => a.at.localeCompare(b.at));
};

export const createInitialState = (now = new Date()): AppState => {
  const today = ymd(now);
  const day = (o: number) => ymd(addDays(parseYmd(today), o));
  const products = seedProducts();
  const ingredients = seedIngredients(day);
  const promoDay = day(-6);
  const item = (productId: string, presentationId: string, qty: number) => ({ key: itemKey(productId, presentationId), productId, presentationId, qty });
  return {
    version: STATE_VERSION,
    categories: seedCategories(),
    lines: seedLines(),
    optionGroups: seedOptionGroups(),
    products,
    ingredients,
    sales: seedSales(products, ingredients, now, promoDay),
    // Dos mesas ya atendidas para que la demo abra en uso.
    orders: [
      { id: 'o-mesa-2', table: 2, mode: 'servir', openedAt: localIso(new Date(now.getTime() - 25 * 60_000)),
        items: [item('capuchino', 'capuchino-taza', 2), item('kuchen', 'kuchen-porcion', 1)] },
      { id: 'o-mesa-5', table: 5, mode: 'servir', openedAt: localIso(new Date(now.getTime() - 8 * 60_000)),
        items: [item('chocolate-60', 'chocolate-60-taza', 3)] },
    ],
    photos: seedPhotos(day),
    slots: seedSlots(),
    pause: { active: false },
    promos: [{ id: PAST_PROMO_ID, title: 'Pizza -30%', date: promoDay, productIds: [PAST_PROMO_PRODUCT], discountPct: 30 }],
    weatherC: 8,
  };
};
