import { useState } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import type { Product, ProductDraft, PromoItem } from '@rukafe/domain/types';
import type { useCatalog } from '../../application/hooks/useCatalog';
import { PROMO_CATEGORY_ID, productProblems, promoContents, promoPresentation, weekdaysLabel } from '@rukafe/domain/rules/catalog';
import { parseYmd, weekdayMon0, WEEKDAYS, WEEKDAYS_SHORT } from '@rukafe/domain/rules/dates';
import { clp, priceFor } from '@rukafe/domain/rules/pricing';
import { Badge, Card, cx, GhostButton, PrimaryButton, Sheet, Switch, useBusy } from '../components/ui';
import { inputCls, PriceInput } from '../components/form';

type Catalog = ReturnType<typeof useCatalog>;

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** Lo que cuesta por separado: suma de los precios normales (para servir, o para llevar si solo se vende así). */
const regularPrice = (products: Product[], items: PromoItem[]) =>
  items.reduce((sum, i) => {
    const pres = products.find((p) => p.id === i.productId)?.presentations.find((v) => v.id === i.presentationId);
    return sum + (pres ? (priceFor(pres, 'servir') ?? priceFor(pres, 'llevar') ?? 0) * i.qty : 0);
  }, 0);

const promoPrice = (p: Product) => p.presentations[0]?.prices.servir ?? 0;

