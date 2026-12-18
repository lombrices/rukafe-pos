'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Boxes, LayoutDashboard, LogOut, ShoppingCart } from 'lucide-react';
import type { Ingredient, Mode, PaymentMethod, Product } from '@rukafe/domain/types';
import { availableToday } from '@rukafe/domain/rules/catalog';
import { clp, findOptions, itemName, itemUnitPrice, presentationsFor } from '@rukafe/domain/rules/pricing';
import { maxUnits, stockHealth } from '@rukafe/domain/rules/inventory';
import { api, getCatalog, getIngredients, getOrders, getSales, getTables, patch, post, remove,
  type ApiOrder, type DashboardSummary } from './infrastructure/api';
import { LiveCatalogEditor } from './ui/LiveCatalogEditor';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 3000 } } });
const nav = [
  { path: '/vender', label: 'Vender', icon: ShoppingCart },
  { path: '/carta', label: 'Carta', icon: BookOpen },
  { path: '/inventario', label: 'Inventario', icon: Boxes },
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

function ErrorMessage({ error }: { error: unknown }) {
  return error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error instanceof Error ? error.message : String(error)}</p> : null;
}

function useRefresh() {
  const client = useQueryClient();
  return () => Promise.all(['carta', 'mesas', 'comandas', 'inventario', 'ventas', 'dashboard'].map((key) =>
    client.invalidateQueries({ queryKey: [key] })));
}

function PageTitle({ title, detail }: { title: string; detail?: string }) {
  return <div className="mb-6"><h1 className="font-display text-3xl font-bold">{title}</h1>{detail && <p className="mt-1 text-sm text-muted">{detail}</p>}</div>;
}

