import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, History, PackageMinus, PackagePlus, Pencil, Plus, Repeat, Search, Timer, Trash2, TriangleAlert } from 'lucide-react';
import type { MovementType } from '@rukafe/domain/api';
import type { Unit } from '@rukafe/domain/types';
import { getCatalog, getMovements } from '../../infrastructure/api';
import { useInventory } from '../../application/hooks/useInventory';
import { addDays, daysBetween, fmtDay, parseYmd, ymd } from '@rukafe/domain/rules/dates';
import { ingredientUsage } from '@rukafe/domain/rules/catalog';
import { EXPIRY_WARNING_DAYS, fmtQty } from '@rukafe/domain/rules/inventory';
import { clp } from '@rukafe/domain/rules/pricing';
import { cx, ErrorBanner, GhostButton, LoadState, PrimaryButton, ScreenHeader, Segmented, Sheet, Spinner, Switch, useBusy } from '../components/ui';

type Item = ReturnType<typeof useInventory>['items'][number];

const whenText = (days: number, expires: string) =>
  days < 0 ? 'ya venció' : days === 0 ? 'vence hoy' : days === 1 ? 'vence mañana' : `vence el ${fmtDay(expires)}`;

/** Problema escrito en palabras, para la zona "Necesita atención". */
const problems = (it: Item) => {
  const out: { tone: 'bad' | 'warn'; text: string }[] = [];
  if (it.low) out.push({ tone: 'bad', text: `Quedan ${fmtQty(it.stock, it.unit)}, bajo el mínimo de ${fmtQty(it.minStock, it.unit)}` });
  if (it.expiring && it.expiry) {
    const v = whenText(it.expiry.days, it.expiry.expires);
    out.push({ tone: 'warn', text: `${fmtQty(it.expiry.qty, it.unit)} ${v.startsWith('vence') ? v.replace('vence', 'vencen') : v}` });
  }
  return out;
};

