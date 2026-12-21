'use client';

import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiOrder, CatalogResponse, Payment } from '@rukafe/domain/api';
import type { DocumentType, Guests, Ingredient, Mode, PaymentMethod, Product } from '@rukafe/domain/types';
import { maxUnits, requirementsFor, shortageText, stockShortages } from '@rukafe/domain/rules/inventory';
import { cartSubtotal, findPresentation, itemKey, itemUnitPrice, presentationsFor, priceFor } from '@rukafe/domain/rules/pricing';
import { orderLabel } from '@rukafe/domain/rules/orders';
import { availableToday } from '@rukafe/domain/rules/catalog';
import { calcTip, type TipChoice } from '@rukafe/domain/rules/tips';
import { chargeOrder, getCatalog, getIngredients, getOrders, getTables, patch, post, remove, stockShortageOf } from '../../infrastructure/api';
import { errorText, useRefresh, useScreenState } from '../session';

const EMPTY_CATALOG: CatalogResponse = { categories: [], lines: [], products: [], optionGroups: [], promosToday: [] };

export type CheckoutResult =
  | { ok: true; sale: { total: number; tip: number; label: string; units: number; payments: Payment[]; numero: number; document: DocumentType };
    consumed: { ingredient: Ingredient; qty: number }[]; missing: Ingredient[] }
  | { ok: false; reason: 'error'; message: string };

/** Medio de pago adicional cuando el cliente divide la cuenta (parte en efectivo, el resto con tarjeta). */
export interface SplitPayment { medio: PaymentMethod; amount: number }

/** Reparte el total: el medio dividido paga su monto y el medio principal, lo que falta. */
export function paymentsFor(total: number, main: PaymentMethod, split: SplitPayment | null): { payments: Payment[]; valid: boolean } {
  if (!split) return { payments: [{ medio: main, monto: total }], valid: total > 0 };
  const rest = total - split.amount;
  return { payments: [{ medio: split.medio, monto: split.amount }, { medio: main, monto: rest }],
    valid: Number.isInteger(split.amount) && split.amount > 0 && rest > 0 && split.medio !== main };
}

/**
 * Estado y acciones de la pantalla Vender sobre la API: mesas y pedidos para llevar abiertos,
 * la comanda activa y el cobro. La UI no conoce recetas ni reglas de precio.
 */
