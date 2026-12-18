'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ApiIngredient, MovementType } from '@rukafe/domain/api';
import type { Unit } from '@rukafe/domain/types';
import { stockHealth } from '@rukafe/domain/rules/inventory';
import { adjustStock, createIngredient, getIngredients, getMovements, registerPurchase, updateIngredient } from '../../infrastructure/api';
import { ErrorMessage, Modal, Notice, PageTitle, inputClass, primaryButton, useIsOwner, useRefresh } from '../common';

const qty = (value: number) => value.toLocaleString('es-CL', { maximumFractionDigits: 3 });
const movementLabels: Record<MovementType, string> = { compra: 'Compra', venta: 'Venta', ajuste: 'Ajuste', merma: 'Merma', anulacion: 'Anulación' };
type Panel = 'compra' | 'ajuste' | 'insumo';

function PurchaseForm({ ingredients, onDone }: { ingredients: ApiIngredient[]; onDone: (message: string) => void }) {
  const refresh = useRefresh();
  const [form, setForm] = useState({ ingredientId: '', quantity: '', unitCost: '', expires: '', supplier: '' });
  const mutation = useMutation({ mutationFn: () => registerPurchase({ supplier: form.supplier || undefined,
    items: [{ ingredientId: form.ingredientId, quantity: Number(form.quantity), unitCost: Number(form.unitCost), expires: form.expires || undefined }] }),
  onSuccess: async () => { await refresh(); setForm({ ...form, quantity: '', unitCost: '', expires: '' }); onDone('Compra registrada'); } });
  const perishable = ingredients.find((item) => item.id === form.ingredientId)?.perishable;
  return <form onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
    <ErrorMessage error={mutation.error} />
    <label className="block text-sm">Insumo<select value={form.ingredientId} onChange={(event) => setForm({ ...form, ingredientId: event.target.value })} required className={inputClass}>
      <option value="">Seleccionar</option>{ingredients.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select></label>
    <label className="mt-3 block text-sm">Cantidad<input type="number" step="0.001" min="0.001" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} required className={inputClass} /></label>
    <label className="mt-3 block text-sm">Costo unitario (CLP)<input type="number" step="0.0001" min="0" value={form.unitCost} onChange={(event) => setForm({ ...form, unitCost: event.target.value })} required className={inputClass} /></label>
    {perishable && <label className="mt-3 block text-sm">Vencimiento<input type="date" value={form.expires} onChange={(event) => setForm({ ...form, expires: event.target.value })} className={inputClass} /></label>}
    <label className="mt-3 block text-sm">Proveedor<input value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} className={inputClass} /></label>
    <button disabled={mutation.isPending} className={`mt-5 ${primaryButton}`}>Guardar compra</button></form>;
}

function AdjustmentForm({ ingredients, onDone }: { ingredients: ApiIngredient[]; onDone: (message: string) => void }) {
  const refresh = useRefresh();
  const [form, setForm] = useState({ ingredientId: '', kind: 'merma' as 'merma' | 'ajuste', quantity: '', reason: '' });
  const mutation = useMutation({ mutationFn: () => adjustStock({ ingredientId: form.ingredientId,
    quantity: form.kind === 'merma' ? -Number(form.quantity) : Number(form.quantity), reason: form.reason.trim() }),
  onSuccess: async () => { await refresh(); setForm({ ...form, quantity: '', reason: '' }); onDone(form.kind === 'merma' ? 'Merma registrada' : 'Ajuste registrado'); } });
  const selected = ingredients.find((item) => item.id === form.ingredientId);
  return <form onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
    <ErrorMessage error={mutation.error} />
    <label className="block text-sm">Insumo<select value={form.ingredientId} onChange={(event) => setForm({ ...form, ingredientId: event.target.value })} required className={inputClass}>
      <option value="">Seleccionar</option>{ingredients.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <fieldset className="mt-3 flex gap-4 text-sm"><legend className="sr-only">Tipo</legend>
      <label><input type="radio" checked={form.kind === 'merma'} onChange={() => setForm({ ...form, kind: 'merma' })} /> Merma (sale stock)</label>
      <label><input type="radio" checked={form.kind === 'ajuste'} onChange={() => setForm({ ...form, kind: 'ajuste' })} /> Ajuste (entra stock)</label></fieldset>
    <label className="mt-3 block text-sm">Cantidad{selected ? ` (${selected.unit}, hay ${qty(selected.stock)})` : ''}
      <input type="number" step="0.001" min="0.001" max={form.kind === 'merma' ? selected?.stock : undefined} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} required className={inputClass} /></label>
    <label className="mt-3 block text-sm">Motivo<input value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} required
      placeholder={form.kind === 'merma' ? 'Leche cortada, se cayó…' : 'Conteo físico, regalo de proveedor…'} className={inputClass} /></label>
    <button disabled={mutation.isPending} className={`mt-5 ${primaryButton}`}>Guardar {form.kind}</button></form>;
}