function LiveLayout() {
  const pathname = usePathname();
  const router = useRouter();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<{ rol: string }>('/auth/me') });
  const [dark, setDark] = useState(false);
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); router.replace('/login'); router.refresh(); };
  const visibleNav = nav.filter((item) => item.path !== '/dashboard' || me.data?.rol === 'dueno');
  return <div className={dark ? 'rk-dark' : ''}>
    <div className="min-h-screen bg-page text-ink md:flex">
      <aside className="hidden w-56 shrink-0 bg-forest p-5 text-white md:flex md:flex-col">
        <div className="mb-10 font-display text-2xl font-bold">Ruka.fe <span className="text-sm font-normal text-forest-300">POS</span></div>
        <nav className="space-y-2">{visibleNav.map(({ path, label, icon: Icon }) =>
          <a key={path} href={path} aria-current={pathname === path ? 'page' : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-3 font-semibold ${pathname === path ? 'bg-white/20' : 'text-forest-100 hover:bg-white/10'}`}>
            <Icon size={19} />{label}</a>)}</nav>
        <div className="mt-auto space-y-3"><button onClick={() => setDark(!dark)} className="block text-sm text-forest-100">{dark ? 'Modo claro' : 'Modo oscuro'}</button>
          <button onClick={logout} className="flex items-center gap-2 text-sm text-forest-100"><LogOut size={16} /> Cerrar sesión</button></div>
      </aside>
      <main className="mx-auto w-full max-w-7xl p-4 pb-24 md:p-8">
        {pathname === '/vender' ? <SellLive /> : pathname === '/carta' ? <CatalogLive /> : pathname === '/inventario' ? <InventoryLive /> : <DashboardLive />}
      </main>
      <nav className="fixed bottom-0 inset-x-0 grid grid-cols-4 bg-forest text-white md:hidden">{visibleNav.map(({ path, label, icon: Icon }) =>
        <a key={path} href={path} className={`flex min-h-16 flex-col items-center justify-center text-xs ${pathname === path ? 'bg-white/20' : ''}`}>
          <Icon size={20} />{label}</a>)}</nav>
    </div>
  </div>;
}

function SellLive() {
  const catalog = useQuery({ queryKey: ['carta'], queryFn: getCatalog, refetchInterval: 30_000 });
  const orders = useQuery({ queryKey: ['comandas'], queryFn: getOrders, refetchInterval: 5000 });
  const tables = useQuery({ queryKey: ['mesas'], queryFn: getTables, refetchInterval: 5000 });
  const inventory = useQuery({ queryKey: ['inventario'], queryFn: getIngredients, refetchInterval: 10_000 });
  const refresh = useRefresh();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ product: Product; presentationId: string } | null>(null);
  const [optionIds, setOptionIds] = useState<string[]>([]);
  const [takeawayName, setTakeawayName] = useState('');
  const [tip, setTip] = useState(0);
  const [payment, setPayment] = useState<PaymentMethod>('tarjeta');
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState<unknown>(null);
  const action = useMutation({ mutationFn: async (run: () => Promise<unknown>) => run(), onSuccess: refresh,
    onError: setActionError });
  const active = orders.data?.find((order) => order.id === activeId) ?? null;
  const mode: Mode = active?.mode ?? 'servir';
  const today = new Date().toISOString().slice(0, 10);
  const visibleCategories = catalog.data?.categories.filter((category) => !category.hidden) ?? [];
  const category = categoryId && visibleCategories.some((item) => item.id === categoryId) ? categoryId : visibleCategories[0]?.id;
  const products = catalog.data?.products.filter((product) => product.categoryId === category && product.active &&
    availableToday(product, today) && presentationsFor(product, mode).length) ?? [];
  const itemDisplay = (order: ApiOrder, item: ApiOrder['items'][number]) => {
    const product = catalog.data?.products.find((row) => row.id === item.productId);
    const presentation = product?.presentations.find((row) => row.id === item.presentationId);
    if (!product || !presentation) return { name: 'Producto', price: 0 };
    return { name: itemName(product, presentation, findOptions(catalog.data!, item.optionIds)),
      price: itemUnitPrice(catalog.data!, item, order.mode) };
  };
  const run = (fn: () => Promise<unknown>) => { setActionError(null); setNotice(''); action.mutate(fn); };
  const open = (table: number | null) => {
    const existing = orders.data?.find((order) => order.table === table && table !== null);
    if (existing) { setActiveId(existing.id); return; }
    if (table === null && !takeawayName.trim()) { setActionError(new Error('Escribe el nombre del cliente')); return; }
    run(async () => { const result = await post<{ id: string }>('/comandas', { table, name: table === null ? takeawayName.trim() : undefined });
      setActiveId(result.id); setTakeawayName(''); });
  };
  const change = (item: ApiOrder['items'][number], delta: number) => {
    if (!active) return;
    run(() => patch(`/comandas/${active.id}/items/${item.id}`, { quantity: Math.max(0, item.qty + delta) }));
  };
  const add = () => {
    if (!active || !selected) return;
    const available = maxUnits(catalog.data!, { productId: selected.product.id,
      presentationId: selected.presentationId, optionIds }, mode,
    (inventory.data ?? []).map((item) => ({ ...item, stock: item.free ?? item.stock })));
    if (available < 1) { setActionError(new Error('No hay stock libre para este producto')); return; }
    run(() => post(`/comandas/${active.id}/items`, { productId: selected.product.id,
      presentationId: selected.presentationId, optionIds, quantity: 1 }));
    setSelected(null); setOptionIds([]);
  };
  const charge = () => {
    if (!active || !active.items.length) return;
    const key = requestKey ?? crypto.randomUUID();
    setRequestKey(key);
    run(async () => {
      await post(`/comandas/${active.id}/cobrar`, { tip, payments: [{ medio: payment, monto: active.subtotal + tip }] },
        { 'Idempotency-Key': key });
      setNotice(`Venta cobrada: ${clp(active.subtotal + tip)}`); setActiveId(null); setTip(0); setRequestKey(null);
    });
  };
  if (catalog.isPending || orders.isPending || tables.isPending || inventory.isPending) return <p>Cargando caja…</p>;
  if (catalog.error || orders.error || tables.error || inventory.error) return <ErrorMessage error={catalog.error ?? orders.error ?? tables.error ?? inventory.error} />;
  return <div><PageTitle title="Vender" detail="Comandas y cobros compartidos en Supabase" />
    <ErrorMessage error={actionError} />{notice && <p role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-green-800">{notice}</p>}
    <div className="grid gap-6 lg:grid-cols-[280px_1fr_330px]">
      <section><h2 className="mb-3 font-bold">Mesas</h2><div className="grid grid-cols-2 gap-2">
        {tables.data?.filter((table) => table.activa).map((table) => <button key={table.id} disabled={action.isPending}
          onClick={() => open(table.numero)} className={`rounded-xl border p-4 text-left ${active?.table === table.numero ? 'border-copper bg-card' : 'border-line bg-card'}`}>
          <strong>Mesa {table.numero}</strong><span className="block text-xs text-muted">{table.comandaId ? 'Ocupada' : 'Disponible'}</span></button>)}</div>
        <form className="mt-5 space-y-2" onSubmit={(event) => { event.preventDefault(); open(null); }}>
          <h2 className="font-bold">Para llevar</h2><input value={takeawayName} onChange={(event) => setTakeawayName(event.target.value)}
            placeholder="Nombre del cliente" className="w-full rounded-xl border border-line bg-card p-3" />
          <button disabled={action.isPending} className="w-full rounded-xl bg-forest p-3 font-semibold text-white">Abrir pedido</button></form>
        <h2 className="mb-2 mt-5 font-bold">Comandas abiertas</h2><div className="space-y-2">{orders.data?.map((order) =>
          <button key={order.id} onClick={() => setActiveId(order.id)} className={`w-full rounded-xl border bg-card p-3 text-left ${activeId === order.id ? 'border-copper' : 'border-line'}`}>
            {order.table ? `Mesa ${order.table}` : `Llevar: ${order.name ?? ''}`} <span className="float-right">{clp(order.subtotal)}</span></button>)}</div>
      </section>
      <section><h2 className="mb-3 font-bold">Carta</h2><div className="mb-4 flex gap-2 overflow-x-auto pb-2">{visibleCategories.map((item) =>
        <button key={item.id} onClick={() => setCategoryId(item.id)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${category === item.id ? 'bg-forest text-white' : 'bg-card'}`}>{item.name}</button>)}</div>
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
          <div className="mt-2 flex items-center gap-3"><button disabled={action.isPending} onClick={() => change(item, -1)} className="rounded-lg border border-line px-3">−</button>
            <span>{item.qty}</span><button disabled={action.isPending} onClick={() => change(item, 1)} className="rounded-lg border border-line px-3">+</button></div></div>; })}</div>
          <div className="mt-5 border-t border-line pt-4"><div className="flex justify-between"><span>Subtotal</span><strong>{clp(active.subtotal)}</strong></div>
            <label className="mt-3 block text-sm">Propina (CLP)<input type="number" min="0" step="1" value={tip} onChange={(event) => setTip(Number(event.target.value))}
              className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
            <label className="mt-3 block text-sm">Medio de pago<select value={payment} onChange={(event) => setPayment(event.target.value as PaymentMethod)}
              className="mt-1 w-full rounded-lg border border-line bg-page p-2"><option value="tarjeta">Tarjeta</option><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></label>
            <div className="mt-4 flex justify-between font-bold"><span>Total</span><span>{clp(active.subtotal + tip)}</span></div>
            <button disabled={!active.items.length || action.isPending} onClick={charge} className="mt-4 w-full rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Cobrar</button>
            <button disabled={action.isPending} onClick={() => run(async () => { await remove(`/comandas/${active.id}`); setActiveId(null); })}
              className="mt-2 w-full rounded-xl border border-line p-3 text-sm">Anular comanda</button></div></> : <p className="mt-4 text-sm text-muted">Selecciona una comanda.</p>}</section>
    </div>
    {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"><div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-xl">
      <h2 className="font-display text-xl font-bold">{selected.product.name}</h2><p className="text-sm text-muted">Elige adicionales para esta unidad.</p>
      {catalog.data?.optionGroups.filter((group) => selected.product.optionGroupIds.includes(group.id)).map((group) =>
        <fieldset key={group.id} className="mt-4"><legend className="font-semibold">{group.name} ({group.min}–{group.max})</legend>
          {group.options.map((option) => <label key={option.id} className="mt-2 flex gap-2 text-sm"><input type="checkbox" checked={optionIds.includes(option.id)}
            onChange={(event) => setOptionIds(event.target.checked ? [...optionIds, option.id] : optionIds.filter((id) => id !== option.id))} />{option.name} {option.price ? `+ ${clp(option.price)}` : ''}</label>)}</fieldset>)}
      <div className="mt-6 flex gap-2"><button onClick={() => setSelected(null)} className="flex-1 rounded-xl border border-line p-3">Cancelar</button>
        <button onClick={add} disabled={catalog.data?.optionGroups.filter((group) => selected.product.optionGroupIds.includes(group.id)).some((group) => {
          const count = optionIds.filter((id) => group.options.some((option) => option.id === id)).length;
          return count < group.min || count > group.max;
        })} className="flex-1 rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Agregar</button></div></div></div>}
  </div>;
}

