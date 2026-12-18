'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Ingredient, OptionGroup, Product, RecipeLine } from '@rukafe/domain/types';
import { clp } from '@rukafe/domain/rules/pricing';
import { patch, post, remove, type CatalogResponse } from '../infrastructure/api';

type GroupDraft = OptionGroup;
type PromoDraft = { id?: string; name: string; price: number; active: boolean;
  items: Array<{ presentationId: string; qty: number }>; weekdays: number[] };

function RecipeEditor({ lines, ingredients, onChange }: { lines: RecipeLine[]; ingredients: Ingredient[];
  onChange: (lines: RecipeLine[]) => void }) {
  return <div className="mt-2 rounded-lg bg-page p-2"><div className="flex justify-between text-xs font-semibold"><span>Receta</span>
    <button type="button" onClick={() => onChange([...lines, { ingredientId: ingredients[0]?.id ?? '', qty: 1 }])}>+ Insumo</button></div>
    {lines.map((line, index) => <div key={index} className="mt-2 flex gap-1"><select value={line.ingredientId}
      onChange={(event) => onChange(lines.map((row, i) => i === index ? { ...row, ingredientId: event.target.value } : row))}
      className="min-w-0 flex-1 rounded border border-line bg-card p-1 text-xs"><option value="">Seleccionar</option>
      {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <input type="number" min="0.001" step="0.001" value={line.qty} onChange={(event) => onChange(lines.map((row, i) => i === index ? { ...row, qty: Number(event.target.value) } : row))}
        className="w-16 rounded border border-line bg-card p-1 text-xs" /><button type="button" onClick={() => onChange(lines.filter((_, i) => i !== index))}>×</button></div>)}</div>;
}

export function LiveExtrasEditor({ catalog, ingredients }: { catalog: CatalogResponse; ingredients: Ingredient[] }) {
  const client = useQueryClient();
  const [group, setGroup] = useState<GroupDraft | null>(null);
  const [promo, setPromo] = useState<PromoDraft | null>(null);
  const [error, setError] = useState('');
  const mutation = useMutation({ mutationFn: (work: () => Promise<unknown>) => work(),
    onSuccess: async () => { setError(''); await client.invalidateQueries({ queryKey: ['carta'] }); },
    onError: (cause) => setError(cause instanceof Error ? cause.message : String(cause)) });
  const saveGroup = () => {
    if (!group) return;
    const body = { ...group, id: group.id || undefined, options: group.options.map((option) => ({ ...option, id: option.id || undefined })) };
    mutation.mutate(async () => { if (group.id) await patch(`/adicionales/grupos/${group.id}`, body);
      else await post('/adicionales/grupos', body); setGroup(null); });
  };
  const savePromo = () => {
    if (!promo) return;
    mutation.mutate(async () => { if (promo.id) await patch(`/promociones/${promo.id}`, promo);
      else await post('/promociones', promo); setPromo(null); });
  };
  const products = catalog.products.filter((product) => !product.promo && product.active);
  const promoProducts = catalog.products.filter((product) => product.promo);
  const productName = (id: string) => {
    for (const product of products) {
      const presentation = product.presentations.find((item) => item.id === id);
      if (presentation) return `${product.name} · ${presentation.name}`;
    }
    return 'Presentación';
  };
  const editPromo = (product: Product) => setPromo({ id: product.id, name: product.name,
    price: product.presentations[0]?.prices.servir ?? 0, active: product.active,
    items: product.promo?.items.map((item) => ({ presentationId: item.presentationId, qty: item.qty })) ?? [],
    weekdays: product.promo?.weekdays ?? [] });
  const updateOption = (index: number, changes: Partial<GroupDraft['options'][number]>) => {
    setGroup((current) => current && ({ ...current, options: current.options.map((item, i) => i === index ? { ...item, ...changes } : item) }));
  };
  return <div className="mt-10 grid gap-8 lg:grid-cols-2">
    {error && <p role="alert" className="lg:col-span-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <section><div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl font-bold">Adicionales</h2>
      <button onClick={() => setGroup({ id: '', name: '', min: 0, max: 0, options: [] })} className="rounded-xl bg-forest px-3 py-2 text-sm font-semibold text-white">+ Grupo</button></div>
      <div className="space-y-2">{catalog.optionGroups.map((item) => <div key={item.id} className="flex items-center justify-between rounded-xl bg-card p-3">
        <div><strong>{item.name}</strong><span className="ml-2 text-xs text-muted">{item.options.length} opciones · {item.min} a {item.max}</span></div>
        <div className="flex gap-2"><button onClick={() => setGroup(structuredClone(item))} className="text-sm font-semibold text-forest">Editar</button>
          <button onClick={() => { if (window.confirm(`¿Quitar ${item.name}?`)) mutation.mutate(() => remove(`/adicionales/grupos/${item.id}`)); }}
            className="text-sm text-tomato">Quitar</button></div></div>)}</div></section>
    <section><div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl font-bold">Promociones</h2>
      <button onClick={() => setPromo({ name: '', price: 0, active: true, items: [], weekdays: [] })}
        className="rounded-xl bg-forest px-3 py-2 text-sm font-semibold text-white">+ Promoción</button></div>
      <div className="space-y-2">{promoProducts.map((item) => <div key={item.id} className="flex items-center justify-between rounded-xl bg-card p-3">
        <div><strong>{item.name}</strong><span className="ml-2 text-xs text-muted">{clp(item.presentations[0]?.prices.servir ?? 0)} · {item.active ? 'Activa' : 'Inactiva'}</span></div>
        <div className="flex gap-2"><button onClick={() => editPromo(item)} className="text-sm font-semibold text-forest">Editar</button>
          <button onClick={() => { if (window.confirm(`¿Desactivar ${item.name}?`)) mutation.mutate(() => remove(`/promociones/${item.id}`)); }}
            className="text-sm text-tomato">Quitar</button></div></div>)}</div></section>
    {group && <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4"><div className="mx-auto my-6 max-w-xl rounded-2xl bg-card p-6 shadow-xl">
      <h2 className="font-display text-xl font-bold">{group.id ? 'Editar' : 'Nuevo'} grupo de adicionales</h2>
      <label className="mt-4 block text-sm">Nombre<input value={group.name} onChange={(event) => setGroup({ ...group, name: event.target.value })}
        className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <div className="mt-3 grid grid-cols-2 gap-3">{(['min', 'max'] as const).map((key) => <label key={key} className="text-sm">{key === 'min' ? 'Mínimo' : 'Máximo'}
        <input type="number" min="0" step="1" value={group[key]} onChange={(event) => setGroup({ ...group, [key]: Number(event.target.value) })}
          className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>)}</div>
      <div className="mt-4 space-y-3">{group.options.map((option, index) => <div key={index} className="rounded-xl border border-line p-3">
        <div className="flex gap-2"><input value={option.name} placeholder="Nombre de la opción" onChange={(event) => updateOption(index, { name: event.target.value })}
          className="min-w-0 flex-1 rounded-lg border border-line bg-page p-2 text-sm" />
          <input type="number" min="0" step="1" value={option.price} onChange={(event) => updateOption(index, { price: Number(event.target.value) })}
            className="w-24 rounded-lg border border-line bg-page p-2 text-sm" />
          <button onClick={() => setGroup({ ...group, options: group.options.filter((_, i) => i !== index), max: Math.min(group.max, group.options.length - 1) })}>×</button></div>
        <RecipeEditor lines={option.recipe} ingredients={ingredients} onChange={(recipe) => updateOption(index, { recipe })} /></div>)}</div>
      <button onClick={() => setGroup({ ...group, options: [...group.options, { id: '', name: '', price: 0, recipe: [] }], max: group.max + 1 })}
        className="mt-3 rounded-xl border border-line px-3 py-2 text-sm">+ Opción</button>
      <div className="mt-6 flex gap-2"><button onClick={() => setGroup(null)} className="flex-1 rounded-xl border border-line p-3">Cancelar</button>
        <button disabled={mutation.isPending} onClick={saveGroup} className="flex-1 rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Guardar</button></div>
    </div></div>}
    {promo && <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4"><div className="mx-auto my-6 max-w-xl rounded-2xl bg-card p-6 shadow-xl">
      <h2 className="font-display text-xl font-bold">{promo.id ? 'Editar' : 'Nueva'} promoción</h2>
      <label className="mt-4 block text-sm">Nombre<input value={promo.name} onChange={(event) => setPromo({ ...promo, name: event.target.value })}
        className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <label className="mt-3 block text-sm">Precio (CLP)<input type="number" min="1" step="1" value={promo.price}
        onChange={(event) => setPromo({ ...promo, price: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <label className="mt-3 block text-sm"><input type="checkbox" checked={promo.active} onChange={(event) => setPromo({ ...promo, active: event.target.checked })} /> Activa</label>
      <fieldset className="mt-4"><legend className="text-sm font-semibold">Días</legend><div className="mt-2 flex flex-wrap gap-3">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((name, day) =>
        <label key={name} className="text-sm"><input type="checkbox" checked={promo.weekdays.includes(day)} onChange={(event) => setPromo({ ...promo,
          weekdays: event.target.checked ? [...promo.weekdays, day].sort() : promo.weekdays.filter((item) => item !== day) })} /> {name}</label>)}</div></fieldset>
      <div className="mt-4"><h3 className="text-sm font-semibold">Productos incluidos</h3>{promo.items.map((item, index) => <div key={index} className="mt-2 flex gap-2">
        <select value={item.presentationId} onChange={(event) => setPromo({ ...promo, items: promo.items.map((row, i) => i === index ? { ...row, presentationId: event.target.value } : row) })}
          className="min-w-0 flex-1 rounded-lg border border-line bg-page p-2 text-sm"><option value="">Seleccionar</option>{products.flatMap((product) => product.presentations.map((presentation) =>
          <option key={presentation.id} value={presentation.id}>{product.name} · {presentation.name}</option>))}</select>
        <input type="number" min="1" step="1" value={item.qty} onChange={(event) => setPromo({ ...promo, items: promo.items.map((row, i) => i === index ? { ...row, qty: Number(event.target.value) } : row) })}
          className="w-16 rounded-lg border border-line bg-page p-2 text-sm" /><button onClick={() => setPromo({ ...promo, items: promo.items.filter((_, i) => i !== index) })}>×</button></div>)}
        <button onClick={() => setPromo({ ...promo, items: [...promo.items, { presentationId: '', qty: 1 }] })} className="mt-2 rounded-xl border border-line px-3 py-2 text-sm">+ Producto</button>
        {promo.items.some((item) => item.presentationId) && <p className="mt-2 text-xs text-muted">Incluye {promo.items.filter((item) => item.presentationId).map((item) => `${item.qty} ${productName(item.presentationId)}`).join(' + ')}</p>}</div>
      <div className="mt-6 flex gap-2"><button onClick={() => setPromo(null)} className="flex-1 rounded-xl border border-line p-3">Cancelar</button>
        <button disabled={mutation.isPending} onClick={savePromo} className="flex-1 rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Guardar</button></div>
    </div></div>}
  </div>;
}
