import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Banknote, Boxes, Cake, CakeSlice, Check, Clock, Coffee, CreditCard, CupSoda, IceCreamCone,
  LayoutDashboard, LayoutGrid, Leaf, Percent, Minus, PackageCheck, PanelLeftClose, PanelLeftOpen, Pizza, Plus, Receipt,
  ShoppingBag, Smartphone, Sparkles, Trash2, TriangleAlert, Users, Utensils, X,
} from 'lucide-react';
import type { DocumentType, Guests, OpenOrder, PaymentMethod, Product } from '@rukafe/domain/types';
import { usePOS } from '../../application/hooks/usePOS';
import { useTables } from '../../application/hooks/useTables';
import { clp, findOptions, findPresentation, itemKey, itemName } from '@rukafe/domain/rules/pricing';
import { fmtQty } from '@rukafe/domain/rules/inventory';
import { PROMO_CATEGORY_ID, promoContents, slug } from '@rukafe/domain/rules/catalog';
import { minutesOpen, orderUnits } from '@rukafe/domain/rules/orders';
import { TIP_PRESETS } from '@rukafe/domain/rules/tips';
import { cx, ErrorBanner, GhostButton, PrimaryButton, Sheet, LoadState } from '../components/ui';

/** Ícono por categoría de la carta base; las categorías nuevas usan uno genérico. */
const CAT_ICON: Record<string, typeof Coffee> = {
  [PROMO_CATEGORY_ID]: Percent, calientes: Coffee, te: Leaf, frias: CupSoda, helados: IceCreamCone, pasteleria: CakeSlice, tortas: Cake, panes: Pizza,
};
/** En la base las categorías tienen UUID: el ícono se reconoce por el nombre (Calientes, Té e infusiones…). */
const categoryIcon = (c: { id: string; name: string }) => CAT_ICON[c.id] ?? CAT_ICON[slug(c.name).split('-')[0]];