export function InventoryScreen() {
  const inv = useInventory();
  const [buying, setBuying] = useState<Item | null>(null);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [detail, setDetail] = useState<Item | null>(null);
  const [creating, setCreating] = useState(false);
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const okShown = inv.ok.filter((it) => !q || norm(it.name).includes(norm(q)));
  if (inv.loading || inv.loadError) return <LoadState loading={inv.loading} error={inv.loadError} />;
  const onDetail = inv.isOwner ? setDetail : undefined;
  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 pt-4 pb-28 sm:pb-8">
      <ScreenHeader
        title="Inventario"
        subtitle="Cada venta descuenta los insumos según la receta de la carta."
        actions={<>
          <GhostButton onClick={() => setAdjusting(true)}><PackageMinus size={20} /> Merma o ajuste</GhostButton>
          {inv.isOwner && <GhostButton onClick={() => setCreating(true)}><Plus size={20} /> Nuevo insumo</GhostButton>}
          <PrimaryButton onClick={() => setPicking(true)}><PackagePlus size={20} /> Registrar compra</PrimaryButton>
        </>}
      />
      <ErrorBanner message={inv.error} onClose={inv.dismissError} />

      <section aria-labelledby="atencion">
        <h2 id="atencion" className="font-display text-xl font-semibold mb-2 flex items-center gap-2">
          {inv.attention.length > 0 ? <TriangleAlert size={20} className="text-tomato" /> : <CheckCircle2 size={20} className="text-moss" />}
          Necesita atención
          {inv.attention.length > 0 && <span className="text-muted font-normal text-base">· {inv.attention.length}</span>}
        </h2>
        {inv.attention.length === 0 ? (
          <p className="rounded-2xl bg-moss-soft text-moss px-4 py-3 font-semibold">Nada urgente. Nada está bajo el mínimo y nada vence en los próximos días.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {inv.attention.map((it) => <UrgentCard key={it.id + (it.justChanged ? '-' + it.stock : '')} it={it} onBuy={setBuying} onDetail={onDetail} today={inv.today} />)}
          </div>
        )}
      </section>

      <section aria-labelledby="bien" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <h2 id="bien" className="font-display text-xl font-semibold">Insumos <span className="text-muted font-normal text-base">· {inv.ok.length}</span></h2>
          <label className="relative w-full sm:w-64">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input aria-label="Buscar insumo" placeholder="Buscar insumo" value={q} onChange={(e) => setQ(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-line bg-card pl-9 pr-3" />
          </label>
        </div>
        <ul className="rounded-2xl bg-card border border-line/70 overflow-hidden divide-y divide-line">
          {okShown.length === 0 && <li className="p-4 text-muted text-sm">No hay insumos con ese nombre.</li>}
          {okShown.map((it) => <OkRow key={it.id + (it.justChanged ? '-' + it.stock : '')} it={it} onBuy={setBuying} onDetail={onDetail} today={inv.today} />)}
        </ul>
        <p className="mt-2 text-[12px] text-muted">La barra compara lo que queda con la última compra (llena = recién comprado). La marca es el mínimo de alerta; en rojo, está bajo el mínimo.</p>
      </section>

      <PickSheet open={picking} items={inv.items} onClose={() => setPicking(false)} onPick={(it) => { setPicking(false); setBuying(it); }} />
      <PurchaseSheet item={buying} today={inv.today} onClose={() => setBuying(null)} onSave={inv.purchase} />
      {adjusting && <AdjustSheet items={inv.items} onClose={() => setAdjusting(false)} onSave={inv.adjust} />}
      {creating && <IngredientSheet onClose={() => setCreating(false)} onCreate={inv.createIngredient} />}
      {detail && <IngredientSheet item={detail} onClose={() => setDetail(null)} onUpdate={inv.updateIngredient} onDelete={inv.deleteIngredient} />}
    </div>
  );
}

/** Lo que queda frente a la última compra, con la marca del mínimo. Rojo si está bajo el mínimo. */
function StockBar({ it }: { it: Item }) {
  return (
    <div className="relative h-2.5 rounded-full bg-sunk" role="meter" aria-label={`Stock de ${it.name}`}
      aria-valuenow={it.stock} aria-valuemin={0} aria-valuemax={Math.max(it.lastPurchase.qty, it.stock)}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', it.low ? 'bg-tomato' : 'bg-moss')} style={{ width: `${Math.max(2, Math.min(100, it.level * 100))}%` }} />
      <span className="absolute -top-1 -bottom-1 w-0.5 rounded bg-ink/50" style={{ left: `${Math.min(100, it.minLevel * 100)}%` }} aria-hidden />
    </div>
  );
}

/** Solo el dueño: abre la ficha para editar nombre, mínimo y perecible, ver movimientos o eliminarlo. */
function EditButton({ it, onDetail }: { it: Item; onDetail?: (it: Item) => void }) {
  if (!onDetail) return null;
  return (
    <button onClick={() => onDetail(it)} aria-label={`Editar ${it.name}`}
      className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl text-sm font-semibold text-muted hover:bg-sunk hover:text-forest whitespace-nowrap">
      <Pencil size={16} className="shrink-0" /> Editar insumo
    </button>
  );
}

type RowProps = { it: Item; today: string; onBuy: (it: Item) => void; onDetail?: (it: Item) => void };

const shortDay = (d: Date) => d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });

/** Botón chico que abre los lotes con vencimiento del insumo. */
function LotToggle({ it, open, onToggle }: { it: Item; open: boolean; onToggle: () => void }) {
  if (it.lots.length === 0) return null;
  return (
    <button onClick={onToggle} aria-expanded={open} aria-controls={`lotes-${it.id}`}
      className="inline-flex items-center gap-0.5 min-h-[28px] px-1.5 rounded-lg text-[12px] font-normal text-muted hover:text-forest hover:bg-sunk">
      {it.lots.length === 1 ? '1 lote' : `${it.lots.length} lotes`}
      <ChevronDown size={14} className={cx('transition-transform', open && 'rotate-180')} />
    </button>
  );
}

