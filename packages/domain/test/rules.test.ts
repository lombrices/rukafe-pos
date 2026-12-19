import { describe, expect, it } from 'vitest';
import { createInitialState } from '../fixtures/seed';
import { consume, purchase, requirementsFor, shortageText, stockShortages } from '../src/rules/inventory';
import { calcTip } from '../src/rules/tips';
import { generateIdeas, pickPhoto, planWeek } from '../src/rules/suggestions';
import { summarize, salesOn } from '../src/rules/metrics';
import { ymd } from '../src/rules/dates';

const now = new Date(2026, 11, 18, 15, 30);
const today = ymd(now);

describe('propinas', () => {
  it('calcula porcentaje redondeado a la centena', () => {
    expect(calcTip(9800, { kind: 'pct', pct: 10 })).toBe(1000);
    expect(calcTip(9800, { kind: 'none' })).toBe(0);
    expect(calcTip(5000, { kind: 'amount', amount: 700 })).toBe(700);
    expect(calcTip(0, { kind: 'pct', pct: 10 })).toBe(0);
  });
});

describe('recetas e inventario', () => {
  const s = createInitialState(now);
  it('para llevar usa más leche y un vaso', () => {
    const servir = requirementsFor([{ key: 'a', productId: 'capuchino', presentationId: 'capuchino-taza', qty: 2 }], s, 'servir');
    const llevar = requirementsFor([{ key: 'a', productId: 'capuchino', presentationId: 'capuchino-mediano', qty: 2 }], s, 'llevar');
    expect(servir.get('leche')).toBe(300);
    expect(llevar.get('leche')).toBe(440);
    expect(llevar.get('vaso-mediano')).toBe(2);
    expect(servir.get('vaso-mediano')).toBeUndefined();
  });
  it('consume primero el lote que vence antes', () => {
    const leche = s.ingredients.find((i) => i.id === 'leche')!;
    const after = consume(s.ingredients, new Map([['leche', 3500]])).find((i) => i.id === 'leche')!;
    expect(after.stock).toBe(leche.stock - 3500);
    expect(after.lots).toHaveLength(1); // el lote de 3000 que vencía mañana se agotó
  });
  it('registrar compra suma stock y guarda el lote', () => {
    const after = purchase(s.ingredients, { ingredientId: 'crema', qty: 1000, unitCost: 5, expires: '2026-12-30' }).find((i) => i.id === 'crema')!;
    expect(after.stock).toBe(2100);
    expect(after.lastPurchase.qty).toBe(1000);
  });
});

describe('reglas de Instagram', () => {
  const s = createInitialState(now);
  it('sugiere promo por insumo que vence con sobrante', () => {
    const ideas = generateIdeas(s, today);
    const venc = ideas.find((i) => i.kind === 'vencimiento');
    expect(venc?.promo?.productIds.length).toBeGreaterThan(0);
    expect(ideas.some((i) => i.kind === 'clima')).toBe(true); // 8 °C
    expect(ideas.some((i) => i.kind === 'feriado')).toBe(true); // Navidad
  });
  it('rota fotos: la menos usada primero, sin repetir en la semana', () => {
    const p = pickPhoto(s.photos, 'producto', new Map());
    expect(p.id).toBe('ph-kuchen'); // nunca usada
    const week = planWeek(s.slots, s.photos, s.pause, '2026-12-21', now);
    expect(week[0]).toHaveLength(0); // lunes cerrado: no se publica
    const apertura = week.slice(1, 4).map((d) => d[0].photo!.id);
    expect(new Set(apertura).size).toBe(3);
  });
  it('saltar hoy y pausar todo cambian el estado del calendario', () => {
    const slots = s.slots.map((x) => (x.id === 'sl-tarde' ? { ...x, skipDates: ['2026-12-25'] } : x));
    const week = planWeek(slots, s.photos, { active: true, until: '2026-12-24' }, '2026-12-21', now);
    expect(week[1][0].status).toBe('pausada');
    expect(week[4].find((e) => e.slot.id === 'sl-tarde')!.status).toBe('saltada');
    expect(week[4][0].status).toBe('programada');
  });
});

describe('comandas abiertas', () => {
  it('el stock libre descuenta lo comprometido en todas las comandas abiertas', async () => {
    const { requirementsForOrders, freeStock } = await import('../src/rules/inventory');
    const s = createInitialState(now);
    const free = freeStock(s.ingredients, requirementsForOrders(s.orders, s));
    const leche = (x: typeof s.ingredients) => x.find((i) => i.id === 'leche')!.stock;
    expect(leche(s.ingredients) - leche(free)).toBe(2 * 150 + 3 * 200);
  });
});

describe('carta: presentaciones y adicionales', () => {
  it('una presentación solo para llevar no se ofrece al servir', async () => {
    const { maxUnits } = await import('../src/rules/inventory');
    const { presentationsFor } = await import('../src/rules/pricing');
    const s = createInitialState(now);
    const latte = s.products.find((p) => p.id === 'latte')!;
    expect(presentationsFor(latte, 'servir').map((p) => p.name)).toEqual(['Taza']);
    expect(presentationsFor(latte, 'llevar').map((p) => p.name)).toEqual(['Grande']);
    expect(maxUnits(s, { productId: 'latte', presentationId: 'latte-grande' }, 'servir', s.ingredients)).toBe(0);
  });
});

