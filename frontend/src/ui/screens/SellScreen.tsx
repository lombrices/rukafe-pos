'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ApiOrder, ApiOrderItem, Payment } from '@rukafe/domain/api';
import type { Mode, PaymentMethod, Product } from '@rukafe/domain/types';
import { availableToday } from '@rukafe/domain/rules/catalog';
import { clp, findOptions, itemName, itemUnitPrice, presentationsFor } from '@rukafe/domain/rules/pricing';
import { maxUnits } from '@rukafe/domain/rules/inventory';
import { chargeOrder, getCatalog, getIngredients, getOrders, getTables, patch, post, remove } from '../../infrastructure/api';
import { ErrorMessage, Notice, PageTitle, useRefresh } from '../common';

const methods: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'tarjeta', label: 'Tarjeta' }, { value: 'efectivo', label: 'Efectivo' }, { value: 'transferencia', label: 'Transferencia' },
];
type PaymentRow = { medio: PaymentMethod; amount: string };

/** Reparte el total entre los medios: el último recibe lo que falta. */
export function splitPayments(rows: PaymentRow[], total: number): { payments: Payment[]; remainder: number; valid: boolean } {
  const fixed = rows.slice(0, -1).map((row) => ({ medio: row.medio, monto: Number(row.amount) }));
  const assigned = fixed.reduce((sum, row) => sum + row.monto, 0);
  const remainder = total - assigned;
  const last = rows[rows.length - 1];
  const payments = [...fixed, { medio: last.medio, monto: remainder }];
  const valid = fixed.every((row) => Number.isInteger(row.monto) && row.monto > 0) && remainder > 0;
  return { payments, remainder, valid };
}

