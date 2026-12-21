// Vender: categorías, tarjetas de producto y hoja para elegir presentación y adicionales.

import { useEffect, useState } from 'react';
import { Cake, CakeSlice, Check, Coffee, CupSoda, IceCreamCone, Leaf, Percent, Pizza, Plus } from 'lucide-react';
import type { Product } from '@rukafe/domain/types';
import { clp } from '@rukafe/domain/rules/pricing';
import { PROMO_CATEGORY_ID, promoContents, slug } from '@rukafe/domain/rules/catalog';
import { cx, PrimaryButton, Sheet } from '../../components/ui';
import { Stepper, type POS } from './shared';

/** Ícono por categoría de la carta base; las categorías nuevas usan uno genérico. */
const CAT_ICON: Record<string, typeof Coffee> = {
  [PROMO_CATEGORY_ID]: Percent, calientes: Coffee, te: Leaf, frias: CupSoda, helados: IceCreamCone, pasteleria: CakeSlice, tortas: Cake, panes: Pizza,
};

/** En la base las categorías tienen UUID: el ícono se reconoce por el nombre (Calientes, Té e infusiones…). */
export const categoryIcon = (c: { id: string; name: string }) => CAT_ICON[c.id] ?? CAT_ICON[slug(c.name).split('-')[0]];

export function CategoryTile({ active, onClick, icon: Icon, label, count }: { active: boolean; onClick: () => void; icon: typeof Coffee; label: string; count: number }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'min-h-[44px] sm:min-h-[48px] rounded-xl px-2.5 sm:px-3 py-1.5 flex items-center gap-1.5 sm:gap-2 border-2 text-left text-sm sm:text-base font-semibold transition',
        active ? 'bg-forest border-forest text-white' : 'bg-card border-line/70 hover:border-forest/40',
      )}
    >
      <Icon size={16} className="shrink-0" /> {label}
      <span className={cx('rounded-full px-1.5 text-[12px] tnum', active ? 'bg-white/15 text-forest-100' : 'bg-sunk text-muted')} aria-label={`${count} productos`}>{count}</span>
    </button>
  );
}

/** Necesita la hoja de selección: varios tamaños, adicionales o una opción obligatoria. */
const needsSheet = (p: Product, pos: POS) => pos.presentationsOf(p).length > 1 || p.optionGroupIds.length > 0;

export function ProductCard({ p, pos, onPick }: { p: Product; pos: POS; onPick: (p: Product) => void }) {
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
export function PickSheet({ p, pos, onClose }: { p: Product | null; pos: POS; onClose: () => void }) {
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