function IngredientForm({ ingredient, onDone }: { ingredient?: ApiIngredient; onDone: (message: string) => void }) {
  const refresh = useRefresh();
  const [form, setForm] = useState({ name: ingredient?.name ?? '', unit: ingredient?.unit ?? 'g' as Unit,
    minStock: String(ingredient?.minStock ?? 0), perishable: ingredient?.perishable ?? false, active: ingredient?.active ?? true });
  const mutation = useMutation({ mutationFn: () => ingredient
    ? updateIngredient(ingredient.id, { name: form.name.trim(), minStock: Number(form.minStock), perishable: form.perishable, active: form.active })
    : createIngredient({ name: form.name.trim(), unit: form.unit, minStock: Number(form.minStock), perishable: form.perishable }),
  onSuccess: async () => { await refresh(); if (!ingredient) setForm({ ...form, name: '', minStock: '0' }); onDone(ingredient ? 'Insumo actualizado' : 'Insumo creado'); } });
  return <form onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
    <ErrorMessage error={mutation.error} />
    <label className="block text-sm">Nombre<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required className={inputClass} /></label>
    <label className="mt-3 block text-sm">Unidad<select value={form.unit} disabled={Boolean(ingredient)} onChange={(event) => setForm({ ...form, unit: event.target.value as Unit })} className={inputClass}>
      <option value="g">Gramos (g)</option><option value="ml">Mililitros (ml)</option><option value="u">Unidades (u)</option></select></label>
    <label className="mt-3 block text-sm">Mínimo de alerta<input type="number" min="0" step="0.001" value={form.minStock} onChange={(event) => setForm({ ...form, minStock: event.target.value })} required className={inputClass} /></label>
    <label className="mt-3 block text-sm"><input type="checkbox" checked={form.perishable} onChange={(event) => setForm({ ...form, perishable: event.target.checked })} /> Perecible (pide vencimiento al comprar)</label>
    {ingredient && <label className="mt-2 block text-sm"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /> Activo</label>}
    <button disabled={mutation.isPending} className={`mt-5 ${primaryButton}`}>{ingredient ? 'Guardar cambios' : 'Crear insumo'}</button></form>;
}

function Movements({ ingredient }: { ingredient: ApiIngredient }) {
  const query = useQuery({ queryKey: ['inventario', 'movimientos', ingredient.id], queryFn: () => getMovements(ingredient.id) });
  if (query.isPending) return <p className="mt-4 text-sm">Cargando movimientos…</p>;
  if (query.error) return <ErrorMessage error={query.error} />;
  if (!query.data.length) return <p className="mt-4 text-sm text-muted">Sin movimientos todavía.</p>;
  return <table className="mt-4 w-full text-sm"><thead><tr className="text-left text-muted"><th className="py-1">Fecha</th><th>Tipo</th><th className="text-right">Cantidad</th><th className="pl-3">Motivo</th></tr></thead>
    <tbody>{query.data.map((move) => <tr key={move.id} className="border-t border-line">
      <td className="py-2">{new Date(move.at).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}</td>
      <td>{movementLabels[move.type]}</td>
      <td className={`text-right tabular-nums ${move.qty < 0 ? 'text-red-700' : 'text-green-800'}`}>{move.qty > 0 ? '+' : ''}{qty(move.qty)} {ingredient.unit}</td>
      <td className="pl-3 text-muted">{move.reason ?? ''}</td></tr>)}</tbody></table>;
}