export function SellScreen() {
  const catalog = useQuery({ queryKey: ['carta'], queryFn: getCatalog, refetchInterval: 30_000 });
  const orders = useQuery({ queryKey: ['comandas'], queryFn: () => getOrders('abierta'), refetchInterval: 5000 });
  const tables = useQuery({ queryKey: ['mesas'], queryFn: getTables, refetchInterval: 5000 });
  const inventory = useQuery({ queryKey: ['inventario'], queryFn: getIngredients, refetchInterval: 10_000 });
  const refresh = useRefresh();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ product: Product; presentationId: string } | null>(null);
  const [optionIds, setOptionIds] = useState<string[]>([]);
  const [takeawayName, setTakeawayName] = useState('');
  const [tip, setTip] = useState(0);
  const [paymentRows, setPaymentRows] = useState<PaymentRow[]>([{ medio: 'tarjeta', amount: '' }]);
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState<unknown>(null);
  const action = useMutation({ mutationFn: async (run: () => Promise<unknown>) => run(), onSuccess: refresh, onError: setActionError });
  const active = orders.data?.find((order) => order.id === activeId) ?? null;
  const mode: Mode = active?.mode ?? 'servir';
  const today = new Date().toISOString().slice(0, 10);
  const visibleCategories = catalog.data?.categories.filter((category) => !category.hidden) ?? [];
  const category = categoryId && visibleCategories.some((item) => item.id === categoryId) ? categoryId : visibleCategories[0]?.id;
  const products = catalog.data?.products.filter((product) => product.categoryId === category && product.active &&
    availableToday(product, today) && presentationsFor(product, mode).length) ?? [];
  const groupsOf = (product: Product) => catalog.data?.optionGroups.filter((group) => product.optionGroupIds.includes(group.id)) ?? [];
  const itemDisplay = (order: ApiOrder, item: ApiOrderItem) => {
    const product = catalog.data?.products.find((row) => row.id === item.productId);
    const presentation = product?.presentations.find((row) => row.id === item.presentationId);
    if (!product || !presentation) return { name: 'Producto', price: 0 };
    return { name: itemName(product, presentation, findOptions(catalog.data!, item.optionIds)),
      price: itemUnitPrice(catalog.data!, item, order.mode) };
  };
  const resetPayment = () => { setTip(0); setPaymentRows([{ medio: 'tarjeta', amount: '' }]); setRequestKey(null); };
  const select = (id: string | null) => { setActiveId(id); resetPayment(); };
  const run = (fn: () => Promise<unknown>) => { setActionError(null); setNotice(''); action.mutate(fn); };
  const open = (table: number | null) => {
    const existing = orders.data?.find((order) => order.table === table && table !== null);
    if (existing) { select(existing.id); return; }
    if (table === null && !takeawayName.trim()) { setActionError(new Error('Escribe el nombre del cliente')); return; }
    run(async () => { const result = await post<{ id: string }>('/comandas', { table, name: table === null ? takeawayName.trim() : undefined });
      select(result.id); setTakeawayName(''); });
  };
  const change = (item: ApiOrderItem, delta: number) => {
    if (active) run(() => patch(`/comandas/${active.id}/items/${item.id}`, { quantity: Math.max(0, item.qty + delta) }));
  };
  const add = () => {
    if (!active || !selected) return;
    const available = maxUnits(catalog.data!, { productId: selected.product.id, presentationId: selected.presentationId, optionIds }, mode,
      (inventory.data ?? []).map((item) => ({ ...item, stock: item.free ?? item.stock })));
    if (available < 1) { setActionError(new Error('No hay stock libre para este producto')); return; }
    run(() => post(`/comandas/${active.id}/items`, { productId: selected.product.id, presentationId: selected.presentationId, optionIds, quantity: 1 }));
    setSelected(null); setOptionIds([]);
  };
  const total = (active?.subtotal ?? 0) + tip;
  const split = splitPayments(paymentRows, total);
  const charge = () => {
    if (!active || !active.items.length || !split.valid) return;
    const key = requestKey ?? crypto.randomUUID();
    setRequestKey(key);
    run(async () => {
      const result = await chargeOrder(active.id, { tip, payments: split.payments }, key);
      const missing = result.missingIngredients.map((id) => inventory.data?.find((item) => item.id === id)?.name ?? id);
      setNotice(`Venta N° ${result.numero} cobrada: ${clp(result.total)}${missing.length ? `. Faltó stock de ${missing.join(', ')}: revisa Inventario` : ''}`);
      select(null);
    });
  };
  if (catalog.isPending || orders.isPending || tables.isPending || inventory.isPending) return <p>Cargando caja…</p>;
  if (catalog.error || orders.error || tables.error || inventory.error) return <ErrorMessage error={catalog.error ?? orders.error ?? tables.error ?? inventory.error} />;
  const invalidSelection = selected ? groupsOf(selected.product).some((group) => {
    const count = optionIds.filter((id) => group.options.some((option) => option.id === id)).length;
    return count < group.min || count > group.max;
  }) : false;
  return <div><PageTitle title="Vender" detail="Comandas y cobros compartidos entre dispositivos" />
    <ErrorMessage error={actionError} /><Notice text={notice} />
    <div className="grid gap-6 lg:grid-cols-[280px_1fr_340px]">
      <section><h2 className="mb-3 font-bold">Mesas</h2><div className="grid grid-cols-2 gap-2">
        {tables.data.filter((table) => table.activa).map((table) => <button key={table.id} disabled={action.isPending}
          onClick={() => open(table.numero)} className={`rounded-xl border bg-card p-4 text-left ${active?.table === table.numero ? 'border-copper' : 'border-line'}`}>
          <strong>Mesa {table.numero}</strong><span className="block text-xs text-muted">{table.comandaId ? 'Ocupada' : 'Disponible'}</span></button>)}</div>
        <form className="mt-5 space-y-2" onSubmit={(event) => { event.preventDefault(); open(null); }}>
          <h2 className="font-bold">Para llevar</h2><input value={takeawayName} onChange={(event) => setTakeawayName(event.target.value)}
            placeholder="Nombre del cliente" className="w-full rounded-xl border border-line bg-card p-3" />
          <button disabled={action.isPending} className="w-full rounded-xl bg-forest p-3 font-semibold text-white">Abrir pedido</button></form>
        <h2 className="mb-2 mt-5 font-bold">Comandas abiertas</h2><div className="space-y-2">{orders.data.map((order) =>
          <button key={order.id} onClick={() => select(order.id)} className={`w-full rounded-xl border bg-card p-3 text-left ${activeId === order.id ? 'border-copper' : 'border-line'}`}>
            {order.table ? `Mesa ${order.table}` : `Llevar: ${order.name ?? ''}`} <span className="float-right">{clp(order.subtotal)}</span></button>)}</div>
      </section>
      <section><h2 className="mb-3 font-bold">Carta</h2><div className="mb-4 flex gap-2 overflow-x-auto pb-2">{visibleCategories.map((item) =>
        <button key={item.id} onClick={() => setCategoryId(item.id)} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm ${category === item.id ? 'bg-forest text-white' : 'bg-card'}`}>{item.name}</button>)}</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{products.map((product) =>
          <div key={product.id} className="rounded-xl bg-card p-3"><strong className="block text-sm">{product.name}</strong>
            <div className="mt-2 space-y-1">{presentationsFor(product, mode).map((presentation) => <button key={presentation.id}
              disabled={!active || action.isPending} onClick={() => { setSelected({ product, presentationId: presentation.id }); setOptionIds([]); }}
              className="flex w-full justify-between rounded-lg border border-line p-2 text-left text-xs disabled:opacity-50">
              <span>{presentation.name}</span><span>{clp(presentation.prices[mode] ?? 0)}</span></button>)}</div></div>)}</div>
        {!active && <p className="mt-4 text-sm text-muted">Abre una mesa o un pedido para comenzar.</p>}
      </section>
      <section className="rounded-2xl bg-card p-4"><h2 className="font-bold">{active ? active.table ? `Mesa ${active.table}` : `Llevar: ${active.name}` : 'Comanda'}</h2>
        {active ? <><div className="mt-4 space-y-3">{active.items.map((item) => { const display = itemDisplay(active, item); return <div key={item.id} className="border-b border-line pb-3">
          <div className="flex justify-between gap-2 text-sm"><span>{display.name}</span><strong>{clp(display.price * item.qty)}</strong></div>
          <div className="mt-2 flex items-center gap-3"><button disabled={action.isPending} onClick={() => change(item, -1)} aria-label="Quitar uno" className="rounded-lg border border-line px-3">−</button>
            <span>{item.qty}</span><button disabled={action.isPending} onClick={() => change(item, 1)} aria-label="Agregar uno" className="rounded-lg border border-line px-3">+</button></div></div>; })}</div>
          <div className="mt-5 border-t border-line pt-4"><div className="flex justify-between"><span>Subtotal</span><strong>{clp(active.subtotal)}</strong></div>
            <label className="mt-3 block text-sm">Propina (CLP)<input type="number" min="0" step="1" value={tip} onChange={(event) => setTip(Math.max(0, Math.round(Number(event.target.value))))}
              className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
            <fieldset className="mt-3"><legend className="text-sm">Pago</legend>
              {paymentRows.map((row, index) => { const last = index === paymentRows.length - 1; return <div key={index} className="mt-2 flex gap-2">
                <select aria-label={`Medio de pago ${index + 1}`} value={row.medio} onChange={(event) => setPaymentRows(paymentRows.map((item, i) => i === index ? { ...item, medio: event.target.value as PaymentMethod } : item))}
                  className="min-w-0 flex-1 rounded-lg border border-line bg-page p-2">{methods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}</select>
                {last ? <span className="w-28 rounded-lg bg-page p-2 text-right tabular-nums">{clp(split.remainder)}</span>
                  : <input aria-label={`Monto ${index + 1}`} type="number" min="1" step="1" value={row.amount} onChange={(event) => setPaymentRows(paymentRows.map((item, i) => i === index ? { ...item, amount: event.target.value } : item))}
                    className="w-28 rounded-lg border border-line bg-page p-2 text-right" />}
                {paymentRows.length > 1 && <button type="button" aria-label="Quitar medio" onClick={() => setPaymentRows(paymentRows.filter((_, i) => i !== index))}>×</button>}</div>; })}
              {paymentRows.length < 3 && <button type="button" onClick={() => setPaymentRows([{ medio: 'efectivo', amount: '' }, ...paymentRows])}
                className="mt-2 text-sm font-semibold text-forest">+ Dividir pago</button>}
              {!split.valid && paymentRows.length > 1 && <p className="mt-1 text-xs text-red-700">Los montos superan el total o falta completar alguno.</p>}</fieldset>
            <div className="mt-4 flex justify-between font-bold"><span>Total</span><span>{clp(total)}</span></div>
            <button disabled={!active.items.length || action.isPending || !split.valid} onClick={charge} className="mt-4 w-full rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Cobrar</button>
            <button disabled={action.isPending} onClick={() => { if (window.confirm('¿Anular esta comanda sin cobrar?')) run(async () => { await remove(`/comandas/${active.id}`); select(null); }); }}
              className="mt-2 w-full rounded-xl border border-line p-3 text-sm">Anular comanda</button></div></> : <p className="mt-4 text-sm text-muted">Selecciona una comanda.</p>}</section>
    </div>
    {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"><div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-xl">
      <h2 className="font-display text-xl font-bold">{selected.product.name}</h2><p className="text-sm text-muted">Elige adicionales para esta unidad.</p>
      {groupsOf(selected.product).map((group) =>
        <fieldset key={group.id} className="mt-4"><legend className="font-semibold">{group.name} ({group.min}–{group.max})</legend>
          {group.options.map((option) => <label key={option.id} className="mt-2 flex gap-2 text-sm"><input type="checkbox" checked={optionIds.includes(option.id)}
            onChange={(event) => setOptionIds(event.target.checked ? [...optionIds, option.id] : optionIds.filter((id) => id !== option.id))} />{option.name} {option.price ? `+ ${clp(option.price)}` : ''}</label>)}</fieldset>)}
      <div className="mt-6 flex gap-2"><button onClick={() => setSelected(null)} className="flex-1 rounded-xl border border-line p-3">Cancelar</button>
        <button onClick={add} disabled={invalidSelection} className="flex-1 rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Agregar</button></div></div></div>}
  </div>;
}
