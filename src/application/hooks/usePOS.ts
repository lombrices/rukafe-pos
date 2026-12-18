import { useMemo, useState } from 'react';
import type { Mode, PaymentMethod, Product } from '../../domain/types';
import { TABLES } from '../../data/seed';
import { freeStock, maxUnits, requirementsForOrders } from '../../domain/rules/inventory';
import { cartSubtotal, findPresentation, itemUnitPrice, presentationsFor, priceFor, promoDiscount } from '../../domain/rules/pricing';
import { orderLabel } from '../../domain/rules/orders';
import { availableToday } from '../../domain/rules/catalog';
import { calcTip, type TipChoice } from '../../domain/rules/tips';
import * as uc from '../usecases';
import { useStore } from '../store';

/**
 * Estado y acciones de la pantalla Vender: mesas y pedidos para llevar abiertos,
 * la comanda activa y el cobro. La UI no conoce recetas ni reglas de precio.
 */
export function usePOS() {
  const { state, apply, today, markChanged, activeOrderId, setActiveOrderId } = useStore();
  const categories = state.categories.filter((c) => !c.hidden);
  /** Activo y, si es promoción, de un día en que corre. */
  const forSale = (p: Product) => p.active && availableToday(p, today);
  /** Primera categoría con algo a la venta hoy (Promociones puede estar vacía). */
  const first = (categories.find((c) => state.products.some((p) => p.categoryId === c.id && forSale(p))) ?? categories[0])?.id ?? '';
  const [categoryPick, setCategory] = useState<string>(first);
  /** Si la categoría elegida se ocultó o borró en Carta, se vuelve a la primera. */
  const category = categories.some((c) => c.id === categoryPick) ? categoryPick : first;
  const [tipChoice, setTipChoice] = useState<TipChoice>({ kind: 'pct', pct: 10 });
  const [payment, setPayment] = useState<PaymentMethod>('tarjeta');
  const [last, setLast] = useState<uc.CheckoutResult | null>(null);

  const orders = state.orders;
  const active = orders.find((o) => o.id === activeOrderId) ?? null;
  const mode: Mode = active?.mode ?? 'servir';

  const totalOf = (id: string) => {
    const o = orders.find((x) => x.id === id);
    return o ? cartSubtotal(o.items, state, o.mode, state.promos, today) : 0;
  };

  /** Stock libre después de lo comprometido por TODAS las comandas abiertas. */
  const free = useMemo(
    () => freeStock(state.ingredients, requirementsForOrders(orders, state)),
    [state, orders],
  );

  const tables = Array.from({ length: TABLES }, (_, i) => {
    const n = i + 1;
    return { n, order: orders.find((o) => o.table === n) ?? null };
  });
  const takeaway = orders.filter((o) => o.table == null);

  /** Productos activos de la categoría que se venden en la modalidad de la comanda. */
  const inCategory = useMemo(
    () => state.products.filter((p) => forSale(p) && p.categoryId === category && presentationsFor(p, mode).length > 0),
    [state.products, category, mode, today],
  );
  /** Líneas de café (Especialidad, Marley) presentes en la categoría elegida. */
  const lines = state.lines.filter((l) => inCategory.some((p) => p.lineId === l.id));
  const [linePick, setLine] = useState<string | null>(null);
  const line = lines.some((l) => l.id === linePick) ? linePick : null;
  const products = line ? inCategory.filter((p) => p.lineId === line) : inCategory;

  const qtyInOrder = (productId: string, presentationId?: string) =>
    active?.items.filter((i) => i.productId === productId && (!presentationId || i.presentationId === presentationId)).reduce((s, i) => s + i.qty, 0) ?? 0;

  const availability = (productId: string, presentationId: string, optionIds?: string[]) =>
    maxUnits(state, { productId, presentationId, optionIds }, mode, free);

  /** Precio de una línea en la modalidad de la comanda (con promo y adicionales). */
  const priceOf = (productId: string, presentationId: string, optionIds?: string[]) => {
    const { presentation } = findPresentation(state.products, productId, presentationId);
    const discount = promoDiscount(state.promos, productId, today);
    return presentation
      ? { price: itemUnitPrice(state, { productId, presentationId, optionIds }, mode, discount), base: priceFor(presentation, mode) ?? 0, discount }
      : undefined;
  };

  const change = (productId: string, presentationId: string, delta: number, optionIds?: string[]) => {
    if (!active) return;
    if (delta > 0 && availability(productId, presentationId, optionIds) < delta) return;
    apply((s) => uc.changeOrderItem(s, active.id, productId, presentationId, delta, optionIds));
  };

  const open = (table: number | null, name?: string) => {
    const existing = table != null ? orders.find((o) => o.table === table) : undefined;
    if (existing) return setActiveOrderId(existing.id);
    if (active && active.items.length === 0) apply((s) => uc.cancelOrder(s, active.id));
    setCategory(first);
    const id = `o-${Date.now()}`;
    apply((s) => uc.openOrder(s, { id, table, mode: table == null ? 'llevar' : 'servir', name }));
    setActiveOrderId(id);
  };

  const subtotal = active ? totalOf(active.id) : 0;
  const tip = calcTip(subtotal, tipChoice);

  const pay = () => {
    if (!active) return;
    const result = uc.payOrder(state, active.id, tip, payment);
    setLast(result);
    if (result.ok) {
      apply(() => result.state);
      markChanged(result.consumed.map((c) => c.ingredient.id));
      setActiveOrderId(null);
      setTipChoice({ kind: 'pct', pct: 10 });
    }
    return result;
  };

  return {
    categories,
    category, setCategory: (id: string) => { setCategory(id); setLine(null); },
    /** Filtro por línea de café; null = todas. */
    lines, line, setLine,
    orders, tables, takeaway, active, totalOf, label: orderLabel,
    /** Cambiar de comanda. Una comanda que quedó vacía se cierra sola. */
    select: (id: string | null) => {
      if (active && active.id !== id && active.items.length === 0) apply((s) => uc.cancelOrder(s, active.id));
      setActiveOrderId(id);
    },
    open,
    cancel: () => {
      if (!active) return;
      apply((s) => uc.cancelOrder(s, active.id));
      setActiveOrderId(null);
    },
    mode,
    products, availability, priceOf, qtyInOrder, change,
    units: active?.items.reduce((s, i) => s + i.qty, 0) ?? 0,
    subtotal, tip, total: subtotal + tip,
    tipChoice, setTipChoice,
    payment, setPayment,
    pay, last, dismissLast: () => setLast(null),
    productsAll: state.products,
    forSale,
    optionGroups: state.optionGroups,
    /** Presentaciones que se venden en la modalidad de la comanda activa. */
    presentationsOf: (p: Parameters<typeof presentationsFor>[0]) => presentationsFor(p, mode),
  };
}
