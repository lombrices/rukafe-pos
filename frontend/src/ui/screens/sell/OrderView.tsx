// Vender: pantalla de una mesa o pedido abierto (carta, buscador y comanda).

import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRightLeft, Clock, LayoutGrid, Minus, PanelLeftOpen, Plus, Search, ShoppingBag, Sparkles, Users, Utensils, X } from 'lucide-react';
import type { Product } from '@rukafe/domain/types';
import { clp } from '@rukafe/domain/rules/pricing';
import { matchesSearch, PROMO_CATEGORY_ID, searchWords } from '@rukafe/domain/rules/catalog';
import { cx, GhostButton, PrimaryButton, Sheet } from '../../components/ui';
import { useAnimatedRemoval, since, guestsLabel, peopleOf, type POS } from './shared';
import { RAIL_KEY, readRail, TablesRail } from './TablesView';
import { categoryIcon, CategoryTile, ProductCard, PickSheet } from './ProductPicker';
import { OrderPanel } from './OrderPanel';

export function OrderView({ pos: base, tapTable }: { pos: POS; tapTable: (n: number) => void }) {
  const pos = useAnimatedRemoval(base);
  const o = pos.active!;
  const [sheet, setSheet] = useState(false);
  const [rail, setRail] = useState(readRail);
  const [season, setSeason] = useState(false);
  const [pick, setPick] = useState<Product | null>(null);
  const [query, setQuery] = useState('');
  const [moving, setMoving] = useState(false);
  // Al cambiar de mesa se parte sin búsqueda.
  useEffect(() => setQuery(''), [o.id]);
  useEffect(() => {
    try { localStorage.setItem(RAIL_KEY, rail ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }, [rail]);
  const sellable = (p: Product) => pos.forSale(p) && pos.presentationsOf(p).length > 0 && pos.categories.some((c) => c.id === p.categoryId);
  const seasonal = pos.productsAll.filter((p) => p.seasonal && sellable(p));
  // La búsqueda recorre toda la carta vendible, sin importar la categoría elegida.
  const words = searchWords(query);
  const searching = words.length > 0;
  const catName = (id: string) => pos.categories.find((c) => c.id === id)?.name ?? '';
  const found = searching
    ? pos.productsAll.filter((p) => sellable(p) && matchesSearch(`${p.name} ${catName(p.categoryId)}`, words))
    : [];
  const shown = searching ? found : season ? seasonal : pos.products;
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
              <div className="text-[13px] text-muted flex flex-wrap items-center gap-1 tnum">
                {o.guests && (
                  // Personas editables: llega alguien más o alguien no consume.
                  <span className="inline-flex items-center gap-1 rounded-full border border-line bg-card pl-1 pr-1 mr-1">
                    <button onClick={() => pos.setPeople(peopleOf(o.guests!) - 1)} disabled={peopleOf(o.guests) <= 1}
                      className="h-8 w-8 grid place-items-center rounded-full hover:bg-sunk disabled:opacity-30" aria-label="Una persona menos"><Minus size={14} /></button>
                    <span className="inline-flex items-center gap-1 px-1 font-semibold text-ink" aria-live="polite"><Users size={13} /> {guestsLabel(o.guests)}</span>
                    <button onClick={() => pos.setPeople(peopleOf(o.guests!) + 1)} disabled={peopleOf(o.guests) >= 99}
                      className="h-8 w-8 grid place-items-center rounded-full hover:bg-sunk disabled:opacity-30" aria-label="Una persona más"><Plus size={14} /></button>
                  </span>
                )}
                {o.table != null && (
                  <button onClick={() => setMoving(true)} className="inline-flex items-center gap-1 rounded-full border border-line bg-card h-8 px-2.5 mr-1 font-semibold text-ink hover:bg-sunk">
                    <ArrowRightLeft size={13} /> Cambiar o juntar mesa
                  </button>
                )}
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

        <label className="relative block mb-3">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" aria-label="Buscar producto" placeholder="Buscar producto en toda la carta" value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
            className="w-full min-h-[48px] rounded-xl border border-line bg-card pl-10 pr-12 [&::-webkit-search-cancel-button]:hidden" />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Borrar búsqueda"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 h-10 w-10 grid place-items-center rounded-lg text-muted hover:bg-sunk">
              <X size={18} />
            </button>
          )}
        </label>

        {/* Todas las categorías a la vista, en varias líneas: en una fila deslizable las últimas quedaban escondidas. */}
        <nav className="flex flex-wrap gap-2 pb-3 mb-2" aria-label="Categorías">
          {seasonal.length > 0 && (
            <CategoryTile active={!searching && season} onClick={() => { setQuery(''); setSeason(true); }} icon={Sparkles} label="Temporada" count={seasonal.length} />
          )}
          {pos.categories.map((c) => {
            const count = pos.productsAll.filter((p) => p.categoryId === c.id && sellable(p)).length;
            // Promociones está siempre, aunque hoy no haya ninguna.
            if (count === 0 && c.id !== PROMO_CATEGORY_ID) return null;
            return (
              <CategoryTile key={c.id} active={!searching && !season && pos.category === c.id} onClick={() => { setQuery(''); setSeason(false); pos.setCategory(c.id); }}
                icon={categoryIcon(c) ?? LayoutGrid} label={c.name} count={count} />
            );
          })}
        </nav>

        {searching && (
          <p className="mb-3 text-sm text-muted" aria-live="polite">
            {found.length === 1 ? '1 producto' : `${found.length} productos`} para «{query.trim()}»
          </p>
        )}

        {!searching && !season && pos.lines.length > 0 && (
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
            {searching ? 'No hay productos con ese nombre.' : !season && pos.category === PROMO_CATEGORY_ID ? 'Hoy no hay promociones. Se arman en Carta, pestaña Promociones.' : 'No hay productos para mostrar.'}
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
      {moving && <MoveTableSheet pos={pos} onClose={() => setMoving(false)} />}
      <Sheet open={sheet} onClose={() => setSheet(false)} title={`Comanda · ${pos.label(o)}`}>
        <div className="-mx-5 -mb-4"><OrderPanel pos={pos} embedded onDone={() => setSheet(false)} /></div>
      </Sheet>
    </div>
  );
}

/**
 * Elegir otra mesa para la comanda abierta. Una mesa libre recibe la comanda tal cual;
 * una ocupada se junta: sus productos y personas quedan en una sola comanda para cobrar junta.
 */
function MoveTableSheet({ pos, onClose }: { pos: POS; onClose: () => void }) {
  const o = pos.active!;
  const [join, setJoin] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const others = pos.tables.filter((t) => t.n !== o.table);
  const go = async (table: number) => {
    setBusy(true);
    const ok = await pos.moveTo(table);
    setBusy(false);
    if (ok) onClose();
  };
  if (join != null) {
    const target = pos.tables.find((t) => t.n === join)?.order;
    const people = (target?.guests ? peopleOf(target.guests) : 0) + (o.guests ? peopleOf(o.guests) : 0);
    return (
      <Sheet open onClose={() => setJoin(null)} title={`¿Juntar con la mesa ${join}?`}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setJoin(null)}>Volver</GhostButton>
            <PrimaryButton loading={busy} loadingText="Juntando…" onClick={() => go(join)}>Juntar mesas</PrimaryButton>
          </div>
        }
      >
        <p className="pb-2">
          Los productos de la <strong>mesa {o.table}</strong> pasan a la <strong>mesa {join}</strong> y quedan en una sola comanda
          {people > 0 && <> de <strong>{people} {people === 1 ? 'persona' : 'personas'}</strong></>}. La mesa {o.table} queda libre.
        </p>
        <p className="text-muted text-sm">Al cobrar se puede dividir el pago en dos medios.</p>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} title={`Cambiar la mesa ${o.table}`}>
      <p className="pb-3 text-muted text-sm">Elige una mesa libre para mover la comanda, o una ocupada para juntarlas en una sola cuenta.</p>
      {others.length === 0 && <p className="text-muted">No hay otras mesas.</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pb-2">
        {others.map((t) => (
          <button key={t.n} disabled={busy} onClick={() => (t.order ? setJoin(t.n) : go(t.n))}
            className={cx('min-h-[72px] rounded-2xl border-2 p-3 text-left transition disabled:opacity-50',
              t.order ? 'border-copper/50 bg-copper/5 hover:bg-copper/10' : 'border-moss/40 bg-moss-soft hover:border-moss')}>
            <span className="block font-bold">Mesa {t.n}</span>
            <span className={cx('block text-[13px] font-semibold tnum', t.order ? 'text-copper' : 'text-moss')}>
              {t.order
                ? <>Juntar{t.order.guests ? ` · ${guestsLabel(t.order.guests)}` : ''} · {clp(pos.totalOf(t.order.id))}</>
                : 'Libre · mover aquí'}
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
