'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Ingredient, Presentation, Product, RecipeLine } from '@rukafe/domain/types';
import { clp } from '@rukafe/domain/rules/pricing';
import { api, getIngredients, patch, post, remove, type CatalogResponse } from '../infrastructure/api';
import { LiveExtrasEditor } from './LiveExtrasEditor';

type Draft = Omit<Product, 'promo'>;
const blankPresentation = (): Presentation => ({ id: '', name: '', prices: {}, recipe: { servir: [] } });
const blankProduct = (categoryId: string): Draft => ({ id: '', name: '', categoryId, seasonal: false,
  active: true, presentations: [blankPresentation()], optionGroupIds: [] });

function RecipeRows({ title, lines, ingredients, onChange }: { title: string; lines: RecipeLine[];
  ingredients: Ingredient[]; onChange: (lines: RecipeLine[]) => void }) {
  return <div className="mt-3 rounded-xl bg-page p-3"><div className="flex justify-between gap-2"><h4 className="text-sm font-semibold">{title}</h4>
    <button type="button" className="text-xs font-semibold text-forest" onClick={() => onChange([...lines, { ingredientId: ingredients[0]?.id ?? '', qty: 1 }])}>+ Insumo</button></div>
    {lines.map((line, index) => <div key={index} className="mt-2 flex gap-2"><select value={line.ingredientId}
      onChange={(event) => onChange(lines.map((item, i) => i === index ? { ...item, ingredientId: event.target.value } : item))}
      className="min-w-0 flex-1 rounded-lg border border-line bg-card p-2 text-xs"><option value="">Seleccionar</option>
      {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select>
      <input type="number" min="0.001" step="0.001" value={line.qty} onChange={(event) => onChange(lines.map((item, i) => i === index ? { ...item, qty: Number(event.target.value) } : item))}
        className="w-20 rounded-lg border border-line bg-card p-2 text-xs" /><button type="button" onClick={() => onChange(lines.filter((_, i) => i !== index))} aria-label="Quitar insumo">×</button></div>)}</div>;
}

export function LiveCatalogEditor({ catalog }: { catalog: CatalogResponse }) {
  const client = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<{ rol: string }>('/auth/me') });
  const inventory = useQuery({ queryKey: ['inventario'], queryFn: getIngredients });
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const mutation = useMutation({ mutationFn: (work: () => Promise<unknown>) => work(),
    onSuccess: async () => { setError(''); await client.invalidateQueries({ queryKey: ['carta'] }); },
    onError: (cause) => setError(cause instanceof Error ? cause.message : String(cause)) });
  const owner = me.data?.rol === 'dueno';
  const categories = catalog.categories.filter((item) => item.id !== 'promociones' && !item.hidden);
  const current = categoryId && categories.some((item) => item.id === categoryId) ? categoryId : categories[0]?.id;
  const ingredients = inventory.data ?? [];
  const products = catalog.products.filter((item) => item.categoryId === current && !item.promo);
  const updatePresentation = (index: number, change: (item: Presentation) => Presentation) => {
    setDraft((previous) => previous && ({ ...previous, presentations: previous.presentations.map((item, i) => i === index ? change(item) : item) }));
  };
  const save = () => {
    if (!draft) return;
    const body = { ...draft, id: draft.id || undefined, presentations: draft.presentations.map((item) => ({ ...item, id: item.id || undefined })) };
    mutation.mutate(async () => { if (draft.id) await patch(`/carta/productos/${draft.id}`, body);
      else await post('/carta/productos', body); setDraft(null); });
  };
  return <div>
    {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="mb-5 flex flex-wrap gap-2">{categories.map((category) => <button key={category.id} onClick={() => setCategoryId(category.id)}
      className={`rounded-full px-4 py-2 ${current === category.id ? 'bg-forest text-white' : 'bg-card'}`}>{category.name}</button>)}</div>
    {owner && <div className="mb-5 flex flex-wrap gap-2"><button onClick={() => current && setDraft(blankProduct(current))} className="rounded-xl bg-forest px-4 py-2 font-semibold text-white">+ Producto</button>
      <form onSubmit={(event) => { event.preventDefault(); const name = categoryName.trim(); if (!name) return;
        mutation.mutate(async () => { await post('/carta/categorias', { name }); setCategoryName(''); }); }} className="flex gap-2">
        <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Nueva categoría" className="rounded-xl border border-line bg-card px-3" />
        <button className="rounded-xl border border-line bg-card px-3 font-semibold">Agregar</button></form>
      {current && <button onClick={() => { const name = window.prompt('Nuevo nombre de la categoría'); if (name?.trim()) mutation.mutate(() => patch(`/carta/categorias/${current}`, { name: name.trim() })); }}
        className="rounded-xl border border-line bg-card px-3">Renombrar</button>}
      {current && <button onClick={() => { if (window.confirm('¿Ocultar esta categoría de la carta?')) mutation.mutate(() => remove(`/carta/categorias/${current}`)); }}
        className="rounded-xl border border-line bg-card px-3">Ocultar categoría</button>}</div>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{products.map((product) => <article key={product.id} className="rounded-2xl bg-card p-5">
      <div className="flex justify-between gap-2"><h2 className="font-bold">{product.name}</h2>{!product.active && <span className="text-xs text-tomato">Inactivo</span>}</div>
      <div className="mt-3 space-y-2 text-sm">{product.presentations.map((presentation) => <div key={presentation.id} className="flex justify-between border-t border-line pt-2">
        <span>{presentation.name}</span><span>{Object.entries(presentation.prices).map(([mode, price]) => `${mode}: ${clp(price)}`).join(' · ')}</span></div>)}</div>
      {owner && <div className="mt-4 flex gap-2"><button onClick={() => setDraft(structuredClone(product))} className="rounded-lg border border-line px-3 py-2 text-sm">Editar</button>
        <button onClick={() => mutation.mutate(() => patch(`/carta/productos/${product.id}/activo`, { active: !product.active }))}
          className="rounded-lg border border-line px-3 py-2 text-sm">{product.active ? 'Desactivar' : 'Activar'}</button></div>}</article>)}</div>
    {owner && <LiveExtrasEditor catalog={catalog} ingredients={ingredients} />}
    {draft && <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4"><div className="mx-auto my-6 max-w-2xl rounded-2xl bg-card p-6 shadow-xl">
      <h2 className="font-display text-2xl font-bold">{draft.id ? 'Editar producto' : 'Nuevo producto'}</h2>
      <label className="mt-4 block text-sm font-semibold">Nombre<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <div className="mt-3 flex gap-5 text-sm"><label><input type="checkbox" checked={draft.seasonal} onChange={(event) => setDraft({ ...draft, seasonal: event.target.checked })} /> De temporada</label>
        <label><input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} /> Activo</label></div>
      <fieldset className="mt-4"><legend className="text-sm font-semibold">Adicionales disponibles</legend><div className="mt-2 flex flex-wrap gap-3">{catalog.optionGroups.map((group) =>
        <label key={group.id} className="text-sm"><input type="checkbox" checked={draft.optionGroupIds.includes(group.id)}
          onChange={(event) => setDraft({ ...draft, optionGroupIds: event.target.checked ? [...draft.optionGroupIds, group.id] : draft.optionGroupIds.filter((id) => id !== group.id) })} /> {group.name}</label>)}</div></fieldset>
      <div className="mt-5 space-y-4">{draft.presentations.map((presentation, index) => <div key={index} className="rounded-xl border border-line p-4">
        <div className="flex justify-between"><h3 className="font-bold">Presentación {index + 1}</h3><button onClick={() => setDraft({ ...draft, presentations: draft.presentations.filter((_, i) => i !== index) })}
          className="text-sm text-tomato">Quitar</button></div>
        <label className="mt-3 block text-sm">Nombre<input value={presentation.name} onChange={(event) => updatePresentation(index, (item) => ({ ...item, name: event.target.value }))}
          className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
        <div className="mt-3 grid grid-cols-2 gap-3">{(['servir', 'llevar'] as const).map((mode) => <label key={mode} className="text-sm">Precio {mode}
          <input type="number" min="0" step="1" value={presentation.prices[mode] ?? ''} placeholder="No disponible"
            onChange={(event) => updatePresentation(index, (item) => ({ ...item, prices: { ...item.prices,
              [mode]: event.target.value === '' ? undefined : Number(event.target.value) } }))}
            className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>)}</div>
        <RecipeRows title="Receta para servir" lines={presentation.recipe.servir} ingredients={ingredients}
          onChange={(lines) => updatePresentation(index, (item) => ({ ...item, recipe: { ...item.recipe, servir: lines } }))} />
        <label className="mt-3 block text-sm"><input type="checkbox" checked={presentation.recipe.llevar !== undefined}
          onChange={(event) => updatePresentation(index, (item) => ({ ...item, recipe: { ...item.recipe,
            llevar: event.target.checked ? [...item.recipe.servir] : undefined } }))} /> Receta distinta para llevar</label>
        {presentation.recipe.llevar !== undefined && <RecipeRows title="Receta para llevar" lines={presentation.recipe.llevar} ingredients={ingredients}
          onChange={(lines) => updatePresentation(index, (item) => ({ ...item, recipe: { ...item.recipe, llevar: lines } }))} />}</div>)}</div>
      <button onClick={() => setDraft({ ...draft, presentations: [...draft.presentations, blankPresentation()] })} className="mt-3 rounded-xl border border-line px-4 py-2 text-sm">+ Presentación</button>
      <div className="mt-6 flex gap-2"><button onClick={() => setDraft(null)} className="flex-1 rounded-xl border border-line p-3">Cancelar</button>
        <button disabled={mutation.isPending} onClick={save} className="flex-1 rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Guardar</button></div>
    </div></div>}
  </div>;
}