export function InventoryScreen() {
  const query = useQuery({ queryKey: ['inventario'], queryFn: getIngredients, refetchInterval: 10_000 });
  const owner = useIsOwner();
  const [panel, setPanel] = useState<Panel>('compra');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<ApiIngredient | null>(null);
  const [history, setHistory] = useState<ApiIngredient | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  if (query.isPending) return <p>Cargando inventario…</p>;
  if (query.error) return <ErrorMessage error={query.error} />;
  const today = new Date().toISOString().slice(0, 10);
  const visible = query.data.filter((item) => showInactive || item.active);
  const sorted = [...visible].sort((a, b) => Number(stockHealth(b, today).attention) - Number(stockHealth(a, today).attention));
  const panels: Array<[Panel, string]> = [['compra', 'Compra'], ['ajuste', 'Ajuste o merma'], ...(owner ? [['insumo', 'Nuevo insumo'] as [Panel, string]] : [])];
  return <div><PageTitle title="Inventario" detail="Stock por lote: compras, ventas, ajustes y mermas" /><Notice text={notice} />
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]"><div>
      {owner && <label className="mb-3 block text-sm text-muted"><input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} /> Mostrar insumos inactivos</label>}
      <section className="grid gap-3 sm:grid-cols-2">{sorted.map((item) => {
        const health = stockHealth(item, today);
        return <article key={item.id} className={`rounded-2xl bg-card p-4 ${item.active ? '' : 'opacity-60'}`}><div className="flex justify-between gap-2"><h2 className="font-bold">{item.name}</h2>
          {health.attention && <span className="rounded-full bg-red-50 px-2 py-1 text-xs text-red-700">Atención</span>}</div>
          <p className="mt-2 text-2xl font-bold tabular-nums">{qty(item.stock)} <span className="text-sm font-normal">{item.unit}</span></p>
          <p className="text-xs text-muted">Comprometido: {qty(item.committed ?? 0)} · Libre: {qty(item.free ?? item.stock)} {item.unit}</p>
          <p className="text-xs text-muted">Mínimo: {qty(item.minStock)} {item.unit}</p>
          {item.lots.length > 0 && <p className="mt-2 text-xs text-muted">Próximo vencimiento: {item.lots.map((lot) => lot.expires).sort()[0]}</p>}
          {owner && <div className="mt-3 flex gap-3 text-sm"><button onClick={() => setEditing(item)} className="font-semibold text-forest">Editar</button>
            <button onClick={() => setHistory(item)} className="font-semibold text-forest">Movimientos</button></div>}</article>;
      })}</section></div>
      <aside className="h-fit rounded-2xl bg-card p-5"><div className="mb-4 flex flex-wrap gap-2">{panels.map(([value, label]) =>
        <button key={value} onClick={() => setPanel(value)} className={`rounded-full px-3 py-1 text-sm ${panel === value ? 'bg-forest text-white' : 'bg-page'}`}>{label}</button>)}</div>
        {panel === 'compra' && <PurchaseForm ingredients={query.data} onDone={setNotice} />}
        {panel === 'ajuste' && <AdjustmentForm ingredients={query.data} onDone={setNotice} />}
        {panel === 'insumo' && owner && <IngredientForm onDone={setNotice} />}</aside></div>
    {editing && <Modal title={`Editar ${editing.name}`} onClose={() => setEditing(null)}>
      <div className="mt-4"><IngredientForm ingredient={editing} onDone={(message) => { setNotice(message); setEditing(null); }} /></div></Modal>}
    {history && <Modal title={`Movimientos de ${history.name}`} onClose={() => setHistory(null)}><Movements ingredient={history} /></Modal>}
  </div>;
}