function CatalogLive() {
  const catalog = useQuery({ queryKey: ['carta'], queryFn: getCatalog });
  if (catalog.isPending) return <p>Cargando carta…</p>;
  if (catalog.error) return <ErrorMessage error={catalog.error} />;
  return <div><PageTitle title="Carta" detail="Precios y recetas vigentes en Supabase" />
    <LiveCatalogEditor catalog={catalog.data} />
  </div>;
}

function InventoryLive() {
  const query = useQuery({ queryKey: ['inventario'], queryFn: getIngredients, refetchInterval: 10_000 });
  const refresh = useRefresh();
  const [selectedId, setSelectedId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [expires, setExpires] = useState('');
  const [supplier, setSupplier] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const mutation = useMutation({ mutationFn: async () => {
    if (!selectedId || Number(quantity) <= 0 || Number(unitCost) < 0) throw new Error('Completa insumo, cantidad y costo');
    return post('/compras', { supplier, items: [{ ingredientId: selectedId, quantity: Number(quantity), unitCost: Number(unitCost),
      expires: expires || undefined }] });
  }, onSuccess: async () => { await refresh(); setQuantity(''); setUnitCost(''); setExpires(''); setNotice('Compra registrada'); setError(null); }, onError: setError });
  if (query.isPending) return <p>Cargando inventario…</p>;
  if (query.error) return <ErrorMessage error={query.error} />;
  const today = new Date().toISOString().slice(0, 10);
  const sorted = [...query.data].sort((a, b) => Number(stockHealth(b, today).attention) - Number(stockHealth(a, today).attention));
  return <div><PageTitle title="Inventario" detail="Stock compartido por lote" /><ErrorMessage error={error} />{notice && <p role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-green-800">{notice}</p>}
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]"><section className="grid gap-3 sm:grid-cols-2">{sorted.map((item: Ingredient) => {
      const health = stockHealth(item, today);
      return <article key={item.id} className="rounded-2xl bg-card p-4"><div className="flex justify-between gap-2"><h2 className="font-bold">{item.name}</h2>
        {health.attention && <span className="rounded-full bg-red-50 px-2 py-1 text-xs text-red-700">Atención</span>}</div>
        <p className="mt-2 text-2xl font-bold">{item.stock.toLocaleString('es-CL')} <span className="text-sm font-normal">{item.unit}</span></p>
        <p className="text-xs text-muted">Comprometido: {(item.committed ?? 0).toLocaleString('es-CL')} · Libre: {(item.free ?? item.stock).toLocaleString('es-CL')} {item.unit}</p>
        <p className="text-xs text-muted">Mínimo: {item.minStock.toLocaleString('es-CL')} {item.unit}</p>
        {item.lots.length > 0 && <p className="mt-2 text-xs text-muted">Próximo vencimiento: {item.lots.map((lot) => lot.expires).sort()[0]}</p>}</article>;
    })}</section><form onSubmit={(event) => { event.preventDefault(); setNotice(''); mutation.mutate(); }} className="h-fit rounded-2xl bg-card p-5">
      <h2 className="font-bold">Registrar compra</h2><label className="mt-4 block text-sm">Insumo<select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} required className="mt-1 w-full rounded-lg border border-line bg-page p-2">
        <option value="">Seleccionar</option>{query.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="mt-3 block text-sm">Cantidad<input type="number" step="0.001" min="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} required className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <label className="mt-3 block text-sm">Costo unitario (CLP)<input type="number" step="0.0001" min="0" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} required className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <label className="mt-3 block text-sm">Vencimiento<input type="date" value={expires} onChange={(event) => setExpires(event.target.value)} className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <label className="mt-3 block text-sm">Proveedor<input value={supplier} onChange={(event) => setSupplier(event.target.value)} className="mt-1 w-full rounded-lg border border-line bg-page p-2" /></label>
      <button disabled={mutation.isPending} className="mt-5 w-full rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50">Guardar compra</button></form></div>
  </div>;
}