describe('carta: recetas', () => {
  it('reconoce y arma la receta con vaso para llevar', async () => {
    const { cupOf, buildRecipe, productProblems } = await import('../src/rules/catalog');
    const s = createInitialState(now);
    const capu = s.products.find((p) => p.id === 'capuchino')!;
    expect(cupOf(capu.presentations.find((p) => p.name === 'Mediano')!.recipe)).toBe('vaso-mediano');
    expect(cupOf(capu.presentations.find((p) => p.name === 'Taza')!.recipe)).toBeUndefined();
    const r = buildRecipe([{ ingredientId: 'leche', qty: 200 }], 'vaso-grande');
    expect(r.llevar).toEqual([{ ingredientId: 'leche', qty: 200 }, { ingredientId: 'vaso-grande', qty: 1 }]);
    expect(buildRecipe(r.servir).llevar).toBeUndefined();
    const bad = { name: 'X', presentations: [{ id: '', name: 'Unidad', prices: { servir: 1000 }, recipe: { servir: [{ ingredientId: 'leche', qty: 0 }] } }] };
    expect(productProblems(bad).length).toBe(1);
  });
});

describe('carta: promociones', () => {
  it('descuenta los insumos de lo que incluye y solo se vende en sus días', async () => {
    const { availableToday, weekdaysLabel } = await import('../src/rules/catalog');
    const { itemRecipe } = await import('../src/rules/pricing');
    const s = createInitialState(new Date(2026, 11, 18)); // viernes
    const promo = s.products.find((p) => p.id === 'promo-once')!;
    const recipe = itemRecipe(s, { productId: 'promo-once', presentationId: 'promo' }, 'servir');
    expect(recipe.find((l) => l.ingredientId === 'cafe')?.qty).toBe(18);
    expect(availableToday(promo, '2026-12-18')).toBe(true); // viernes
    expect(availableToday(promo, '2026-12-20')).toBe(false); // domingo
    expect(weekdaysLabel([1, 2, 3, 4])).toBe('Mar a Vie');
    expect(weekdaysLabel([0, 2])).toBe('Lun, Mié');
  });

});

describe('precios de comanda', () => {
  it('el adicional suma precio, receta y nombre a la línea', async () => {
    const { cartSubtotal, findOptions, itemName, itemRecipe, itemUnitPrice } = await import('../src/rules/pricing');
    const s = createInitialState(now);
    const latte = { productId: 'latte', presentationId: 'latte-grande', optionIds: ['syrup-vainilla'] };
    const product = s.products.find((p) => p.id === 'latte')!;
    expect(itemUnitPrice(s, latte, 'llevar')).toBe(4400);
    expect(itemName(product, product.presentations.find((p) => p.id === 'latte-grande')!, findOptions(s, latte.optionIds))).toBe('Latte · Grande + Vainilla');
    expect(itemRecipe(s, latte, 'llevar').some((line) => line.ingredientId === 'vaso-grande')).toBe(true);
    const cart = [{ key: 'a', ...latte, qty: 2 }, { key: 'b', productId: 'helado', presentationId: 'helado-simple', optionIds: ['bano-chocolate'], qty: 1 }];
    expect(cartSubtotal(cart, s, 'llevar', [], today)).toBe(4400 * 2 + 2500);
  });
});

describe('minutesOpen', () => {
  it('acepta fechas UTC de la API y fechas locales', async () => {
    const { minutesOpen } = await import('../src/rules/orders');
    const now = new Date('2026-12-18T15:30:00Z');
    expect(minutesOpen({ openedAt: '2026-12-18T14:59:59.877Z' }, now)).toBe(30);
    const local = new Date(now.getTime() - 45 * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const iso = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}T${pad(local.getHours())}:${pad(local.getMinutes())}:00`;
    expect(minutesOpen({ openedAt: iso }, now)).toBe(45);
  });
});

describe('ingredientUsage', () => {
  it('lista productos y adicionales que usan el insumo, sin repetir ni contar promociones', async () => {
    const { ingredientUsage, PROMO_CATEGORY_ID } = await import('../src/rules/catalog');
    const s = createInitialState();
    const promo = { ...s.products[0], id: 'promo-x', name: 'Promo X', categoryId: PROMO_CATEGORY_ID };
    const optionGroups = [{ id: 'g', name: 'Extras', min: 0, max: 1,
      options: [{ id: 'o', name: 'Extra choco', price: 500, recipe: [{ ingredientId: 'choco-dark', qty: 10 }] }] }];
    const usage = ingredientUsage({ products: [...s.products, promo], optionGroups }, 'choco-dark');
    expect(usage.products.length).toBeGreaterThan(0);
    expect(new Set(usage.products).size).toBe(usage.products.length);
    expect(usage.products).not.toContain('Promo X');
    expect(usage.options).toEqual(['Extra choco']);
    expect(ingredientUsage({ products: s.products, optionGroups: [] }, 'no-existe')).toEqual({ products: [], options: [] });
  });
});

describe('stock al agregar a la comanda', () => {
  const free = new Map([['leche', 300], ['cafe', 50]]);
  const freeOf = (id: string) => free.get(id) ?? 0;
  it('marca los insumos que no alcanzan y no los que sí', () => {
    const found = stockShortages(new Map([['leche', 450], ['cafe', 20]]), freeOf);
    expect(found).toEqual([{ ingredientId: 'leche', needed: 450, free: 300 }]);
  });
  it('una línea sin receta nunca falta', () => expect(stockShortages(new Map(), freeOf)).toEqual([]));
  it('lo justo alcanza', () => expect(stockShortages(new Map([['leche', 300]]), freeOf)).toEqual([]));
  it('el texto dice cuánto queda y cuánto se necesita', () => {
    expect(shortageText([{ name: 'Leche', unit: 'ml', needed: 450, free: 300 }])).toBe('No alcanza Leche (quedan 300 ml, se necesitan 450 ml)');
    expect(shortageText([])).toBe('');
  });
});