export function usePOS() {
  const { today, markChanged, activeOrderId, setActiveOrderId } = useScreenState();
  const client = useQueryClient();
  const refresh = useRefresh();
  const catalogQuery = useQuery({ queryKey: ['carta'], queryFn: getCatalog, refetchInterval: 30_000 });
  /**
   * Cambios de comanda en camino. Mientras haya alguno no se refresca de fondo: una lectura que
   * salió antes del último toque lo pisaría y la línea saltaría hacia atrás y luego adelante.
   */
  const pendingOps = useRef(0);
  /** Las escrituras de comanda van en fila, en el orden en que se tocaron. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** Id real de las líneas que se pintaron antes de que la API respondiera (clave de línea → id). */
  const confirmedIds = useRef(new Map<string, string>());
  const ordersQuery = useQuery({ queryKey: ['comandas'], queryFn: () => getOrders('abierta'),
    refetchInterval: () => pendingOps.current > 0 ? false : 5000 });
  const tablesQuery = useQuery({ queryKey: ['mesas'], queryFn: getTables, refetchInterval: 15_000 });
  const ingredientsQuery = useQuery({ queryKey: ['inventario'], queryFn: getIngredients, refetchInterval: 10_000 });
  const catalog = catalogQuery.data ?? EMPTY_CATALOG;
  const ingredients = useMemo(() => ingredientsQuery.data ?? [], [ingredientsQuery.data]);
  const orders = ordersQuery.data ?? [];

  const categories = catalog.categories.filter((c) => !c.hidden);
  /** Activo y, si es promoción, de un día en que corre. */
  const forSale = (p: Product) => p.active && availableToday(p, today);
  /** Primera categoría con algo a la venta hoy (Promociones puede estar vacía). */
  const first = (categories.find((c) => catalog.products.some((p) => p.categoryId === c.id && forSale(p))) ?? categories[0])?.id ?? '';
  const [categoryPick, setCategory] = useState<string>('');
  const category = categories.some((c) => c.id === categoryPick) ? categoryPick : first;
  const [tipChoice, setTipChoice] = useState<TipChoice>({ kind: 'pct', pct: 10 });
  const [payment, setPayment] = useState<PaymentMethod>('tarjeta');
  const [split, setSplit] = useState<SplitPayment | null>(null);
  /** Boleta o factura: solo se registra en la venta (la emisión al SII es una fase posterior). */
  const [documentType, setDocumentType] = useState<DocumentType>('boleta');
  const [last, setLast] = useState<CheckoutResult | null>(null);
  const [paying, setPaying] = useState(false);
  /** Idempotency-Key por intento de cobro: un doble toque o un reintento no cobra dos veces. */
  const chargeKey = useRef<{ orderId: string; key: string } | null>(null);

  const active = orders.find((o) => o.id === activeOrderId) ?? null;
  const mode: Mode = active?.mode ?? 'servir';
  const fail = (error: unknown) => {
    setLast({ ok: false, reason: 'error', message: errorText(error) });
    void refresh(['comandas', 'mesas', 'inventario']);
  };

  const totalOf = (id: string) => {
    const o = orders.find((x) => x.id === id);
    return o ? cartSubtotal(o.items, catalog, o.mode, [], today) : 0;
  };

  /** Stock libre: la API ya descuenta lo comprometido por todas las comandas abiertas. */
  const free = useMemo(() => ingredients.map((i) => ({ ...i, stock: i.free ?? i.stock })), [ingredients]);

  const tables = (tablesQuery.data ?? []).filter((t) => t.activa).map((t) => ({ id: t.id, n: t.numero, order: orders.find((o) => o.table === t.numero) ?? null }));
  const takeaway = orders.filter((o) => o.table == null);

  const inCategory = catalog.products.filter((p) => forSale(p) && p.categoryId === category && presentationsFor(p, mode).length > 0);
  const lines = catalog.lines.filter((l) => inCategory.some((p) => p.lineId === l.id));
  const [linePick, setLine] = useState<string | null>(null);
  const line = lines.some((l) => l.id === linePick) ? linePick : null;
  const products = line ? inCategory.filter((p) => p.lineId === line) : inCategory;

  const qtyInOrder = (productId: string, presentationId?: string) =>
    active?.items.filter((i) => i.productId === productId && (!presentationId || i.presentationId === presentationId)).reduce((s, i) => s + i.qty, 0) ?? 0;

  const availability = (productId: string, presentationId: string, optionIds?: string[]) =>
    maxUnits(catalog, { productId, presentationId, optionIds }, mode, free);

  const priceOf = (productId: string, presentationId: string, optionIds?: string[]) => {
    const { presentation } = findPresentation(catalog.products, productId, presentationId);
    return presentation
      ? { price: itemUnitPrice(catalog, { productId, presentationId, optionIds }, mode, 0), base: priceFor(presentation, mode) ?? 0, discount: 0 }
      : undefined;
  };

  /** Actualiza la comanda en caché al tiro (descartando lecturas en camino) y luego confirma con la API. */
  const setOrderCache = (fn: (orders: ApiOrder[]) => ApiOrder[]) => {
    void client.cancelQueries({ queryKey: ['comandas'] });
    client.setQueryData<ApiOrder[]>(['comandas'], (current) => fn(current ?? []));
  };

  /**
   * Pone una escritura de comanda en la fila. Al terminar la última se confirma con la API;
   * mientras tanto, lo pintado al tiro se queda quieto.
   */
  const enqueue = (request: () => Promise<unknown>, onError: (error: unknown) => void) => {
    pendingOps.current++;
    const run = queue.current.then(request).catch(onError).finally(() => {
      pendingOps.current--;
      if (pendingOps.current === 0) {
        confirmedIds.current.clear();
        void client.invalidateQueries({ queryKey: ['comandas'] });
        void client.invalidateQueries({ queryKey: ['inventario'] });
      }
    });
    queue.current = run;
    return run;
  };

  /** Aviso de stock de lo que pediría una línea con la cantidad dada (texto vacío si alcanza). Una línea sin receta nunca falta. */
  const shortageOf = (productId: string, presentationId: string, optionIds?: string[], qty = 1) => {
    const need = requirementsFor([{ key: '', productId, presentationId, optionIds, qty }], catalog, mode);
    const byId = new Map(free.map((i) => [i.id, i]));
    return shortageText(stockShortages(need, (id) => byId.get(id)?.stock ?? 0).flatMap((s) => {
      const ing = byId.get(s.ingredientId);
      return ing ? [{ name: ing.name, unit: ing.unit, needed: s.needed, free: s.free }] : [];
    }));
  };

  /** Faltante que la API avisó al agregar: se muestra al usuario, que decide si agrega igual. */
  const [shortage, setShortage] = useState<{ text: string; retry: () => void } | null>(null);

  const apply = (productId: string, presentationId: string, delta: number, optionIds?: string[], allowShortage = false) => {
    if (!active) return;
    const key = itemKey(productId, presentationId, optionIds);
    const item = active.items.find((i) => i.key === key);
    // Si ya se sabe que falta, no se pinta la línea hasta que la API (y el usuario) confirmen.
    const optimistic = delta < 0 || allowShortage || !shortageOf(productId, presentationId, optionIds, delta);
    if (optimistic) setOrderCache((all) => all.map((o) => o.id !== active.id ? o : {
      ...o, items: item
        ? o.items.map((i) => i.key === key ? { ...i, qty: i.qty + delta } : i).filter((i) => i.qty > 0)
        : [...o.items, { id: `nuevo-${key}`, key, productId, presentationId, optionIds: optionIds ?? [], qty: delta }],
    }));
    const extra = allowShortage ? { allowShortage: true } : {};
    const orderId = active.id;
    // La cantidad final se calcula al tocar (ya incluye los toques anteriores aún en camino).
    const quantity = Math.max(0, (item?.qty ?? 0) + delta);
    enqueue(async () => {
      if (delta > 0) {
        const added = await post<{ id: string }>(`/comandas/${orderId}/items`,
          { productId, presentationId, optionIds: optionIds ?? [], quantity: delta, ...extra });
        if (added?.id) confirmedIds.current.set(key, added.id);
        return;
      }
      // Quitar una línea recién agregada espera a que la API le dé su id (la fila lo garantiza).
      const itemId = item && !item.id.startsWith('nuevo-') ? item.id : confirmedIds.current.get(key);
      if (itemId) await patch(`/comandas/${orderId}/items/${itemId}`, { quantity });
    }, (error) => {
      const missing = stockShortageOf(error);
      if (!missing) return fail(error);
      setShortage({ text: missing.message, retry: () => apply(productId, presentationId, delta, optionIds, true) });
    });
  };
  /** Agregar revisa antes el stock en la API: si no alcanza avisa en vez de agregar. Quitar no revisa nada. */
  const change = (productId: string, presentationId: string, delta: number, optionIds?: string[]) =>
    apply(productId, presentationId, delta, optionIds);

  /** Quita la comanda de la pantalla al tiro y la cancela en la API después de sus cambios en camino. */
  const discard = (orderId: string) => {
    setOrderCache((all) => all.filter((order) => order.id !== orderId));
    void enqueue(async () => {
      await remove(`/comandas/${orderId}`);
      await refresh(['mesas']);
    }, fail);
  };

  /** Una comanda que quedó vacía se cierra sola al salir de ella, como en el prototipo. */
  const dropIfEmpty = (keep?: string | null) => {
    if (active && active.id !== keep && active.items.length === 0) discard(active.id);
  };

  /** Evita abrir dos comandas con un doble toque. */
  const opening = useRef(false);

  /** Abre la comanda de una mesa (con cantidad de personas) o un pedido para llevar (con nombre). */
  const open = (table: number | null, opts: { name?: string; guests?: Guests } = {}) => {
    const existing = table != null ? orders.find((o) => o.table === table) : undefined;
    if (existing) return setActiveOrderId(existing.id);
    if (opening.current) return;
    opening.current = true;
    dropIfEmpty();
    setCategory(first);
    post<{ id: string }>('/comandas', table == null
      ? { table, name: opts.name || 'Para llevar' }
      : { table, ...opts.guests })
      .then(({ id }) => {
        const opened: ApiOrder = { id, table, name: table == null ? opts.name || 'Para llevar' : opts.name,
          guests: table == null ? undefined : opts.guests, mode: table == null ? 'llevar' : 'servir',
          state: 'abierta', openedAt: new Date().toISOString(), items: [], subtotal: 0 };
        setOrderCache((all) => all.some((order) => order.id === id) ? all : [...all, opened]);
        setActiveOrderId(id);
        void refresh(['comandas', 'mesas', 'inventario']);
      }, fail).finally(() => { opening.current = false; });
  };

  const subtotal = active ? totalOf(active.id) : 0;
  const tip = calcTip(subtotal, tipChoice);
  const total = subtotal + tip;
  const split$ = paymentsFor(total, payment, split);

  const pay = async (): Promise<CheckoutResult | undefined> => {
    if (!active || paying || !split$.valid) return;
    if (chargeKey.current?.orderId !== active.id) chargeKey.current = { orderId: active.id, key: crypto.randomUUID() };
    const required = requirementsFor(active.items, catalog, active.mode);
    setPaying(true);
    try {
      // Lo último que se agregó o quitó tiene que estar guardado antes de cobrar.
      await queue.current.catch(() => undefined);
      const charged = await chargeOrder(active.id, { tip, payments: split$.payments, document: documentType }, chargeKey.current.key);
      const byId = new Map(ingredients.map((i) => [i.id, i]));
      const result: CheckoutResult = { ok: true,
        sale: { total: charged.total, tip, label: orderLabel(active), units: active.items.reduce((s, i) => s + i.qty, 0),
          payments: split$.payments, numero: charged.numero, document: documentType },
        consumed: [...required].flatMap(([id, qty]) => byId.has(id) ? [{ ingredient: byId.get(id)!, qty }] : []),
        missing: charged.missingIngredients.flatMap((id) => byId.has(id) ? [byId.get(id)!] : []) };
      chargeKey.current = null;
      setLast(result);
      markChanged(charged.changedIngredients);
      setActiveOrderId(null);
      setTipChoice({ kind: 'pct', pct: 10 });
      setSplit(null);
      setDocumentType('boleta');
      void refresh(['comandas', 'mesas', 'inventario', 'ventas', 'dashboard']);
      return result;
    } catch (error) {
      fail(error);
      return { ok: false, reason: 'error', message: errorText(error) };
    } finally { setPaying(false); }
  };

  return {
    loading: catalogQuery.isPending || ordersQuery.isPending || tablesQuery.isPending || ingredientsQuery.isPending,
    loadError: catalogQuery.error ?? ordersQuery.error ?? tablesQuery.error ?? ingredientsQuery.error,
    categories,
    category, setCategory: (id: string) => { setCategory(id); setLine(null); },
    lines, line, setLine,
    orders, tables, takeaway, active, totalOf, label: orderLabel,
    select: (id: string | null) => { dropIfEmpty(id); setSplit(null); setDocumentType('boleta'); setActiveOrderId(id); },
    open,
    /**
     * Cambia la mesa de la comanda abierta. Si la de destino ya tiene comanda, se juntan en esa
     * y queda seleccionada. Espera a que se guarde lo último agregado antes de mover.
     */
    moveTo: async (table: number): Promise<boolean> => {
      if (!active || active.mode !== 'servir') return false;
      const id = active.id;
      try {
        await queue.current.catch(() => undefined);
        const moved = await patch<{ id: string; merged: boolean }>(`/comandas/${id}/mesa`, { table });
        await refresh(['comandas', 'mesas']);
        setActiveOrderId(moved.id);
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    /** Cambia las personas de la mesa abierta: se pinta al tiro y se guarda en la fila de escrituras. */
    setPeople: (people: number) => {
      if (!active || active.mode !== 'servir' || people < 1 || people > 99) return;
      const id = active.id;
      setOrderCache((all) => all.map((o) => (o.id === id ? { ...o, guests: { adults: people, children: 0 } } : o)));
      void enqueue(() => patch(`/comandas/${id}/personas`, { people }), fail);
    },
    cancel: () => {
      if (!active) return;
      setActiveOrderId(null);
      discard(active.id);
    },
    mode,
    products, availability, shortageOf, shortage,
    confirmShortage: () => { const pending = shortage; setShortage(null); pending?.retry(); },
    dismissShortage: () => setShortage(null),
    priceOf, qtyInOrder, change,
    units: active?.items.reduce((s, i) => s + i.qty, 0) ?? 0,
    subtotal, tip, total,
    tipChoice, setTipChoice,
    payment, setPayment,
    documentType, setDocumentType,
    split, setSplit, paymentsValid: split$.valid, payments: split$.payments,
    pay, paying, last, dismissLast: () => setLast(null),
    productsAll: catalog.products,
    forSale,
    optionGroups: catalog.optionGroups,
    presentationsOf: (p: Parameters<typeof presentationsFor>[0]) => presentationsFor(p, mode),
  };
}