function DashboardLive() {
  const [days, setDays] = useState(1);
  const to = new Date(); to.setUTCHours(0, 0, 0, 0); to.setUTCDate(to.getUTCDate() + 1);
  const from = new Date(to); from.setUTCDate(from.getUTCDate() - days);
  const params = `?desde=${encodeURIComponent(from.toISOString())}&hasta=${encodeURIComponent(to.toISOString())}`;
  const summary = useQuery({ queryKey: ['dashboard', days, 'summary'], queryFn: () => api<DashboardSummary>(`/dashboard/resumen${params}`), refetchInterval: 30_000 });
  const products = useQuery({ queryKey: ['dashboard', days, 'products'], queryFn: () => api<Array<{ productId: string; name: string; units: number; revenue: number }>>(`/dashboard/productos${params}`), refetchInterval: 30_000 });
  const recent = useQuery({ queryKey: ['ventas'], queryFn: getSales, refetchInterval: 30_000 });
  if (summary.isPending || products.isPending || recent.isPending) return <p>Cargando dashboard…</p>;
  if (summary.error || products.error || recent.error) return <ErrorMessage error={summary.error ?? products.error ?? recent.error} />;
  const data = summary.data;
  return <div><PageTitle title="Dashboard" detail="Ventas válidas registradas en Supabase" />
    <div className="mb-5 flex gap-2">{[[1, 'Hoy'], [7, '7 días'], [28, '28 días']].map(([value, label]) => <button key={value} onClick={() => setDays(Number(value))}
      className={`rounded-full px-4 py-2 ${days === value ? 'bg-forest text-white' : 'bg-card'}`}>{label}</button>)}</div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
      ['Ventas', clp(data.revenue)], ['Tickets', String(data.tickets)], ['Ticket promedio', clp(data.avgTicket)], ['Margen', clp(data.margin)],
      ['Propinas', clp(data.tips)], ['Para llevar', `${Math.round(data.llevarShare * 100)}%`],
    ].map(([label, value]) => <div key={label} className="rounded-2xl bg-card p-5"><p className="text-sm text-muted">{label}</p><strong className="mt-2 block text-2xl">{value}</strong></div>)}</div>
    <div className="mt-6 grid gap-6 lg:grid-cols-2"><section className="rounded-2xl bg-card p-5"><h2 className="font-bold">Productos más vendidos</h2>
      <ol className="mt-3 space-y-2">{products.data.slice(0, 10).map((item) => <li key={item.productId} className="flex justify-between border-b border-line pb-2 text-sm">
        <span>{item.name}</span><span>{item.units} · {clp(item.revenue)}</span></li>)}</ol></section>
      <section className="rounded-2xl bg-card p-5"><h2 className="font-bold">Últimas ventas</h2><div className="mt-3 space-y-2">{recent.data.slice(0, 8).map((sale) =>
        <div key={sale.id} className="flex justify-between border-b border-line pb-2 text-sm"><span>{sale.label ?? sale.mode}</span><span>{clp(sale.total)}</span></div>)}</div></section></div>
  </div>;
}

export function LiveApp() { return <QueryClientProvider client={queryClient}><LiveLayout /></QueryClientProvider>; }