/** Pestaña Promociones de la Carta: cada promo junta productos, tiene su precio y sus días. */
export function PromotionsPanel({ cat }: { cat: Catalog }) {
  const [editing, setEditing] = useState<ProductDraft | null>(null);
  const todayIdx = weekdayMon0(parseYmd(cat.today));
  const blank = (): ProductDraft => ({
    name: '', categoryId: PROMO_CATEGORY_ID, seasonal: false, active: true, optionGroupIds: [],
    presentations: [promoPresentation(undefined)],
    promo: { items: [], weekdays: [todayIdx] },
  });
  const n = cat.promosToday.length;

  return (
    <div className="max-w-3xl space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold">Promociones</h2>
            <p className="text-sm text-muted">Productos de la carta juntos, con un precio especial y sus días.</p>
            <p className="text-sm text-muted">
              Hoy, {WEEKDAYS[todayIdx].toLowerCase()}: {n === 0 ? 'no hay promociones en Vender.' : `${n} ${n === 1 ? 'promoción' : 'promociones'} en Vender.`}
            </p>
          </div>
          <PrimaryButton className="!min-h-[48px] shrink-0" onClick={() => setEditing(blank())}><Plus size={18} /> Promoción</PrimaryButton>
        </div>

        {cat.promos.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-line p-6 text-center text-muted text-sm">
            Todavía no hay promociones. Crea una juntando productos de la carta y poniéndole un precio.
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {cat.promos.map((p) => {
              const deal = p.promo ?? { items: [], weekdays: [] };
              const regular = regularPrice(cat.products, deal.items);
              const price = promoPrice(p);
              const today = p.active && deal.weekdays.includes(todayIdx);
              return (
                <li key={p.id} className={cx('py-3 flex items-center gap-3', !p.active && 'opacity-60')}>
                  <button onClick={() => setEditing(p)} className="flex-1 min-w-0 text-left rounded-xl -m-1 p-1 hover:bg-sunk/60">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{p.name}</span>
                      {today && <Badge tone="good">Hoy</Badge>}
                    </div>
                    <div className="mt-0.5 text-[13px] text-muted">{promoContents(cat.products, deal) || 'Sin productos'}</div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] tnum">
                      <span className="font-bold text-ink">{clp(price)}</span>
                      {regular > price && <span className="text-muted"><s>{clp(regular)}</s> · ahorro {clp(regular - price)}</span>}
                      <span className="text-muted">{weekdaysLabel(deal.weekdays)}</span>
                    </div>
                  </button>
                  <div className="flex flex-col items-center gap-0.5">
                    <Switch id={`promo-${p.id}`} label={`${p.active ? 'Pausar' : 'Activar'} ${p.name}`}
                      checked={p.active} disabled={cat.isUpdatingActive(p.id)} onChange={(v) => { void cat.setActive(p.id, v); }} />
                    <span className="text-[11px] text-muted">{p.active ? 'Activa' : 'Pausada'}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="text-[13px] text-muted px-1">
        En Vender, la categoría Promociones está siempre. Muestra solo las promociones activas del día; los demás días queda vacía.
        Al cobrar, se descuentan del inventario los insumos de cada producto que incluye.
      </p>

      {editing && <PromoEditor key={editing.id ?? 'nueva'} cat={cat} draft={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PromoEditor({ cat, draft, onClose }: { cat: Catalog; draft: ProductDraft; onClose: () => void }) {
  const [d, setD] = useState<ProductDraft>(draft);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deal = d.promo ?? { items: [], weekdays: [] };
  const price = d.presentations[0]?.prices.servir;
  const setDeal = (patch: Partial<typeof deal>) => setD({ ...d, promo: { ...deal, ...patch } });
  const setItem = (i: number, patch: Partial<PromoItem>) => setDeal({ items: deal.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const setPrice = (v?: number) => setD({ ...d, presentations: [{ ...promoPresentation(v), id: d.presentations[0]?.id || 'promo' }] });
  const toggleDay = (x: number) => setDeal({ weekdays: deal.weekdays.includes(x) ? deal.weekdays.filter((y) => y !== x) : [...deal.weekdays, x].sort() });
  const candidates = cat.promoCandidates;
  const addItem = () => {
    const p = candidates[0];
    if (p) setDeal({ items: [...deal.items, { productId: p.id, presentationId: p.presentations[0]?.id ?? '', qty: 1 }] });
  };
  const regular = regularPrice(cat.products, deal.items);
  const problems = productProblems(d);
  const isNew = !draft.id;
  // Se cierra solo cuando la API confirma: si falla, lo escrito sigue aquí para reintentar.
  const [saving, run] = useBusy();
  const [saveFailed, setSaveFailed] = useState(false);
  const save = () => run(async () => {
    const saved = await cat.saveProduct(d);
    setSaveFailed(saved === undefined);
    if (saved !== undefined) onClose();
  });

  if (confirmDelete && draft.id) {
    return (
      <Sheet open onClose={() => setConfirmDelete(false)} title={`¿Eliminar ${draft.name}?`}
        footer={
          <div className="flex gap-2">
            <GhostButton className="flex-1 min-h-[52px]" onClick={() => setConfirmDelete(false)}>Cancelar</GhostButton>
            <button className="flex-1 min-h-[52px] rounded-2xl bg-tomato text-white font-bold hover:bg-tomato-600"
              onClick={() => { cat.removeProduct(draft.id!); onClose(); }}>Eliminar</button>
          </div>
        }
      >
        <p>La promoción sale de la carta. Si está en una comanda abierta, ciérrala o cancélala primero. Las ventas pasadas no cambian. Si solo quieres dejar de venderla un tiempo, mejor pausarla con el interruptor.</p>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'Nueva promoción' : draft.name}
      footer={
        <div className="space-y-2">
          {problems.length > 0 && d.name.trim() !== '' && <p className="text-[13px] text-tomato">{problems[0]}</p>}
          <div className="flex gap-2">
            {!isNew && (
              <button onClick={() => setConfirmDelete(true)} className="h-[52px] shrink-0 px-4 flex items-center gap-2 rounded-2xl border border-line text-tomato font-semibold hover:bg-tomato-soft">
                <Trash2 size={20} /> Eliminar
              </button>
            )}
            <PrimaryButton className="flex-1" disabled={problems.length > 0} loading={saving} loadingText="Guardando…" onClick={save}>
              {isNew ? 'Crear promoción' : 'Guardar'}
            </PrimaryButton>
          </div>
          {saveFailed && cat.error && <p role="alert" className="text-[13px] font-semibold text-tomato">No se guardó: {cat.error}. Tus cambios siguen aquí; inténtalo de nuevo.</p>}
        </div>
      }
    >
      <div className="space-y-5">
        <label className="block">
          <span className="text-sm font-semibold">Nombre</span>
          <input autoFocus={isNew} value={d.name} placeholder="Ej.: Once: café + kuchen" onChange={(e) => setD({ ...d, name: e.target.value })}
            className={cx(inputCls, 'mt-1 text-lg font-semibold')} />
        </label>

        <section>
          <h3 className="text-sm font-semibold">Incluye</h3>
          {deal.items.length === 0 && <p className="mt-1 text-[13px] text-muted">Agrega los productos de la carta que van en la promoción.</p>}
          <ul className="mt-2 space-y-2">
            {deal.items.map((it, i) => {
              const product = candidates.find((p) => p.id === it.productId);
              const pres = product?.presentations ?? [];
              return (
                <li key={i} className="rounded-xl border border-line p-2 grid gap-2 grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto_44px] items-center">
                  <select aria-label="Producto" value={it.productId} className={inputCls}
                    onChange={(e) => {
                      const p = candidates.find((x) => x.id === e.target.value);
                      setItem(i, { productId: e.target.value, presentationId: p?.presentations[0]?.id ?? '' });
                    }}>
                    {cat.categories.map((c) => {
                      const list = candidates.filter((p) => p.categoryId === c.id);
                      return list.length > 0 && (
                        <optgroup key={c.id} label={c.name}>
                          {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </optgroup>
                      );
                    })}
                  </select>
                  <button onClick={() => setDeal({ items: deal.items.filter((_, j) => j !== i) })}
                    className="sm:order-last h-11 w-11 grid place-items-center rounded-xl hover:bg-sunk text-muted" aria-label={`Quitar ${product?.name ?? 'producto'}`}><X size={18} /></button>
                  {pres.length > 1 ? (
                    <select aria-label="Tamaño" value={it.presentationId} onChange={(e) => setItem(i, { presentationId: e.target.value })} className={inputCls}>
                      {pres.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  ) : <span className="text-[13px] text-muted px-1">{pres[0]?.name}</span>}
                  <div className="flex items-center gap-1 justify-self-end">
                    <button onClick={() => setItem(i, { qty: Math.max(1, it.qty - 1) })} disabled={it.qty <= 1}
                      className="h-11 w-11 grid place-items-center rounded-xl border border-line disabled:opacity-30" aria-label="Uno menos"><Minus size={16} /></button>
                    <span className="w-8 text-center font-bold tnum">{it.qty}</span>
                    <button onClick={() => setItem(i, { qty: it.qty + 1 })}
                      className="h-11 w-11 grid place-items-center rounded-xl border border-line" aria-label="Uno más"><Plus size={16} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
          <GhostButton className="mt-2" onClick={addItem}><Plus size={16} /> Agregar producto</GhostButton>
        </section>

        <section>
          <h3 className="text-sm font-semibold">Precio de la promoción</h3>
          <div className="mt-1 max-w-[220px]"><PriceInput label="Precio de la promoción" value={price} onChange={setPrice} /></div>
          {regular > 0 && (
            <p className="mt-1 text-[13px] text-muted tnum">
              Por separado: {clp(regular)}.{price != null && price < regular && ` El cliente ahorra ${clp(regular - price)}.`}
              {price != null && price >= regular && ' Ojo: el precio no es menor que por separado.'}
            </p>
          )}
          <p className="mt-1 text-[13px] text-muted">Mismo precio para servir y para llevar.</p>
        </section>

        <section>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">¿Qué días se vende?</h3>
            <button onClick={() => setDeal({ weekdays: deal.weekdays.length === 7 ? [] : ALL_DAYS })} className="min-h-[40px] rounded-xl px-2 text-sm font-semibold text-forest hover:bg-sunk dark:text-forest-100">
              {deal.weekdays.length === 7 ? 'Quitar todos' : 'Todos los días'}
            </button>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1.5" role="group" aria-label="Días de la promoción">
            {ALL_DAYS.map((x) => {
              const on = deal.weekdays.includes(x);
              return (
                <button key={x} onClick={() => toggleDay(x)} aria-pressed={on} aria-label={WEEKDAYS[x]}
                  className={cx('min-h-[48px] rounded-xl border font-semibold text-sm transition', on ? 'bg-forest border-forest text-white' : 'bg-card border-line hover:border-forest/40')}>
                  {WEEKDAYS_SHORT[x]}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[13px] text-muted">{deal.weekdays.length ? `Se ve en Vender: ${weekdaysLabel(deal.weekdays).toLowerCase()}.` : 'Elige al menos un día.'}</p>
        </section>
      </div>
    </Sheet>
  );
}

