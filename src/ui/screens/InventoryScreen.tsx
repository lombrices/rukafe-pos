import { useState } from 'react';
import { CheckCircle2, PackagePlus, Repeat, Search, Timer, TriangleAlert } from 'lucide-react';
import { useInventory } from '../../application/hooks/useInventory';
import { addDays, fmtDay, parseYmd, ymd } from '../../domain/rules/dates';
import { fmtQty } from '../../domain/rules/inventory';
import { clp } from '../../domain/rules/pricing';
import { cx, GhostButton, PrimaryButton, ScreenHeader, Sheet } from '../components/ui';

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
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const okShown = inv.ok.filter((it) => !q || norm(it.name).includes(norm(q)));
  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 pt-4 pb-28 sm:pb-8">
      <ScreenHeader
        title="Inventario"
        subtitle="Cada venta descuenta los insumos según la receta de la carta."
        actions={<PrimaryButton onClick={() => setPicking(true)}><PackagePlus size={20} /> Registrar compra</PrimaryButton>}
      />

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
            {inv.attention.map((it) => <UrgentCard key={it.id + (it.justChanged ? '-' + it.stock : '')} it={it} onBuy={setBuying} />)}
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
          {okShown.map((it) => <OkRow key={it.id + (it.justChanged ? '-' + it.stock : '')} it={it} onBuy={setBuying} />)}
        </ul>
        <p className="mt-2 text-[12px] text-muted">La barra compara lo que queda con la última compra (llena = recién comprado). La marca es el mínimo de alerta; en rojo, está bajo el mínimo.</p>
      </section>

      <PickSheet open={picking} items={inv.items} onClose={() => setPicking(false)} onPick={(it) => { setPicking(false); setBuying(it); }} />
      <PurchaseSheet item={buying} today={inv.today} onClose={() => setBuying(null)} onSave={inv.purchase} />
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

function UrgentCard({ it, onBuy }: { it: Item; onBuy: (it: Item) => void }) {
  return (
    <article className={cx('rounded-2xl bg-card border-2 p-4 flex flex-col gap-3', it.low ? 'border-tomato/40' : 'border-honey/40', it.justChanged && 'flash')}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold leading-tight">{it.name}</h3>
        <span className="text-sm text-muted tnum shrink-0">{fmtQty(it.stock, it.unit)}</span>
      </div>
      <ul className="space-y-1">
        {problems(it).map((p) => (
          <li key={p.text} className={cx('flex items-start gap-1.5 font-semibold', p.tone === 'bad' ? 'text-tomato' : 'text-honey')}>
            {p.tone === 'bad' ? <TriangleAlert size={18} className="mt-0.5 shrink-0" /> : <Timer size={18} className="mt-0.5 shrink-0" />} {p.text}
          </li>
        ))}
      </ul>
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

function OkRow({ it, onBuy }: { it: Item; onBuy: (it: Item) => void }) {
  return (
    <li className={cx('group px-4 py-2.5 grid grid-cols-[minmax(0,1fr)_auto_44px] sm:grid-cols-[minmax(0,1.4fr)_90px_minmax(0,1fr)_44px] items-center gap-x-3 gap-y-1', it.justChanged && 'flash')}>
      <span className="font-semibold leading-tight">{it.name}</span>
      <span className="text-sm tnum text-right">{fmtQty(it.stock, it.unit)}</span>
      <span className="col-span-2 sm:col-span-1 row-start-2 sm:row-start-auto flex items-center gap-2 text-[13px] text-muted tnum">
        <span className="w-28 shrink-0"><StockBar it={it} /></span>
        mín. {fmtQty(it.minStock, it.unit)}
      </span>
      <button onClick={() => onBuy(it)} aria-label={`Registrar compra de ${it.name}`} title="Registrar compra"
        className="row-start-1 col-start-3 sm:col-start-4 h-11 w-11 grid place-items-center rounded-xl text-muted hover:bg-sunk hover:text-forest sm:opacity-40 sm:group-hover:opacity-100 focus-visible:opacity-100">
        <PackagePlus size={18} />
      </button>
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
