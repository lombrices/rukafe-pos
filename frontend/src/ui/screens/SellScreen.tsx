import { useState } from 'react';
import { Boxes, Check, LayoutDashboard, PackageCheck, Plus, TriangleAlert } from 'lucide-react';
import type { Guests, PaymentMethod } from '@rukafe/domain/types';
import { usePOS } from '../../application/hooks/usePOS';
import { clp } from '@rukafe/domain/rules/pricing';
import { fmtQty } from '@rukafe/domain/rules/inventory';
import { GhostButton, PrimaryButton, Sheet, LoadState } from '../components/ui';
import { NEW_TABLE_GUESTS, Counter, PAY, type POS } from './sell/shared';
import { TablesView } from './sell/TablesView';
import { OrderView } from './sell/OrderView';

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