/** Lista chica de lotes en orden FIFO (el que vence antes, primero): fecha de compra, vencimiento y lo que queda. */
function LotList({ it, today }: { it: Item; today: string }) {
  return (
    <ul id={`lotes-${it.id}`} className="col-span-full max-w-md rounded-xl bg-sunk/60 px-3 py-1 text-[13px] tnum divide-y divide-line/70">
      {it.lots.map((lot, i) => {
        const days = daysBetween(today, lot.expires);
        return (
          <li key={lot.id ?? i} className="grid grid-cols-[1fr_1fr_auto] gap-x-3 py-1">
            <span className="text-muted">Compra {lot.receivedAt ? shortDay(new Date(lot.receivedAt)) : '—'}</span>
            <span className={cx(days < 0 ? 'text-tomato font-semibold' : days <= EXPIRY_WARNING_DAYS ? 'text-honey font-semibold' : 'text-muted')}>
              {days < 0 ? 'Venció' : 'Vence'} {shortDay(parseYmd(lot.expires))}
            </span>
            <span className="text-right font-semibold">{fmtQty(lot.qty, it.unit)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function UrgentCard({ it, today, onBuy, onDetail }: RowProps) {
  const [showLots, setShowLots] = useState(false);
  return (
    <article className={cx('rounded-2xl bg-card border-2 p-4 flex flex-col gap-3', it.low ? 'border-tomato/40' : 'border-honey/40', it.justChanged && 'flash')}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold leading-tight">{it.name}</h3>
        <span className="flex items-center gap-1 text-sm text-muted tnum shrink-0">{fmtQty(it.stock, it.unit)}<EditButton it={it} onDetail={onDetail} /></span>
      </div>
      <ul className="space-y-1">
        {problems(it).map((p) => (
          <li key={p.text} className={cx('flex items-start gap-1.5 font-semibold', p.tone === 'bad' ? 'text-tomato' : 'text-honey')}>
            {p.tone === 'bad' ? <TriangleAlert size={18} className="mt-0.5 shrink-0" /> : <Timer size={18} className="mt-0.5 shrink-0" />} {p.text}
          </li>
        ))}
      </ul>
      {it.lots.length > 0 && (
        <div className="-mt-1 space-y-1">
          <LotToggle it={it} open={showLots} onToggle={() => setShowLots((v) => !v)} />
          {showLots && <LotList it={it} today={today} />}
        </div>
      )}
      <div>
        <div className="mb-1 text-sm text-muted tnum">Mínimo de alerta: {fmtQty(it.minStock, it.unit)}</div>
        <StockBar it={it} />
      </div>
      {/* Stock bajo → comprar es la acción principal. Si solo vence un lote, comprar es secundario. */}
      <button onClick={() => onBuy(it)} className={cx('mt-auto min-h-[48px] rounded-xl font-semibold flex items-center justify-center gap-2',
        it.low ? 'bg-forest text-white hover:bg-forest-800' : 'border border-line hover:bg-sunk')}>
        <PackagePlus size={18} /> Registrar compra
      </button>
    </article>
  );
}

function OkRow({ it, today, onBuy, onDetail }: RowProps) {
  const [showLots, setShowLots] = useState(false);
  return (
    <li className={cx('px-4 py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.4fr)_90px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1', it.justChanged && 'flash')}>
      <span className="flex flex-wrap items-center gap-x-1 min-w-0">
        {onDetail ? (
          <button onClick={() => onDetail(it)} className="text-left font-semibold leading-tight hover:underline" title="Editar">{it.name}</button>
        ) : <span className="font-semibold leading-tight">{it.name}</span>}
        <LotToggle it={it} open={showLots} onToggle={() => setShowLots((v) => !v)} />
      </span>
      <span className="text-sm tnum text-right">{fmtQty(it.stock, it.unit)}</span>
      <span className="col-span-2 sm:col-span-1 row-start-2 sm:row-start-auto flex items-center gap-2 text-[13px] text-muted tnum">
        <span className="w-28 shrink-0"><StockBar it={it} /></span>
        mín. {fmtQty(it.minStock, it.unit)}
      </span>
      <span className="col-span-2 sm:col-span-1 flex items-center justify-end -mr-3 sm:mr-0">
        <EditButton it={it} onDetail={onDetail} />
        <button onClick={() => onBuy(it)} aria-label={`Generar compra de ${it.name}`}
          className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl text-sm font-semibold text-forest hover:bg-sunk whitespace-nowrap">
          <PackagePlus size={18} className="shrink-0" /> Generar compra
        </button>
      </span>
      {showLots && <LotList it={it} today={today} />}
    </li>
  );
}

/** Elegir el insumo antes de registrar la compra (botón general de arriba). */
function PickSheet({ open, items, onClose, onPick }: { open: boolean; items: Item[]; onClose: () => void; onPick: (it: Item) => void }) {
  const [q, setQ] = useState('');
  const shown = items.filter((it) => it.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet open={open} onClose={onClose} title="¿Qué compraste?">
      <input autoFocus aria-label="Buscar insumo" placeholder="Buscar insumo" value={q} onChange={(e) => setQ(e.target.value)}
        className="w-full min-h-[48px] rounded-xl border border-line bg-page px-3 mb-3" />
      <ul className="divide-y divide-line">
        {shown.map((it) => (
          <li key={it.id}>
            <button onClick={() => onPick(it)} className="w-full min-h-[52px] flex items-center justify-between gap-3 text-left px-1 hover:bg-sunk rounded-lg">
              <span className="font-semibold">{it.name}</span>
              <span className="text-sm text-muted tnum">{fmtQty(it.stock, it.unit)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function PurchaseSheet({ item, today, onClose, onSave }: {
  item: Item | null;
  today: string;
  onClose: () => void;
  onSave: ReturnType<typeof useInventory>['purchase'];
}) {
  return item ? <PurchaseForm key={item.id} item={item} today={today} onClose={onClose} onSave={onSave} /> : null;
}

function PurchaseForm({ item, today, onClose, onSave }: {
  item: Item;
  today: string;
  onClose: () => void;
  onSave: ReturnType<typeof useInventory>['purchase'];
}) {
  const [qty, setQty] = useState(String(item.lastPurchase.qty));
  const [cost, setCost] = useState(String(Math.round(item.lastPurchase.unitCost * (item.unit === 'u' ? 1 : 1000))));
  const [expires, setExpires] = useState(ymd(addDays(parseYmd(today), 7)));
  const per = item.unit === 'u' ? 'unidad' : item.unit === 'g' ? 'kg' : 'litro';
  const factor = item.unit === 'u' ? 1 : 1000;
  const q = Number(qty) || 0;
  const step = item.unit === 'u' ? 10 : item.unit === 'g' ? 250 : 1000;
  const save = () => {
    onSave({ ingredientId: item.id, qty: q, unitCost: (Number(cost) || 0) / factor, expires: item.perishable ? expires : undefined });
    onClose();
  };
  /** Un toque: misma cantidad y precio que la última vez. */
  const repeat = () => {
    onSave({ ingredientId: item.id, qty: item.lastPurchase.qty, unitCost: item.lastPurchase.unitCost, expires: item.perishable ? expires : undefined });
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Compra de ${item.name.toLowerCase()}`}
      footer={<GhostButton className="w-full min-h-[52px]" disabled={q <= 0} onClick={save}>Guardar con estos valores</GhostButton>}
    >
      <div className="space-y-4">
        <button
          onClick={repeat}
          className="w-full rounded-2xl bg-copper hover:bg-copper-600 text-white p-4 flex items-center gap-3 text-left min-h-[72px]"
        >
          <Repeat className="shrink-0" size={26} />
          <span>
            <span className="block text-lg font-bold">Repetir última compra</span>
            <span className="text-sm text-white/85 tnum">
              {fmtQty(item.lastPurchase.qty, item.unit)} a {clp(item.lastPurchase.unitCost * factor)} el {per}
              {item.perishable && `, vence ${fmtDay(expires)}`}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-3 text-[13px] text-muted"><span className="h-px flex-1 bg-line" />o ajusta<span className="h-px flex-1 bg-line" /></div>

        <label className="block">
          <span className="text-sm font-semibold">Cantidad ({item.unit === 'u' ? 'unidades' : item.unit})</span>
          <div className="mt-1 flex items-center gap-2">
            <button className="h-12 w-12 rounded-xl bg-sunk font-bold text-xl" onClick={() => setQty(String(Math.max(0, q - step)))} aria-label="Menos">−</button>
            <input id="compra-cantidad" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))}
              className="flex-1 min-h-[48px] rounded-xl border border-line bg-page px-3 text-center font-semibold" />
            <button className="h-12 w-12 rounded-xl bg-sunk font-bold text-xl" onClick={() => setQty(String(q + step))} aria-label="Más">+</button>
          </div>
          <span className="text-[13px] text-muted">{fmtQty(q, item.unit)}</span>
        </label>

        <label className="block">
          <span className="text-sm font-semibold">Precio por {per}</span>
          <input id="compra-precio" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))}
            className="mt-1 w-full min-h-[48px] rounded-xl border border-line bg-page px-3" />
        </label>

        {item.perishable && (
          <label className="block">
            <span className="text-sm font-semibold">Fecha de vencimiento</span>
            <input id="compra-vence" type="date" value={expires} min={today} onChange={(e) => setExpires(e.target.value)}
              className="mt-1 w-full min-h-[48px] rounded-xl border border-line bg-page px-3" />
            <span className="text-[13px] text-muted">Solo se pide para perecibles, una vez por compra.</span>
          </label>
        )}
      </div>
    </Sheet>
  );
}

const inputCls = 'mt-1 w-full min-h-[48px] rounded-xl border border-line bg-page px-3';
const MOVE_LABEL: Record<MovementType, string> = { compra: 'Compra', venta: 'Venta', ajuste: 'Ajuste', merma: 'Merma', anulacion: 'Anulación' };

/** Merma (sale stock: se cortó la leche, se cayó) o ajuste de conteo (entra stock), siempre con motivo. */
function AdjustSheet({ items, onClose, onSave }: {
  items: Item[];
  onClose: () => void;
  onSave: ReturnType<typeof useInventory>['adjust'];
}) {
  const [ingredientId, setIngredientId] = useState(items[0]?.id ?? '');
  const [kind, setKind] = useState<'merma' | 'ajuste'>('merma');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const item = items.find((i) => i.id === ingredientId);
  const q = Number(qty.replace(',', '.')) || 0;
  const tooMuch = kind === 'merma' && !!item && q > item.stock;
  const valid = !!item && q > 0 && !tooMuch && reason.trim().length > 0;
  const [saving, run] = useBusy();
  const save = () => run(async () => {
    if (await onSave({ ingredientId, quantity: kind === 'merma' ? -q : q, reason: reason.trim() })) onClose();
  });
  return (
    <Sheet open onClose={onClose} title="Merma o ajuste"
      footer={<PrimaryButton className="w-full" disabled={!valid} loading={saving} loadingText="Guardando…" onClick={save}>Guardar {kind}</PrimaryButton>}>
      <div className="space-y-4">
        <Segmented<'merma' | 'ajuste'> value={kind} onChange={setKind}
          options={[{ value: 'merma', label: 'Merma (sale)' }, { value: 'ajuste', label: 'Ajuste (entra)' }]} />
        <label className="block">
          <span className="text-sm font-semibold">Insumo</span>
          <select value={ingredientId} onChange={(e) => setIngredientId(e.target.value)} className={inputCls}>
            {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Cantidad ({item?.unit === 'u' ? 'unidades' : item?.unit})</span>
          <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d.,]/g, ''))} className={inputCls} />
          {item && <span className={cx('text-[13px]', tooMuch ? 'text-tomato font-semibold' : 'text-muted')}>Hay {fmtQty(item.stock, item.unit)}{tooMuch ? ': la merma no puede ser mayor' : ''}</span>}
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Motivo</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls}
            placeholder={kind === 'merma' ? 'Leche cortada, se cayó una torta…' : 'Conteo del cierre, devolución…'} />
        </label>
      </div>
    </Sheet>
  );
}

/** Crear un insumo nuevo o, para uno existente, editar nombre, mínimo y perecible, ver sus movimientos o eliminarlo. */
function IngredientSheet({ item, onClose, onCreate, onUpdate, onDelete }: {
  item?: Item;
  onClose: () => void;
  onCreate?: ReturnType<typeof useInventory>['createIngredient'];
  onUpdate?: ReturnType<typeof useInventory>['updateIngredient'];
  onDelete?: ReturnType<typeof useInventory>['deleteIngredient'];
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState<Unit>(item?.unit ?? 'g');
  const [minStock, setMinStock] = useState(String(item?.minStock ?? ''));
  const [perishable, setPerishable] = useState(item?.perishable ?? false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const valid = name.trim().length > 0 && Number(minStock) >= 0 && minStock !== '';
  const [saving, run] = useBusy();
  const save = () => run(async () => {
    const body = { name: name.trim(), minStock: Number(minStock), perishable };
    const ok = item ? await onUpdate?.(item.id, body) : await onCreate?.({ ...body, unit });
    if (ok) onClose();
  });
  if (item && onDelete && confirmDelete) {
    return <DeleteIngredientSheet item={item} onCancel={() => setConfirmDelete(false)}
      deleting={saving} onConfirm={() => run(async () => { if (await onDelete(item.id)) onClose(); })} />;
  }
  return (
    <Sheet open onClose={onClose} title={item ? `Editar ${item.name}` : 'Nuevo insumo'}
      footer={
        <div className="flex gap-2">
          {item && onDelete && (
            <button onClick={() => setConfirmDelete(true)} className="h-[52px] shrink-0 px-4 flex items-center gap-2 rounded-2xl border border-line text-tomato font-semibold hover:bg-tomato-soft">
              <Trash2 size={20} /> Eliminar insumo
            </button>
          )}
          <PrimaryButton className="flex-1" disabled={!valid} loading={saving} loadingText="Guardando…" onClick={save}>{item ? 'Guardar cambios' : 'Crear insumo'}</PrimaryButton>
        </div>
      }>
      <div className="space-y-4">
        <label className="block">
          <span className="text-sm font-semibold">Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </label>
        {item && (
          <p className="text-sm text-muted">Se mide en {item.unit === 'u' ? 'unidades' : item.unit === 'g' ? 'gramos' : 'mililitros'}. La unidad no se cambia porque las compras y recetas ya están en ella.</p>
        )}
        {!item && (
          <div>
            <span className="text-sm font-semibold">Unidad</span>
            <div className="mt-1"><Segmented<Unit> value={unit} onChange={setUnit}
              options={[{ value: 'g', label: 'Gramos' }, { value: 'ml', label: 'Mililitros' }, { value: 'u', label: 'Unidades' }]} /></div>
          </div>
        )}
        <label className="block">
          <span className="text-sm font-semibold">Mínimo de alerta ({item?.unit ?? unit})</span>
          <input inputMode="decimal" value={minStock} onChange={(e) => setMinStock(e.target.value.replace(/[^\d.]/g, ''))} className={inputCls} />
        </label>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold">Perecible (pide vencimiento al comprar)</span>
          <Switch id="insumo-perecible" label="Perecible" checked={perishable} onChange={setPerishable} />
        </div>
        {item && <Movements item={item} />}
      </div>
    </Sheet>
  );
}

/** Confirmación antes de eliminar: avisa qué recetas lo usan y cuánto stock queda. */
function DeleteIngredientSheet({ item, onCancel, onConfirm, deleting }: { item: Item; onCancel: () => void; onConfirm: () => void; deleting?: boolean }) {
  const catalog = useQuery({ queryKey: ['carta'], queryFn: getCatalog });
  const usage = catalog.data ? ingredientUsage(catalog.data, item.id) : null;
  const used = usage ? [...usage.products, ...usage.options.map((o) => `${o} (adicional)`)] : [];
  return (
    <Sheet open onClose={onCancel} title={`¿Eliminar ${item.name}?`}
      footer={
        <div className="flex gap-2">
          <GhostButton className="flex-1 min-h-[52px]" onClick={onCancel}>Cancelar</GhostButton>
          <button disabled={!usage || deleting} aria-busy={deleting || undefined} onClick={onConfirm}
            className="flex-1 min-h-[52px] rounded-2xl bg-tomato text-white font-bold hover:bg-tomato-600 disabled:opacity-50 flex items-center justify-center gap-2">
            {deleting ? <><Spinner size={18} /> Eliminando…</> : 'Eliminar'}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <p>Deja de aparecer en Inventario, en las compras y en las recetas. Las compras, movimientos y ventas pasadas no cambian.</p>
        {item.stock > 0 && <p className="text-muted">Todavía quedan {fmtQty(item.stock, item.unit)}; ya no se van a contar.</p>}
        {catalog.isPending && <p className="text-sm text-muted flex items-center gap-2"><Spinner size={16} /> Revisando las recetas…</p>}
        {catalog.error && <p className="text-sm text-tomato">No se pudieron revisar las recetas. Cierra e inténtalo de nuevo.</p>}
        {used.length > 0 && (
          <div className="rounded-xl bg-tomato-soft text-tomato p-3">
            <p className="font-semibold">Está en la receta de {used.length === 1 ? 'este producto' : `estos ${used.length} productos`} y se quitará de {used.length === 1 ? 'ella' : 'ellas'}:</p>
            <ul className="mt-1 list-disc pl-5 text-sm">{used.map((name) => <li key={name}>{name}</li>)}</ul>
          </div>
        )}
        {usage && used.length === 0 && <p className="text-sm text-muted">No está en ninguna receta.</p>}
      </div>
    </Sheet>
  );
}

function Movements({ item }: { item: Item }) {
  const query = useQuery({ queryKey: ['inventario', 'movimientos', item.id], queryFn: () => getMovements(item.id) });
  return (
    <div>
      <div className="text-sm font-semibold mb-2 flex items-center gap-1.5"><History size={16} /> Últimos movimientos</div>
      {query.isPending && <p className="text-sm text-muted flex items-center gap-2 mb-2"><Spinner size={16} /> Cargando movimientos…</p>}
      {query.data?.length === 0 && <p className="text-sm text-muted">Sin movimientos todavía.</p>}
      <ul className="divide-y divide-line rounded-xl bg-sunk px-3">
        {query.data?.slice(0, 30).map((m) => (
          <li key={m.id} className="py-2 flex items-center justify-between gap-3 text-sm tnum">
            <span className="text-muted w-24 shrink-0">{new Date(m.at).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            <span className="flex-1">{MOVE_LABEL[m.type]}{m.reason ? ` · ${m.reason}` : ''}</span>
            <span className={cx('font-semibold', m.qty < 0 ? 'text-tomato' : 'text-moss')}>{m.qty > 0 ? '+' : '−'}{fmtQty(Math.abs(m.qty), item.unit)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