const PAY: { value: PaymentMethod; label: string; icon: typeof Coffee }[] = [
  { value: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
  { value: 'efectivo', label: 'Efectivo', icon: Banknote },
  { value: 'transferencia', label: 'Transferencia', icon: Smartphone },
];

const DOCUMENTS: { value: DocumentType; label: string }[] = [
  { value: 'boleta', label: 'Boleta' },
  { value: 'factura', label: 'Factura' },
];

type POS = ReturnType<typeof usePOS> & { leaving?: string[]; flashed?: Record<string, number> };

const LEAVE_MS = 450;

/**
 * Cuando una línea de la comanda llega a 0, primero se tiñe de rojo y se desliza a la izquierda,
 * y recién al terminar la animación se quita de la comanda.
 */
function useAnimatedRemoval(pos: POS): POS {
  const [leaving, setLeaving] = useState<string[]>([]);
  /** Contador por línea: cada vez que se quita una unidad sin vaciarla, la línea parpadea en rojo. */
  const [flashed, setFlashed] = useState<Record<string, number>>({});
  const change: POS['change'] = (productId, presentationId, delta, optionIds) => {
    const key = itemKey(productId, presentationId, optionIds);
    const item = pos.active?.items.find((i) => i.key === key);
    if (delta < 0 && item && item.qty + delta <= 0) {
      if (leaving.includes(key)) return;
      setLeaving((l) => [...l, key]);
      window.setTimeout(() => {
        pos.change(productId, presentationId, delta, optionIds);
        setLeaving((l) => l.filter((k) => k !== key));
      }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : LEAVE_MS);
      return;
    }
    if (delta < 0 && item) setFlashed((f) => ({ ...f, [key]: (f[key] ?? 0) + 1 }));
    pos.change(productId, presentationId, delta, optionIds);
  };
  return { ...pos, change, leaving, flashed };
}

const since = (o: OpenOrder) => {
  const m = minutesOpen(o, new Date());
  return m < 1 ? 'recién abierta' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h ${m % 60} min`;
};

export function SellScreen({ go }: { go: (s: 'inventario' | 'dashboard') => void }) {
  const pos = usePOS();
  const [confirm, setConfirm] = useState<number | null>(null);
  const [guests, setGuests] = useState<Guests>(NEW_TABLE_GUESTS);
  /** Una mesa con comanda se abre directo; una libre pide confirmación con adultos y niños. */
  const tapTable = (n: number) => {
    if (pos.tables.find((t) => t.n === n)?.order) return pos.open(n);
    setGuests(NEW_TABLE_GUESTS);
    setConfirm(n);
  };
  if (pos.loading || pos.loadError) return <LoadState loading={pos.loading} error={pos.loadError} />;
  return (
    <>
      {pos.active ? <OrderView pos={pos} tapTable={tapTable} /> : <TablesView pos={pos} tapTable={tapTable} />}
      <Sheet
        open={confirm != null}
        onClose={() => setConfirm(null)}
        title={`¿Abrir la mesa ${confirm ?? ''}?`}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setConfirm(null)}>Cancelar</GhostButton>
            <PrimaryButton onClick={() => { if (confirm != null) pos.open(confirm, { guests }); setConfirm(null); }}>
              <Check size={20} /> Abrir mesa
            </PrimaryButton>
          </div>
        }
      >
        <p className="pb-4 text-muted">Se abrirá una comanda nueva. Queda abierta hasta que el cliente pague.</p>
        <div className="divide-y divide-line">
          <Counter label="Adultos" value={guests.adults} min={1} onChange={(adults) => setGuests((g) => ({ ...g, adults }))} />
          <Counter label="Niños" value={guests.children} min={0} onChange={(children) => setGuests((g) => ({ ...g, children }))} />
        </div>
      </Sheet>
      <ShortageSheet pos={pos} />
      <ResultSheet pos={pos} go={go} />
    </>
  );
}

/** Aviso cuando la API dice que no alcanza el stock: se puede cancelar o agregar igual. */
function ShortageSheet({ pos }: { pos: POS }) {
  return (
    <Sheet
      open={pos.shortage != null}
      onClose={pos.dismissShortage}
      title="No alcanza el stock"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <GhostButton className="min-h-[52px]" onClick={pos.dismissShortage}>Cancelar</GhostButton>
          <PrimaryButton onClick={pos.confirmShortage}><Plus size={20} /> Agregar igual</PrimaryButton>
        </div>
      }
    >
      <p className="pb-2 text-muted">{pos.shortage?.text}. ¿Quieres agregarlo a la comanda de todos modos?</p>
    </Sheet>
  );
}

const MAX_GUESTS = 99;
/** Valores al abrir una mesa libre; la API exige al menos un adulto. */
const NEW_TABLE_GUESTS: Guests = { adults: 1, children: 0 };

/** Contador numérico con − y + (adultos, niños). */
function Counter({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.min(MAX_GUESTS, Math.max(min, n)));
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="text-lg font-semibold">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => set(value - 1)} disabled={value <= min} className="h-12 w-12 grid place-items-center rounded-xl border border-line hover:bg-sunk disabled:opacity-40" aria-label={`${label}: uno menos`}>
          <Minus size={20} />
        </button>
        <span className="w-10 text-center text-2xl font-bold tnum" aria-live="polite" aria-label={`${value} ${label.toLowerCase()}`}>{value}</span>
        <button type="button" onClick={() => set(value + 1)} disabled={value >= MAX_GUESTS} className="h-12 w-12 grid place-items-center rounded-xl border border-line hover:bg-sunk disabled:opacity-40" aria-label={`${label}: uno más`}>
          <Plus size={20} />
        </button>
      </div>
    </div>
  );
}

/** "2 adultos · 1 niño" para la mesa abierta. */
const guestsLabel = ({ adults, children }: Guests) =>
  [`${adults} ${adults === 1 ? 'adulto' : 'adultos'}`, children > 0 && `${children} ${children === 1 ? 'niño' : 'niños'}`].filter(Boolean).join(' · ');

// ——— Vista de mesas ———

function TablesView({ pos, tapTable }: { pos: POS; tapTable: (n: number) => void }) {
  const [name, setName] = useState('');
  const openCount = pos.orders.length;
  const openTotal = pos.orders.reduce((s, o) => s + pos.totalOf(o.id), 0);
  const free = pos.tables.filter((t) => !t.order).length;
  const tables = useTables();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; n: number } | null>(null);
  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 lg:px-8 pt-5 pb-28 sm:pb-8">
      <header className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <h1 className="font-display text-[28px] sm:text-[34px] leading-[1.1] font-extrabold tracking-tight">Vender</h1>
        <dl className="flex gap-6 text-sm">
          <div><dt className="text-muted">Comandas abiertas</dt><dd className="text-2xl font-bold tnum">{openCount}</dd></div>
          <div><dt className="text-muted">Por cobrar</dt><dd className="text-2xl font-bold tnum">{clp(openTotal)}</dd></div>
          <div><dt className="text-muted">Mesas libres</dt><dd className="text-2xl font-bold tnum">{free}</dd></div>
        </dl>
      </header>

      {tables.canEdit && (
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold">Mesas</h2>
          <button onClick={() => { setEditing(!editing); tables.clearError(); }}
            className="min-h-[40px] px-3 rounded-xl text-sm font-semibold border border-line hover:bg-sunk">
            {editing ? 'Listo' : 'Editar mesas'}
          </button>
        </div>
      )}
      <ErrorBanner message={tables.error} onClose={tables.clearError} />
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        {pos.tables.map(({ id, n, order }) => (
          <div key={n} className="relative">
          <button
            onClick={() => tapTable(n)}
            className={cx(
              'w-full text-left rounded-2xl border-2 p-4 min-h-[128px] flex flex-col justify-between transition active:scale-[.98]',
              order ? 'bg-tomato-soft border-tomato/40 hover:border-tomato' : 'bg-moss-soft border-moss/30 hover:border-moss',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-xl font-extrabold leading-tight tnum">Mesa {n}</div>
              <span className={cx('mt-1 h-3 w-3 rounded-full', order ? 'bg-tomato' : 'bg-moss')} aria-hidden />
            </div>
            {order ? (
              <div>
                <div className="text-xl font-bold tnum">{clp(pos.totalOf(order.id))}</div>
                <div className="text-[13px] text-muted flex items-center gap-1 tnum">
                  {order.guests && <><Users size={13} /> {order.guests.adults + order.guests.children} · </>}
                  {orderUnits(order)} prod. · <Clock size={13} /> {since(order)}
                </div>
              </div>
            ) : (
              <div className="text-moss flex items-center gap-1.5 font-semibold"><Plus size={16} /> Libre</div>
            )}
          </button>
          {editing && !order && (
            <button onClick={() => setRemoving({ id, n })} aria-label={`Quitar mesa ${n}`} title="Quitar mesa"
              className="absolute bottom-3 right-3 h-10 w-10 grid place-items-center rounded-xl bg-card border border-line text-tomato hover:bg-tomato-soft">
              <Trash2 size={18} />
            </button>
          )}
          </div>
        ))}
        {tables.canEdit && editing && (
          <button onClick={() => void tables.add()} disabled={tables.busy}
            className="rounded-2xl border-2 border-dashed border-line bg-card min-h-[128px] flex flex-col items-center justify-center gap-1 font-semibold text-muted hover:border-moss hover:text-moss disabled:opacity-50">
            <Plus size={22} /> Agregar mesa
          </button>
        )}
      </div>
      {editing && <p className="mt-2 text-[13px] text-muted">Solo se pueden quitar mesas libres. Las ventas pasadas de una mesa quitada se conservan.</p>}
      <Sheet
        open={removing != null}
        onClose={() => setRemoving(null)}
        title={`¿Quitar la mesa ${removing?.n ?? ''}?`}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setRemoving(null)}>Cancelar</GhostButton>
            <PrimaryButton disabled={tables.busy} onClick={async () => { if (removing) await tables.remove(removing.id); setRemoving(null); }}>
              <Trash2 size={20} /> Quitar mesa
            </PrimaryButton>
          </div>
        }
      >
        <p className="pb-2 text-muted">Deja de aparecer en Vender. Si agregas una mesa después, vuelve con el mismo número.</p>
      </Sheet>

      <h2 className="text-lg font-bold mt-8 mb-3">Para llevar</h2>
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        <form
          onSubmit={(e) => { e.preventDefault(); pos.open(null, { name: name.trim() || undefined }); setName(''); }}
          className="rounded-2xl border-2 border-dashed border-line bg-card p-3 flex flex-col gap-2 min-h-[128px]"
        >
          <input
            id="llevar-nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del cliente"
            className="min-h-[44px] rounded-xl border border-line bg-page px-3"
          />
          <PrimaryButton type="submit" className="min-h-[48px] text-sm"><ShoppingBag size={18} /> Nuevo pedido</PrimaryButton>
        </form>
        {pos.takeaway.map((o) => (
          <button
            key={o.id}
            onClick={() => pos.select(o.id)}
            className="text-left rounded-2xl border-2 p-4 min-h-[128px] flex flex-col justify-between bg-honey-soft border-honey/30 hover:border-honey"
          >
            <span className="text-lg font-bold leading-tight">{pos.label(o)}</span>
            <div>
              <div className="text-xl font-bold tnum">{clp(pos.totalOf(o.id))}</div>
              <div className="text-[13px] text-muted flex items-center gap-1 tnum">{orderUnits(o)} prod. · <Clock size={13} /> {since(o)}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ——— Comanda activa ———

function Stepper({ qty, onMinus, onPlus, label, dark }: { qty: number; onMinus: () => void; onPlus: () => void; label: string; dark?: boolean }) {
  return (
    <div className="flex items-center gap-1">
      <button aria-label={`Quitar ${label}`} disabled={qty <= 0} onClick={onMinus}
        className={cx('h-11 w-11 grid place-items-center rounded-xl disabled:opacity-30 active:scale-95', dark ? 'bg-white/10 text-white' : 'bg-sunk')}><Minus size={18} /></button>
      <span className={cx('w-8 text-center text-lg font-bold tnum', qty === 0 && !dark && 'text-muted')}>{qty}</span>
      <button aria-label={`Agregar ${label}`} onClick={onPlus}
        className={cx('h-11 w-11 grid place-items-center rounded-xl active:scale-95', dark ? 'bg-white/10 text-white' : 'bg-forest text-white')}><Plus size={18} /></button>
    </div>
  );
}

/** Necesita la hoja de selección: varios tamaños, adicionales o una opción obligatoria. */
const needsSheet = (p: Product, pos: POS) => pos.presentationsOf(p).length > 1 || p.optionGroupIds.length > 0;

function ProductCard({ p, pos, onPick }: { p: Product; pos: POS; onPick: (p: Product) => void }) {
  const inOrder = pos.qtyInOrder(p.id);
  const pres = pos.presentationsOf(p);
  const outAll = pres.every((v) => pos.availability(p.id, v.id) <= 0 && pos.qtyInOrder(p.id, v.id) === 0);
  const discount = pres.length ? pos.priceOf(p.id, pres[0].id)!.discount : 0;
  const prices = pres.map((v) => pos.priceOf(p.id, v.id)!.price);
  const from = Math.min(...prices);
  const shell = cx(
    'rounded-2xl border bg-card p-4 flex flex-col gap-3 transition text-left',
    outAll ? 'opacity-50 border-line' : 'border-line/70 shadow-[0_1px_2px_rgba(16,24,20,.05)]',
    inOrder > 0 && 'border-copper ring-2 ring-copper/30',
  );
  const head = (
    <div className="flex items-start justify-between gap-2">
      <div className="font-semibold leading-snug">{p.name}</div>
      {discount > 0 && <span className="shrink-0 rounded-md bg-copper px-1.5 py-0.5 text-[12px] font-bold text-white tnum">-{discount}%</span>}
    </div>
  );

  if (needsSheet(p, pos)) {
    const sizes = pres.length > 1 || pos.mode === 'llevar' ? pres.map((v) => v.name).join(' · ') : null;
    const extras = p.optionGroupIds.map((g) => pos.optionGroups.find((x) => x.id === g)?.name).filter(Boolean).join(', ');
    return (
      <button onClick={() => onPick(p)} className={cx(shell, 'active:scale-[.99] hover:border-copper/60')}>
        {head}
        <div className="mt-auto flex items-end justify-between gap-2">
          <div className="min-w-0">
            {pres.length > 1 && pres.length <= 3 ? (
              <ul className="space-y-0.5">
                {pres.map((v, i) => (
                  <li key={v.id} className="flex items-baseline gap-1.5 tnum">
                    <span className="text-[13px] text-muted">{v.name}</span>
                    <span className="font-bold">{clp(prices[i])}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-lg font-bold tnum whitespace-nowrap">{pres.length > 1 && from !== Math.max(...prices) && <span className="text-[13px] font-medium text-muted mr-1">desde</span>}{clp(from)}</div>
            )}
            {(pres.length === 1 || pres.length > 3) && <div className="text-[13px] text-muted leading-tight truncate">{sizes ?? (extras ? `${extras} opcional` : '')}</div>}
            {pres.length > 1 && pres.length <= 3 && extras && <div className="text-[13px] text-muted leading-tight truncate">{extras} opcional</div>}
          </div>
          <span className="shrink-0 flex items-center gap-1.5">
            {inOrder > 0 && <span className="grid h-8 min-w-8 px-2 place-items-center rounded-full bg-copper text-white text-sm font-bold tnum">{inOrder}</span>}
            <span className="h-11 px-3 grid place-items-center rounded-xl bg-forest text-white font-semibold text-sm"><span className="flex items-center gap-1"><Plus size={16} /> Elegir</span></span>
          </span>
        </div>
      </button>
    );
  }

  const v = pres[0];
  const q = pos.qtyInOrder(p.id, v.id);
  const left = pos.availability(p.id, v.id);
  return (
    <div className={shell}>
      {head}
      {p.promo && <div className="-mt-2 text-[13px] text-muted leading-snug">{promoContents(pos.productsAll, p.promo)}</div>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-bold tnum">{clp(prices[0])}</div>
          {left <= 5 && <div className={cx('text-[12px] font-semibold', left <= 0 ? 'text-tomato' : 'text-honey')}>{left <= 0 ? (q > 0 ? 'No queda más' : 'Agotado') : `Quedan ${left}`}</div>}
        </div>
        <Stepper qty={q} label={p.name}
          onMinus={() => pos.change(p.id, v.id, -1)} onPlus={() => pos.change(p.id, v.id, 1)} />
      </div>
    </div>
  );
}

/** Hoja para elegir tamaño, adicionales y cantidad antes de sumar a la comanda. */
function PickSheet({ p, pos, onClose }: { p: Product | null; pos: POS; onClose: () => void }) {
  const pres = p ? pos.presentationsOf(p) : [];
  const [presId, setPresId] = useState<string>('');
  const [picked, setPicked] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  useEffect(() => {
    if (!p) return;
    setPresId(pres.find((v) => pos.availability(p.id, v.id) > 0)?.id ?? pres[0]?.id ?? '');
    setPicked([]);
    setQty(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id]);
  if (!p) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;

  const groups = p.optionGroupIds.map((g) => pos.optionGroups.find((x) => x.id === g)).filter((g): g is NonNullable<typeof g> => !!g);
  const toggle = (groupId: string, optionId: string) => {
    const g = groups.find((x) => x.id === groupId)!;
    const inGroup = picked.filter((id) => g.options.some((o) => o.id === id));
    if (picked.includes(optionId)) return setPicked(picked.filter((id) => id !== optionId));
    if (g.max === 1) return setPicked([...picked.filter((id) => !inGroup.includes(id)), optionId]);
    if (inGroup.length >= g.max) return;
    setPicked([...picked, optionId]);
  };
  const missing = groups.filter((g) => picked.filter((id) => g.options.some((o) => o.id === id)).length < g.min);
  const price = presId ? pos.priceOf(p.id, presId, picked)?.price ?? 0 : 0;
  const warning = presId ? pos.shortageOf(p.id, presId, picked, qty) : '';
  const ok = !!presId && missing.length === 0;
  const add = () => {
    if (!ok) return;
    pos.change(p.id, presId, qty, picked.length ? [...picked].sort() : undefined);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={p.name}>
      <div className="space-y-5">
        {pres.length === 1 && pos.mode === 'llevar' && (
          <p className="text-sm text-muted -mt-1">Tamaño: <span className="font-semibold text-ink">{pres[0].name}</span></p>
        )}
        {pres.length > 1 && (
          <section>
            <h3 className="text-sm font-semibold text-muted mb-2">Tamaño</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {pres.map((v) => {
                const out = pos.availability(p.id, v.id) <= 0;
                return (
                  <button key={v.id} onClick={() => setPresId(v.id)}
                    className={cx('min-h-[64px] rounded-2xl border-2 px-3 py-2 text-left transition',
                      out && 'opacity-60',
                      presId === v.id ? 'border-forest bg-forest text-white' : 'border-line bg-card hover:border-forest/40')}>
                    <div className="font-semibold">{v.name}</div>
                    <div className={cx('text-sm tnum', presId === v.id ? 'text-forest-100' : 'text-muted')}>{out ? 'Agotado' : clp(pos.priceOf(p.id, v.id)!.price)}</div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {groups.map((g) => (
          <section key={g.id}>
            <h3 className="text-sm font-semibold text-muted mb-2">
              {g.name}
              <span className="font-normal"> · {g.min > 0 ? (g.max === 1 ? 'elige 1' : `elige ${g.min} a ${g.max}`) : g.max === 1 ? 'opcional, elige 1' : `opcional, hasta ${g.max}`}</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {g.options.map((o) => {
                const on = picked.includes(o.id);
                return (
                  <button key={o.id} onClick={() => toggle(g.id, o.id)} aria-pressed={on}
                    className={cx('min-h-[48px] rounded-xl border-2 px-3.5 flex items-center gap-2 font-semibold transition',
                      on ? 'border-copper bg-copper-soft text-copper-600' : 'border-line bg-card hover:border-copper/40')}>
                    {on && <Check size={16} />}
                    {o.name}
                    {o.price > 0 && <span className={cx('text-sm tnum', on ? '' : 'text-muted')}>+{clp(o.price)}</span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {warning && <p role="status" className="rounded-xl bg-honey/15 px-3 py-2 text-sm font-semibold text-ink">{warning}</p>}
        <div className="flex items-center justify-between gap-3 pt-1">
          <Stepper qty={qty} label={p.name} onMinus={() => setQty(Math.max(1, qty - 1))} onPlus={() => setQty(qty + 1)} />
          <PrimaryButton onClick={add} disabled={!ok} className="flex-1">
            {missing.length > 0 ? `Elige ${missing[0].name.toLowerCase()}` : warning ? 'Agregar igual' : `Agregar · ${clp(price * qty)}`}
          </PrimaryButton>
        </div>
      </div>
    </Sheet>
  );
}

const RAIL_KEY = 'rukafe-mesas-visibles';
const readRail = () => {
  try { return localStorage.getItem(RAIL_KEY) !== '0'; } catch { return true; }
};

/**
 * Panel lateral con todas las mesas, para no perderlas de vista mientras se arma una comanda.
 * Se esconde y despliega deslizándose (animación de ancho; sin animación si el sistema pide menos movimiento).
 */
function TablesRail({ pos, open, onHide, tapTable }: { pos: POS; open: boolean; onHide: () => void; tapTable: (n: number) => void }) {
  const activeId = pos.active?.id;
  return (
    <div
      className={cx(
        'hidden md:block shrink-0 overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none',
        open ? 'w-[196px]' : 'w-0',
      )}
      aria-hidden={!open}
      // Escondido = no enfocable (inert aún no está en los tipos de React 18).
      ref={(el) => { if (el) { if (open) el.removeAttribute('inert'); else el.setAttribute('inert', ''); } }}
    >
      <aside className={cx(
        'h-full w-[196px] flex flex-col border-r border-line bg-sunk/60 transition-transform duration-300 ease-out motion-reduce:transition-none',
        open ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className="flex items-center justify-between px-3 pt-4 pb-2">
          <h2 className="font-bold">Mesas</h2>
          <button onClick={onHide} className="h-11 w-11 grid place-items-center rounded-xl hover:bg-line" aria-label="Esconder mesas" title="Esconder mesas">
            <PanelLeftClose size={20} />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {pos.tables.map(({ n, order }) => (
              <button
                key={n}
                onClick={() => tapTable(n)}
                aria-current={order && order.id === activeId ? 'true' : undefined}
                className={cx(
                  'rounded-xl border-2 p-2 min-h-[60px] text-left flex flex-col justify-between',
                  order ? 'bg-tomato-soft border-tomato/30' : 'bg-moss-soft border-moss/25',
                  order && order.id === activeId && '!border-tomato',
                )}
              >
                <span className="font-bold leading-tight">Mesa {n}</span>
                <span className={cx('text-[12px] font-semibold tnum', order ? 'text-tomato-600' : 'text-moss')}>
                  {order ? clp(pos.totalOf(order.id)) : 'Libre'}
                </span>
              </button>
            ))}
          </div>
          <div>
            <div className="text-[13px] font-semibold text-muted mb-2">Para llevar</div>
            <div className="space-y-2">
              {pos.takeaway.map((t) => (
                <button
                  key={t.id}
                  onClick={() => pos.select(t.id)}
                  className={cx('w-full rounded-xl border-2 p-2 min-h-[52px] text-left bg-honey-soft border-honey/25', t.id === activeId && '!border-honey')}
                >
                  <span className="block font-bold leading-tight truncate">{pos.label(t)}</span>
                  <span className="text-[12px] font-semibold text-honey tnum">{clp(pos.totalOf(t.id))}</span>
                </button>
              ))}
              <button onClick={() => pos.open(null)} className="w-full min-h-[48px] rounded-xl border-2 border-dashed border-line text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-card">
                <ShoppingBag size={16} /> Nuevo para llevar
              </button>
            </div>
          </div>
          <button onClick={() => pos.select(null)} className="w-full min-h-[44px] rounded-xl text-sm text-muted hover:bg-line flex items-center justify-center gap-1.5">
            <LayoutGrid size={16} /> Ver todas las mesas
          </button>
        </div>
      </aside>
    </div>
  );
}

function CategoryTile({ active, onClick, icon: Icon, label, count }: { active: boolean; onClick: () => void; icon: typeof Coffee; label: string; count: number }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'shrink-0 min-h-[64px] min-w-[112px] rounded-2xl px-4 py-2 flex flex-col items-start justify-center border-2 text-left transition',
        active ? 'bg-forest border-forest text-white' : 'bg-card border-line/70 hover:border-forest/40',
      )}
    >
      <span className="flex items-center gap-2 font-semibold"><Icon size={18} /> {label}</span>
      <span className={cx('text-[12px] tnum', active ? 'text-forest-100/80' : 'text-muted')}>{count} productos</span>
    </button>
  );
}

function OrderView({ pos: base, tapTable }: { pos: POS; tapTable: (n: number) => void }) {
  const pos = useAnimatedRemoval(base);
  const o = pos.active!;
  const [sheet, setSheet] = useState(false);
  const [rail, setRail] = useState(readRail);
  const [season, setSeason] = useState(false);
  const [pick, setPick] = useState<Product | null>(null);
  useEffect(() => {
    try { localStorage.setItem(RAIL_KEY, rail ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }, [rail]);
  const sellable = (p: Product) => pos.forSale(p) && pos.presentationsOf(p).length > 0 && pos.categories.some((c) => c.id === p.categoryId);
  const seasonal = pos.productsAll.filter((p) => p.seasonal && sellable(p));
  const shown = season ? seasonal : pos.products;
  return (
    <div className="flex h-full min-h-0">
      <TablesRail pos={pos} open={rail} tapTable={tapTable} onHide={() => setRail(false)} />
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 pt-4 pb-36 lg:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <button onClick={() => pos.select(null)} className="md:hidden h-12 w-12 grid place-items-center rounded-xl border border-line hover:bg-sunk" aria-label="Volver a las mesas">
              <ArrowLeft size={20} />
            </button>
            {!rail && (
              <button onClick={() => setRail(true)} className="hidden md:flex h-12 px-3 rounded-xl border border-line hover:bg-sunk items-center gap-1.5 font-semibold" aria-label="Mostrar mesas">
                <PanelLeftOpen size={20} /> Mesas
              </button>
            )}
            <div>
              <h1 className="text-[26px] sm:text-[30px] leading-[1.1] font-extrabold tracking-tight">{pos.label(o)}</h1>
              <div className="text-[13px] text-muted flex items-center gap-1 tnum">
                {o.guests && <><Users size={13} /> {guestsLabel(o.guests)} · </>}
                <Clock size={13} /> {since(o) === 'recién abierta' ? 'Recién abierta' : `Abierta ${since(o)}`}
              </div>
            </div>
          </div>
          {/* Mesa = precios para servir; pedido para llevar = precios para llevar. */}
          <span className={cx('inline-flex items-center gap-2 rounded-xl px-3 min-h-[44px] text-sm font-semibold', o.mode === 'llevar' ? 'bg-honey-soft text-honey' : 'bg-moss-soft text-moss')}>
            {o.mode === 'llevar' ? <ShoppingBag size={18} /> : <Utensils size={18} />}
            {o.mode === 'llevar' ? 'Precios para llevar' : 'Precios para servir'}
          </span>
        </div>

        <nav className="no-scrollbar -mx-4 sm:-mx-6 px-4 sm:px-6 flex gap-2 overflow-x-auto pb-3 mb-2" aria-label="Categorías">
          {seasonal.length > 0 && (
            <CategoryTile active={season} onClick={() => setSeason(true)} icon={Sparkles} label="Temporada" count={seasonal.length} />
          )}
          {pos.categories.map((c) => {
            const count = pos.productsAll.filter((p) => p.categoryId === c.id && sellable(p)).length;
            // Promociones está siempre, aunque hoy no haya ninguna.
            if (count === 0 && c.id !== PROMO_CATEGORY_ID) return null;
            return (
              <CategoryTile key={c.id} active={!season && pos.category === c.id} onClick={() => { setSeason(false); pos.setCategory(c.id); }}
                icon={categoryIcon(c) ?? LayoutGrid} label={c.name} count={count} />
            );
          })}
        </nav>

        {!season && pos.lines.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Línea de café">
            {[{ id: null as string | null, name: 'Todas' }, ...pos.lines].map((l) => (
              <button key={l.id ?? 'todas'} onClick={() => pos.setLine(l.id)} aria-pressed={pos.line === l.id}
                className={cx('min-h-[44px] rounded-full px-4 font-semibold border transition',
                  pos.line === l.id ? 'bg-forest text-white border-forest' : 'bg-card border-line hover:border-forest/40')}>
                {l.name}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-3 grid-cols-1 min-[480px]:grid-cols-2 2xl:grid-cols-3">
          {shown.map((p) => <ProductCard key={p.id} p={p} pos={pos} onPick={setPick} />)}
        </div>
        {shown.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-muted">
            {!season && pos.category === PROMO_CATEGORY_ID ? 'Hoy no hay promociones. Se arman en Carta, pestaña Promociones.' : 'No hay productos para mostrar.'}
          </p>
        )}
        <PickSheet p={pick} pos={pos} onClose={() => setPick(null)} />
      </div>

      <aside className="hidden lg:flex w-[380px] shrink-0 flex-col min-h-0">
        <OrderPanel pos={pos} />
      </aside>

      <div className="lg:hidden fixed inset-x-0 bottom-[76px] sm:bottom-4 z-30 px-4">
        <button onClick={() => setSheet(true)} className="mx-auto w-full max-w-xl min-h-[60px] rounded-2xl bg-forest text-white px-4 flex items-center justify-between shadow-xl">
          <span className="flex items-center gap-2 font-semibold">
            <span className="grid h-8 min-w-8 px-2 place-items-center rounded-full bg-copper tnum">{pos.units}</span> Ver comanda y cobrar
          </span>
          <span className="text-xl font-bold tnum">{clp(pos.subtotal)}</span>
        </button>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title={`Comanda · ${pos.label(o)}`}>
        <div className="-mx-5 -mb-4"><OrderPanel pos={pos} embedded onDone={() => setSheet(false)} /></div>
      </Sheet>
    </div>
  );
}

function DarkChoice({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'min-h-[44px] rounded-xl px-2 text-[13px] font-semibold flex items-center justify-center gap-1.5 transition',
        active ? 'bg-white text-forest' : 'bg-white/[.08] text-white/90 hover:bg-white/[.14]',
      )}
    >
      {children}
    </button>
  );
}

/** Panel oscuro de la comanda: desglose, propina, medio de pago, documento y cobro. */
function OrderPanel({ pos, embedded, onDone }: { pos: POS; embedded?: boolean; onDone?: () => void }) {
  const o = pos.active!;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [custom, setCustom] = useState('');
  const tc = pos.tipChoice;
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitAmount, setSplitAmount] = useState('');
  const others = PAY.filter((p) => p.value !== pos.payment);
  const splitMethod = pos.split?.medio ?? others[0].value;
  const updateSplit = (medio: PaymentMethod, amount: string) => {
    setSplitAmount(amount);
    pos.setSplit({ medio, amount: Number(amount) || 0 });
  };
  const charge = async () => {
    const r = await pos.pay();
    if (r?.ok) { setSplitOpen(false); setSplitAmount(''); onDone?.(); }
  };
  return (
    <div className={cx('flex flex-col min-h-0 bg-forest text-white', embedded ? 'rounded-b-3xl' : 'h-full')}>
      {!embedded && (
        <div className="px-5 pt-5 pb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Comanda · {pos.label(o)}</h2>
          <span className="text-[13px] text-forest-300 tnum">{pos.units} prod.</span>
        </div>
      )}
      <div className={cx('flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5', embedded && 'pt-4 max-h-[38vh]')}>
        {o.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/20 p-6 text-center text-forest-300 text-sm">
            Agrega productos con + y −. La comanda queda abierta hasta que el cliente pague.
          </div>
        ) : (
          <ul className="divide-y divide-white/10">
            {o.items.map((item) => {
              const { product, presentation } = findPresentation(pos.productsAll, item.productId, item.presentationId);
              const pr = pos.priceOf(item.productId, item.presentationId, item.optionIds)!;
              const detail = product && presentation ? itemName(product, presentation, findOptions(pos, item.optionIds)).slice(product.name.length).replace(/^ · /, '') : '';
              return (
                <li key={`${item.key}#${pos.flashed?.[item.key] ?? 0}`}
                  className={cx('py-3 px-2 -mx-2 flex items-center gap-2', pos.leaving?.includes(item.key) ? 'slide-out-left-dark pointer-events-none' : (pos.flashed?.[item.key] ?? 0) > 0 && 'minus-flash-dark')}>
                  <div className="flex-1">
                    <div className="font-semibold leading-tight">{product?.name}</div>
                    <div className="text-[13px] text-forest-300 tnum">
                      {detail && `${detail} · `}{clp(pr.price * item.qty)}
                    </div>
                  </div>
                  <Stepper dark qty={item.qty} label={product?.name ?? ''}
                    onMinus={() => pos.change(item.productId, item.presentationId, -1, item.optionIds)} onPlus={() => pos.change(item.productId, item.presentationId, 1, item.optionIds)} />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-white/10 px-5 pt-4 pb-5 space-y-4">
        <div>
          <div className="text-[13px] font-semibold text-forest-300 mb-2">Propina</div>
          <div className="grid grid-cols-4 gap-1.5">
            <DarkChoice active={tc.kind === 'none'} onClick={() => pos.setTipChoice({ kind: 'none' })}>Sin propina</DarkChoice>
            {TIP_PRESETS.map((p) => (
              <DarkChoice key={p} active={tc.kind === 'pct' && tc.pct === p} onClick={() => pos.setTipChoice({ kind: 'pct', pct: p })}>{p}%</DarkChoice>
            ))}
            <DarkChoice active={tc.kind === 'amount'} onClick={() => pos.setTipChoice({ kind: 'amount', amount: Number(custom) || 0 })}>Otro monto</DarkChoice>
          </div>
          {tc.kind === 'amount' && (
            <input id="propina-monto" inputMode="numeric" placeholder="Monto de propina" value={custom}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setCustom(v); pos.setTipChoice({ kind: 'amount', amount: Number(v) || 0 }); }}
              className="mt-2 w-full min-h-[44px] rounded-xl border border-white/20 bg-white/[.06] px-3 text-white placeholder:text-forest-300 tnum" />
          )}
        </div>
        <div>
          <div className="text-[13px] font-semibold text-forest-300 mb-2">Medio de pago</div>
          <div className="grid grid-cols-3 gap-1.5">
            {PAY.map(({ value, label, icon: Icon }) => (
              <DarkChoice key={value} active={pos.payment === value} onClick={() => {
                pos.setPayment(value);
                if (pos.split?.medio === value) updateSplit(PAY.find((p) => p.value !== value)!.value, splitAmount);
              }}><Icon size={16} /> {label}</DarkChoice>
            ))}
          </div>
          {!splitOpen ? (
            <button onClick={() => { setSplitOpen(true); updateSplit(splitMethod, ''); }} className="mt-2 text-[13px] font-semibold text-forest-300 hover:text-white">
              + Dividir el pago en dos medios
            </button>
          ) : (
            <div className="mt-2 rounded-xl bg-white/[.06] p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-forest-300 shrink-0">Una parte en</span>
                <div className="grid flex-1 grid-cols-2 gap-1.5">
                  {others.map(({ value, label }) => (
                    <DarkChoice key={value} active={splitMethod === value} onClick={() => updateSplit(value, splitAmount)}>{label}</DarkChoice>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input aria-label="Monto de la otra parte" inputMode="numeric" placeholder="Monto" value={splitAmount}
                  onChange={(e) => updateSplit(splitMethod, e.target.value.replace(/\D/g, ''))}
                  className="min-h-[44px] w-32 rounded-xl bg-white/10 px-3 text-white placeholder:text-white/50 tnum" />
                <span className="text-[13px] text-forest-300 tnum">
                  {pos.paymentsValid ? `y ${clp(pos.total - (Number(splitAmount) || 0))} con ${PAY.find((p) => p.value === pos.payment)!.label.toLowerCase()}` : 'Debe ser menor al total'}
                </span>
                <button onClick={() => { setSplitOpen(false); setSplitAmount(''); pos.setSplit(null); }} className="ml-auto h-9 w-9 grid place-items-center rounded-lg text-white/70 hover:bg-white/10" aria-label="No dividir">
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
        <div>
          <div className="text-[13px] font-semibold text-forest-300 mb-2">Documento</div>
          <div className="grid grid-cols-2 gap-1.5">
            {DOCUMENTS.map(({ value, label }) => (
              <DarkChoice key={value} active={pos.documentType === value} onClick={() => pos.setDocumentType(value)}>{label}</DarkChoice>
            ))}
          </div>
        </div>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between text-forest-300"><dt>Consumo</dt><dd className="tnum">{clp(pos.subtotal)}</dd></div>
          <div className="flex justify-between text-forest-300"><dt>Propina</dt><dd className="tnum">{clp(pos.tip)}</dd></div>
          <div className="flex justify-between items-baseline pt-1"><dt className="font-semibold">Total</dt><dd className="text-[34px] leading-none font-extrabold tnum">{clp(pos.total)}</dd></div>
        </dl>
        <button
          disabled={pos.units === 0 || pos.paying || !pos.paymentsValid}
          onClick={charge}
          className="w-full min-h-[60px] rounded-2xl bg-copper hover:bg-copper-600 text-white text-lg font-bold flex items-center justify-center gap-2 disabled:opacity-40 tnum"
        >
          <Receipt size={22} /> Cobrar {clp(pos.total)}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => pos.select(null)} className="min-h-[44px] rounded-xl text-sm font-semibold text-white/85 hover:bg-white/10 flex items-center justify-center gap-1.5">
            <ArrowLeft size={16} /> Volver a mesas
          </button>
          <button onClick={() => (o.items.length ? setConfirmCancel(true) : pos.cancel())} className="min-h-[44px] rounded-xl text-sm font-semibold text-white/85 hover:bg-white/10 flex items-center justify-center gap-1.5">
            <X size={16} /> Cancelar comanda
          </button>
        </div>
      </div>
      <Sheet
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="¿Cancelar la comanda?"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setConfirmCancel(false)}>No, seguir</GhostButton>
            <button className="min-h-[52px] rounded-2xl bg-tomato text-white font-bold flex items-center justify-center gap-2" onClick={() => { setConfirmCancel(false); pos.cancel(); onDone?.(); }}>
              <X size={20} /> Sí, cancelar
            </button>
          </div>
        }
      >
        <p className="pb-2 text-muted">
          Se borrarán los {pos.units} productos de {pos.label(o)} sin cobrarlos y {o.table != null ? 'la mesa quedará libre' : 'el pedido se eliminará'}.
        </p>
      </Sheet>
    </div>
  );
}

