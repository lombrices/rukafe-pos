// Vender: papelera de comandas canceladas. Se restauran con un toque; a los 15 días se borran solas.

import { useState } from 'react';
import { RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TRASH_DAYS, type ApiOrder } from '@rukafe/domain/api';
import { clp, findOptions, findPresentation, itemName } from '@rukafe/domain/rules/pricing';
import { api, post, remove } from '../../../infrastructure/api';
import { errorText, useRefresh } from '../../../application/session';
import { cx, ErrorBanner, GhostButton, Sheet, Spinner } from '../../components/ui';
import type { POS } from './shared';

/** Dentro de ['comandas'] para que se actualice sola cada vez que se cancela o se abre una comanda. */
const TRASH_KEY = ['comandas', 'papelera'] as const;

export function useTrash() {
  return useQuery({ queryKey: TRASH_KEY, queryFn: () => api<ApiOrder[]>('/comandas/papelera') });
}

const whenLabel = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  const time = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  return days === 0 ? `hoy ${time}` : days === 1 ? `ayer ${time}` : `${d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })} ${time}`;
};
const daysLeft = (iso?: string) => (iso ? Math.max(0, TRASH_DAYS - Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : TRASH_DAYS);

/** Botón de la pantalla principal de Vender: siempre a la vista, con cuántas hay para recuperar. */
export function TrashButton({ onClick }: { onClick: () => void }) {
  const trash = useTrash();
  const n = trash.data?.length ?? 0;
  return (
    <button onClick={onClick}
      className={cx('min-h-[44px] px-3 rounded-xl text-sm font-semibold border flex items-center gap-1.5',
        n > 0 ? 'border-tomato/40 bg-tomato-soft text-tomato hover:border-tomato' : 'border-line hover:bg-sunk')}>
      <Undo2 size={16} /> Mesas canceladas
      {n > 0 && <span className="rounded-full bg-tomato px-2 py-0.5 text-[12px] font-bold text-white tnum">{n}</span>}
    </button>
  );
}

export function TrashSheet({ pos, onClose }: { pos: POS; onClose: () => void }) {
  const trash = useTrash();
  const refresh = useRefresh();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ApiOrder | null>(null);
  const orders = trash.data ?? [];

  const restore = async (o: ApiOrder) => {
    setBusy(o.id); setError(null);
    try {
      await post(`/comandas/${o.id}/restaurar`, {});
      await refresh(['comandas', 'mesas', 'inventario']);
      onClose();
      pos.select(o.id);
    } catch (cause) { setError(errorText(cause)); } finally { setBusy(null); }
  };
  const destroy = async (o: ApiOrder) => {
    setBusy(o.id); setError(null); setDeleting(null);
    try {
      await remove(`/comandas/${o.id}/papelera`);
      await refresh(['comandas']);
    } catch (cause) { setError(errorText(cause)); } finally { setBusy(null); }
  };

  if (deleting) {
    return (
      <Sheet open onClose={() => setDeleting(null)} title="¿Borrar para siempre?"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setDeleting(null)}>No, dejarla</GhostButton>
            <button className="min-h-[52px] rounded-2xl bg-tomato text-white font-bold flex items-center justify-center gap-2" onClick={() => destroy(deleting)}>
              <Trash2 size={20} /> Borrar
            </button>
          </div>
        }
      >
        <p className="pb-2">La comanda de <strong>{pos.label(deleting)}</strong> ({clp(deleting.subtotal)}) se borra y ya no se podrá recuperar.</p>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={onClose} title="Comandas canceladas">
      <p className="pb-3 text-muted text-sm">
        Si cancelaste una por error, restáurala y vuelve tal como estaba. Se borran solas a los {TRASH_DAYS} días.
      </p>
      <ErrorBanner message={error} onClose={() => setError(null)} />
      {trash.isPending && <div className="py-8 grid place-items-center"><Spinner size={24} /></div>}
      {trash.error && <p className="text-tomato font-semibold">{errorText(trash.error)}</p>}
      {!trash.isPending && orders.length === 0 && (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-muted text-sm">No hay comandas canceladas.</p>
      )}
      <ul className="divide-y divide-line pb-2">
        {orders.map((o) => {
          const lines = o.items.map((item) => {
            const { product, presentation } = findPresentation(pos.productsAll, item.productId, item.presentationId);
            const name = product && presentation ? itemName(product, presentation, findOptions(pos, item.optionIds)) : 'Producto';
            return `${item.qty} × ${name}`;
          });
          return (
            <li key={o.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold">{pos.label(o)} <span className="tnum">· {clp(o.subtotal)}</span></div>
                  <div className="text-[13px] text-muted">Cancelada {whenLabel(o.closedAt)} · se borra en {daysLeft(o.closedAt)} días</div>
                  <div className="mt-1 text-[13px] leading-snug">{lines.join(' · ')}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button onClick={() => restore(o)} disabled={busy != null}
                    className="min-h-[44px] px-3 rounded-xl bg-forest text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-50">
                    {busy === o.id ? <Spinner size={16} /> : <RotateCcw size={16} />} Restaurar
                  </button>
                  <button onClick={() => setDeleting(o)} disabled={busy != null} aria-label={`Borrar para siempre ${pos.label(o)}`}
                    className="h-11 w-11 grid place-items-center rounded-xl text-tomato hover:bg-tomato-soft disabled:opacity-50">
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
