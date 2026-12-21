// Piezas compartidas de la pantalla Vender: tipo POS, animaciones, contadores y medios de pago.

import { useState } from 'react';
import { Banknote, Coffee, CreditCard, Minus, Plus, Smartphone } from 'lucide-react';
import type { Guests, OpenOrder, PaymentMethod } from '@rukafe/domain/types';
import { usePOS } from '../../../application/hooks/usePOS';
import { itemKey } from '@rukafe/domain/rules/pricing';
import { minutesOpen } from '@rukafe/domain/rules/orders';
import { cx } from '../../components/ui';

export type POS = ReturnType<typeof usePOS> & { leaving?: string[]; flashed?: Record<string, number> };

const LEAVE_MS = 450;

/**
 * Cuando una línea de la comanda llega a 0, primero se tiñe de rojo y se desliza a la izquierda,
 * y recién al terminar la animación se quita de la comanda.
 */
export function useAnimatedRemoval(pos: POS): POS {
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

export const since = (o: OpenOrder) => {
  const m = minutesOpen(o, new Date());
  return m < 1 ? 'recién abierta' : m < 60 ? `hace ${m} min` : `hace ${Math.floor(m / 60)} h ${m % 60} min`;
};

const MAX_GUESTS = 99;

/** Valores al abrir una mesa libre: una persona. Se guarda todo en adultos; ya no se separan niños. */
export const NEW_TABLE_GUESTS: Guests = { adults: 1, children: 0 };

/** Contador numérico con − y + (personas en la mesa). */
export function Counter({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (n: number) => void }) {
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

/** Total de personas en la mesa (las comandas antiguas pueden traer niños aparte). */
export const peopleOf = ({ adults, children }: Guests) => adults + children;

/** "3 personas" para la mesa abierta. */
export const guestsLabel = (g: Guests) => { const n = peopleOf(g); return `${n} ${n === 1 ? 'persona' : 'personas'}`; };

// ——— Vista de mesas ———

export function Stepper({ qty, onMinus, onPlus, label, dark }: { qty: number; onMinus: () => void; onPlus: () => void; label: string; dark?: boolean }) {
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

export const PAY: { value: PaymentMethod; label: string; icon: typeof Coffee }[] = [
  { value: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
  { value: 'efectivo', label: 'Efectivo', icon: Banknote },
  { value: 'transferencia', label: 'Transferencia', icon: Smartphone },
];
