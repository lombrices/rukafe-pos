import { createInitialState } from '../data/seed';
import { checkout } from '../application/usecases';
import { consume, purchase, requirementsFor } from '@rukafe/domain/rules/inventory';
import { calcTip } from '@rukafe/domain/rules/tips';
import { generateIdeas, pickPhoto, planWeek } from '@rukafe/domain/rules/suggestions';
import { summarize, salesOn } from '@rukafe/domain/rules/metrics';
import { ymd } from '@rukafe/domain/rules/dates';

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

describe('flujo de venta', () => {
  it('descuenta insumos, guarda la venta y actualiza las métricas', () => {
    const s = createInitialState(now);
    const before = summarize(salesOn(s.sales, today));
    const r = checkout(s, {
      cart: [
        { key: 'a', productId: 'chocolate-60', presentationId: 'chocolate-60-mediano', qty: 2 },
        { key: 'b', productId: 'pizza', presentationId: 'pizza-napolitana', qty: 1 },
      ],
      mode: 'llevar', tip: 1100, payment: 'tarjeta',
    }, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const get = (st: typeof s, id: string) => st.ingredients.find((i) => i.id === id)!.stock;
    expect(get(s, 'leche') - get(r.state, 'leche')).toBe(500);
    expect(get(s, 'choco-dark') - get(r.state, 'choco-dark')).toBe(60);
    expect(get(s, 'vaso-mediano') - get(r.state, 'vaso-mediano')).toBe(2);
    expect(get(s, 'pizza-napolitana') - get(r.state, 'pizza-napolitana')).toBe(1);
    expect(r.sale.subtotal).toBe(3900 * 2 + 6000);
    expect(r.sale.lines.map((l) => l.name)).toEqual(['Chocolate caliente 60% · Mediano', 'Pizza · Napolitana']);
    const after = summarize(salesOn(r.state.sales, today));
    expect(after.revenue - before.revenue).toBe(13800);
    expect(after.tips - before.tips).toBe(1100);
    expect(after.tickets).toBe(before.tickets + 1);
  });
  it('rechaza la venta si no alcanza el stock', () => {
    const s = createInitialState(now);
    const r = checkout(s, { cart: [{ key: 'a', productId: 'chocolate-60', presentationId: 'chocolate-60-mediano', qty: 50 }], mode: 'llevar', tip: 0, payment: 'efectivo' }, now);
    expect(r.ok).toBe(false);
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

describe('idea agendada → promo en el POS', () => {
  it('agendar una idea de promo aplica el descuento en la venta de ese día', async () => {
    const { scheduleIdea } = await import('../application/usecases');
    const s = createInitialState(now);
    const idea = generateIdeas(s, today).find((i) => i.kind === 'vencimiento' && i.promo?.productIds.includes('pizza'))!;
    const s2 = scheduleIdea(s, idea, idea.text, today, '11:00', 'historia');
    const r = checkout(s2, { cart: [{ key: 'a', productId: 'pizza', presentationId: 'pizza-napolitana', qty: 1 }], mode: 'servir', tip: 0, payment: 'efectivo' }, now);
    expect(r.ok && r.sale.subtotal).toBe(Math.round((6000 * (1 - idea.promo!.discountPct / 100)) / 10) * 10);
    expect(r.ok && r.sale.promoId).toBeTruthy();
  });
});

describe('comandas abiertas', () => {
  it('una mesa queda abierta, acepta más pedidos y descuenta insumos solo al cobrar', async () => {
    const uc = await import('../application/usecases');
    let s = createInitialState(now);
    s = uc.openOrder(s, { id: 'm1', table: 1, mode: 'servir' }, now);
    s = uc.changeOrderItem(s, 'm1', 'capuchino', 'capuchino-taza', 1);
    const lecheAntes = s.ingredients.find((i) => i.id === 'leche')!.stock;
    // El cliente pide más al rato.
    s = uc.changeOrderItem(s, 'm1', 'capuchino', 'capuchino-taza', 1);
    s = uc.changeOrderItem(s, 'm1', 'kuchen', 'kuchen-porcion', 1);
    s = uc.changeOrderItem(s, 'm1', 'kuchen', 'kuchen-porcion', -1);
    expect(s.orders.find((o) => o.id === 'm1')!.items).toEqual([{ key: 'capuchino:capuchino-taza', productId: 'capuchino', presentationId: 'capuchino-taza', qty: 2 }]);
    expect(s.ingredients.find((i) => i.id === 'leche')!.stock).toBe(lecheAntes); // aún no se cobra
    // No se puede abrir dos comandas en la misma mesa.
    expect(uc.openOrder(s, { id: 'm1b', table: 1, mode: 'servir' }, now).orders.length).toBe(s.orders.length);
    const r = uc.payOrder(s, 'm1', 600, 'efectivo', now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.orders.some((o) => o.id === 'm1')).toBe(false);
    expect(r.sale.label).toBe('Mesa 1');
    expect(lecheAntes - r.state.ingredients.find((i) => i.id === 'leche')!.stock).toBe(300);
    expect(r.state.orders.length).toBe(2); // las mesas 2 y 5 de la demo siguen abiertas
  });
  it('el stock libre descuenta lo comprometido en todas las comandas abiertas', async () => {
    const { requirementsForOrders, freeStock } = await import('@rukafe/domain/rules/inventory');
    const s = createInitialState(now);
    const free = freeStock(s.ingredients, requirementsForOrders(s.orders, s));
    const leche = (x: typeof s.ingredients) => x.find((i) => i.id === 'leche')!.stock;
    expect(leche(s.ingredients) - leche(free)).toBe(2 * 150 + 3 * 200);
  });
});

describe('carta: presentaciones y adicionales', () => {
  it('una presentación solo para llevar no se ofrece al servir', async () => {
    const { maxUnits } = await import('@rukafe/domain/rules/inventory');
    const { presentationsFor } = await import('@rukafe/domain/rules/pricing');
    const s = createInitialState(now);
    const latte = s.products.find((p) => p.id === 'latte')!;
    expect(presentationsFor(latte, 'servir').map((p) => p.name)).toEqual(['Taza']);
    expect(presentationsFor(latte, 'llevar').map((p) => p.name)).toEqual(['Grande']);
    expect(maxUnits(s, { productId: 'latte', presentationId: 'latte-grande' }, 'servir', s.ingredients)).toBe(0);
  });
  it('el adicional suma precio, receta y queda como línea aparte', async () => {
    const uc = await import('../application/usecases');
    let s = createInitialState(now);
    s = uc.openOrder(s, { id: 'll', table: null, mode: 'llevar' }, now);
    s = uc.changeOrderItem(s, 'll', 'latte', 'latte-grande', 1, ['syrup-vainilla']);
    s = uc.changeOrderItem(s, 'll', 'latte', 'latte-grande', 1);
    s = uc.changeOrderItem(s, 'll', 'helado', 'helado-simple', 1, ['bano-chocolate']);
    expect(s.orders.find((o) => o.id === 'll')!.items).toHaveLength(3);
    const stock = (st: typeof s, id: string) => st.ingredients.find((i) => i.id === id)!.stock;
    const r = uc.payOrder(s, 'll', 0, 'efectivo', now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sale.lines.map((l) => [l.name, l.unitPrice])).toEqual([
      ['Latte · Grande + Vainilla', 4400],
      ['Latte · Grande', 3900],
      ['Helado artesanal · Simple + Baño de chocolate', 2500],
    ]);
    expect(stock(s, 'vaso-grande') - stock(r.state, 'vaso-grande')).toBe(2);
  });
});

describe('carta: edición', () => {
  it('crea categorías con id único y solo borra las vacías', async () => {
    const uc = await import('../application/usecases');
    let s = createInitialState(now);
    s = uc.addCategory(s, 'Tortas');
    expect(s.categories[s.categories.length - 1]).toEqual({ id: 'tortas-2', name: 'Tortas' });
    expect(uc.removeCategory(s, 'tortas').categories).toHaveLength(s.categories.length); // tiene productos
    expect(uc.removeCategory(s, 'tortas-2').categories).toHaveLength(s.categories.length - 1);
  });
  it('guarda un producto nuevo con sus tamaños y rechaza uno sin precio', async () => {
    const uc = await import('../application/usecases');
    const s = createInitialState(now);
    const draft = {
      name: 'Torta de frambuesa', categoryId: 'tortas', seasonal: true, active: true, optionGroupIds: [],
      presentations: [
        { id: '', name: 'Porción', prices: { servir: 4200, llevar: 4200 }, recipe: { servir: [] } },
        { id: '', name: 'Entera', prices: { llevar: 30000 }, recipe: { servir: [] } },
      ],
    };
    const s2 = uc.saveProduct(s, draft);
    const p = s2.products[s2.products.length - 1];
    expect(p.id).toBe('torta-de-frambuesa');
    expect(p.presentations.map((x) => x.id)).toEqual(['torta-de-frambuesa-porcion', 'torta-de-frambuesa-entera']);
    const bad = { ...draft, presentations: [{ id: '', name: 'Porción', prices: {}, recipe: { servir: [] } }] };
    expect(uc.saveProduct(s, bad)).toBe(s);
  });
  it('editar el precio no cambia el historial de ventas', async () => {
    const uc = await import('../application/usecases');
    const s = createInitialState(now);
    const pizza = s.products.find((p) => p.id === 'pizza')!;
    const s2 = uc.saveProduct(s, { ...pizza, presentations: pizza.presentations.map((x) => ({ ...x, prices: { servir: 6500, llevar: 6500 } })) });
    expect(s2.products.find((p) => p.id === 'pizza')!.presentations[0].prices.servir).toBe(6500);
    expect(summarize(s2.sales)).toEqual(summarize(s.sales));
  });
});

describe('carta: recetas', () => {
  it('reconoce y arma la receta con vaso para llevar', async () => {
    const { cupOf, buildRecipe, productProblems } = await import('@rukafe/domain/rules/catalog');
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
  it('un producto nuevo con receta descuenta sus insumos al cobrar', async () => {
    const uc = await import('../application/usecases');
    const { buildRecipe } = await import('@rukafe/domain/rules/catalog');
    let s = createInitialState(now);
    s = uc.saveProduct(s, {
      name: 'Torta de frambuesa', categoryId: 'tortas', seasonal: false, active: true, optionGroupIds: [],
      presentations: [{ id: '', name: 'Porción', prices: { servir: 4200, llevar: 4200 }, recipe: buildRecipe([{ ingredientId: 'crema', qty: 40 }], 'vaso-chico') }],
    });
    const crema = s.ingredients.find((i) => i.id === 'crema')!.stock;
    const r = checkout(s, { cart: [{ key: 'a', productId: 'torta-de-frambuesa', presentationId: 'torta-de-frambuesa-porcion', qty: 2 }], mode: 'llevar', tip: 0, payment: 'efectivo' }, now);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(crema - r.state.ingredients.find((i) => i.id === 'crema')!.stock).toBe(80);
    expect(r.consumed.find((c) => c.ingredient.id === 'vaso-chico')?.qty).toBe(2);
  });
});

describe('carta: grupos de adicionales', () => {
  it('crea un grupo nuevo con ids y al borrarlo sale de productos y comandas', async () => {
    const uc = await import('../application/usecases');
    let s = createInitialState(now);
    s = uc.saveOptionGroup(s, { id: '', name: 'Toppings', min: 0, max: 5, options: [
      { id: '', name: 'Crema', price: 600, recipe: [] }, { id: '', name: 'Crema', price: 600, recipe: [] },
    ] });
    const g = s.optionGroups.find((x) => x.name === 'Toppings')!;
    expect(g.id).toBe('toppings');
    expect(g.options.map((o) => o.id)).toEqual(['toppings-crema', 'toppings-crema-2']);
    expect(g.max).toBe(2);
    s = uc.openOrder(s, { id: 'll', table: null, mode: 'llevar' }, now);
    s = uc.changeOrderItem(s, 'll', 'latte', 'latte-grande', 1, ['syrup-vainilla']);
    s = uc.removeOptionGroup(s, 'syrup');
    expect(s.optionGroups.some((x) => x.id === 'syrup')).toBe(false);
    expect(s.products.some((p) => p.optionGroupIds.includes('syrup'))).toBe(false);
    expect(s.orders.find((o) => o.id === 'll')!.items[0]).toMatchObject({ optionIds: [], key: 'latte:latte-grande' });
  });
});

describe('carta: promociones', () => {
  it('descuenta los insumos de lo que incluye y solo se vende en sus días', async () => {
    const { availableToday, weekdaysLabel } = await import('@rukafe/domain/rules/catalog');
    const { itemRecipe } = await import('@rukafe/domain/rules/pricing');
    const s = createInitialState(new Date(2026, 11, 18)); // viernes
    const promo = s.products.find((p) => p.id === 'promo-once')!;
    const recipe = itemRecipe(s, { productId: 'promo-once', presentationId: 'promo' }, 'servir');
    expect(recipe.find((l) => l.ingredientId === 'cafe')?.qty).toBe(18);
    expect(availableToday(promo, '2026-12-18')).toBe(true); // viernes
    expect(availableToday(promo, '2026-12-20')).toBe(false); // domingo
    expect(weekdaysLabel([1, 2, 3, 4])).toBe('Mar a Vie');
    expect(weekdaysLabel([0, 2])).toBe('Lun, Mié');
  });

  it('una promo pierde los productos que se borran de la carta y Promociones no se borra', async () => {
    const { removeProduct, removeCategory, updateCategory } = await import('../application/usecases');
    const s = createInitialState(new Date(2026, 11, 18));
    const r = removeProduct(s, 'kuchen');
    expect(r.products.find((p) => p.id === 'promo-once')!.promo!.items.map((i) => i.productId)).toEqual(['capuchino']);
    expect(removeCategory(s, 'promociones')).toBe(s);
    expect(updateCategory(s, 'promociones', { hidden: true })).toBe(s);
  });
});
