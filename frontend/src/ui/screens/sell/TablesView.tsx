// Vender: grilla de mesas y riel lateral de mesas.

import { useState } from 'react';
import { Clock, LayoutGrid, PanelLeftClose, Plus, ShoppingBag, Trash2, Users } from 'lucide-react';
import { useTables } from '../../../application/hooks/useTables';
import { clp } from '@rukafe/domain/rules/pricing';
import { orderUnits } from '@rukafe/domain/rules/orders';
import { cx, ErrorBanner, GhostButton, PrimaryButton, Sheet, Spinner } from '../../components/ui';
import { since, type POS } from './shared';
import { TrashButton, TrashSheet } from './TrashSheet';

export function TablesView({ pos, tapTable }: { pos: POS; tapTable: (n: number) => void }) {
  const [name, setName] = useState('');
  const openCount = pos.orders.length;
  const openTotal = pos.orders.reduce((s, o) => s + pos.totalOf(o.id), 0);
  const free = pos.tables.filter((t) => !t.order).length;
  const tables = useTables();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; n: number } | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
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
      {trashOpen && <TrashSheet pos={pos} onClose={() => setTrashOpen(false)} />}

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-lg font-bold">Mesas</h2>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <TrashButton onClick={() => setTrashOpen(true)} />
          {tables.canEdit && (
            <button onClick={() => { setEditing(!editing); tables.clearError(); }}
              className="min-h-[44px] px-3 rounded-xl text-sm font-semibold border border-line hover:bg-sunk">
              {editing ? 'Listo' : 'Editar mesas'}
            </button>
          )}
        </div>
      </div>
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
            {tables.busy ? <Spinner size={22} /> : <Plus size={22} />} Agregar mesa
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
            <PrimaryButton loading={tables.busy} loadingText="Quitando…" onClick={async () => { if (removing) await tables.remove(removing.id); setRemoving(null); }}>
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

export const RAIL_KEY = 'rukafe-mesas-visibles';

export const readRail = () => {
  try { return localStorage.getItem(RAIL_KEY) !== '0'; } catch { return true; }
};

/**
 * Panel lateral con todas las mesas, para no perderlas de vista mientras se arma una comanda.
 * Se esconde y despliega deslizándose (animación de ancho; sin animación si el sistema pide menos movimiento).
 */
export function TablesRail({ pos, open, onHide, tapTable }: { pos: POS; open: boolean; onHide: () => void; tapTable: (n: number) => void }) {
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