function ResultSheet({ pos, go }: { pos: POS; go: (s: 'inventario' | 'dashboard') => void }) {
  const r = pos.last;
  if (!r) return null;
  const payLabel = (m: PaymentMethod) => PAY.find((p) => p.value === m)?.label.toLowerCase() ?? m;
  return (
    <Sheet open onClose={pos.dismissLast} title={r.ok ? `Venta N° ${r.sale.numero} registrada` : 'No se pudo completar'}>
      {r.ok ? (
        <div className="space-y-4 pb-2">
          <div className="rounded-2xl bg-moss-soft p-4 flex items-center gap-3">
            <PackageCheck className="text-moss shrink-0" size={28} />
            <div>
              <div className="text-2xl font-extrabold tnum">{clp(r.sale.total)}</div>
              <div className="text-sm text-muted tnum">
                {r.sale.label ? `${r.sale.label} · ` : ''}{r.sale.document === 'factura' ? 'Factura' : 'Boleta'} · {r.sale.units} productos · propina {clp(r.sale.tip)} · {r.sale.payments.length > 1 ? r.sale.payments.map((p) => `${payLabel(p.medio)} ${clp(p.monto)}`).join(' + ') : payLabel(r.sale.payments[0].medio)}
              </div>
            </div>
          </div>
          {r.missing.length > 0 && (
            <div className="rounded-2xl bg-tomato-soft p-4 flex gap-3">
              <TriangleAlert className="text-tomato shrink-0" />
              <p>Faltó stock de {r.missing.map((m) => m.name.toLowerCase()).join(', ')}. La venta quedó registrada; revisa Inventario y registra la compra o el ajuste.</p>
            </div>
          )}
          <div>
            <div className="text-sm font-semibold mb-2">Insumos descontados</div>
            {r.consumed.length === 0 ? (
              <p className="text-sm text-muted">Estos productos no usan insumos controlados.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-2">
                {r.consumed.map((c) => (
                  <li key={c.ingredient.id} className="rounded-xl bg-sunk px-3 py-2 text-sm">
                    <span className="block font-bold tnum">−{fmtQty(c.qty, c.ingredient.unit)}</span>
                    <span className="text-muted">{c.ingredient.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <GhostButton onClick={() => { pos.dismissLast(); go('inventario'); }}><Boxes size={18} /> Inventario</GhostButton>
            <GhostButton onClick={() => { pos.dismissLast(); go('dashboard'); }}><LayoutDashboard size={18} /> Dashboard</GhostButton>
          </div>
          <PrimaryButton className="w-full" onClick={pos.dismissLast}>Listo</PrimaryButton>
        </div>
      ) : (
        <div className="space-y-3 pb-2">
          <div className="rounded-2xl bg-tomato-soft p-4 flex gap-3">
            <TriangleAlert className="text-tomato shrink-0" />
            <p>{r.message}</p>
          </div>
          <PrimaryButton className="w-full" onClick={pos.dismissLast}>Entendido</PrimaryButton>
        </div>
      )}
    </Sheet>
  );
}
