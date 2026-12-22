import { useEffect, useRef, useState } from 'react';
import {
  BookOpen, Check, ChevronDown, Coffee, Copy, CupSoda, Eye, EyeOff, FlaskConical, Pencil, Percent, Plus, PlusCircle, ShoppingBag, Sparkles, Trash2, Utensils, X,
} from 'lucide-react';
import type { Ingredient, Mode, OptionGroup, Presentation, Product, ProductDraft, RecipeLine, Unit } from '@rukafe/domain/types';
import { useCatalog, type CatalogFilter } from '../../application/hooks/useCatalog';
import { buildRecipe, CUP_IDS, cupOf, priceRange, productProblems, type CupId, type CupIngredients } from '@rukafe/domain/rules/catalog';
import { fmtQty } from '@rukafe/domain/rules/inventory';
import { clp, recipeCost } from '@rukafe/domain/rules/pricing';
import { Badge, Card, cx, GhostButton, PrimaryButton, ScreenHeader, Segmented, Sheet, Switch, ErrorBanner, LoadState, useBusy } from '../components/ui';
import { inputCls, PriceInput } from '../components/form';
import { PromotionsPanel } from './PromotionsPanel';

type Catalog = ReturnType<typeof useCatalog>;

/** Confirma antes de eliminar una categoría junto con todos sus productos. */
function DeleteCategorySheet({ cat, category, onClose, onDeleted }: {
  cat: Catalog; category: { id: string; name: string }; onClose: () => void; onDeleted: () => void;
}) {
  const products = cat.productsOf(category.id, 'todo');
  const busy = products.filter((p) => cat.inOpenOrders(p));
  const names = products.slice(0, 6).map((p) => p.name).join(', ') + (products.length > 6 ? ` y ${products.length - 6} más` : '');
  return (
    <Sheet open onClose={onClose} title={`¿Eliminar ${category.name}?`}
      footer={
        <div className="flex gap-2">
          <GhostButton className="flex-1 min-h-[52px]" onClick={onClose}>Cancelar</GhostButton>
          <button className="flex-1 min-h-[52px] rounded-2xl bg-tomato text-white font-bold hover:bg-tomato-600 disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={busy.length > 0}
            onClick={() => { onClose(); onDeleted(); void cat.removeCategory(category.id); }}>
            {products.length > 0 ? `Eliminar con ${products.length} ${products.length === 1 ? 'producto' : 'productos'}` : 'Eliminar'}
          </button>
        </div>
      }
    >
      <div className="space-y-2">
        {products.length > 0
          ? <p>Se elimina la categoría y <strong>todos sus productos</strong>: {names}. No se puede deshacer.</p>
          : <p>La categoría está vacía. Se elimina de la carta.</p>}
        <p className="text-muted">Las ventas pasadas no cambian.</p>
        {busy.length > 0 && (
          <p className="text-tomato font-semibold">
            {busy.map((p) => p.name).join(', ')} {busy.length === 1 ? 'está' : 'están'} en una comanda abierta. Ciérrala o cancélala antes de eliminar la categoría.
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** "$3.000" o "$3.000 a $3.500"; "—" si no se vende en esa modalidad. */
const rangeLabel = (p: Product, mode: Mode) => {
  const r = priceRange(p, mode);
  if (!r) return '—';
  return r.min === r.max ? clp(r.min) : `${clp(r.min)} a ${clp(r.max)}`;
};

export function CartaScreen() {
  const cat = useCatalog();
  const [selected, setSelected] = useState(cat.categories[0]?.id ?? '');
  const [tab, setTab] = useState<'productos' | 'adicionales' | 'promociones'>('productos');
  const [filter, setFilter] = useState<CatalogFilter>('todo');
  const [editing, setEditing] = useState<ProductDraft | null>(null);
  const [newCat, setNewCat] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [group, setGroup] = useState<OptionGroup | null>(null);
  const [deletingCat, setDeletingCat] = useState<{ id: string; name: string } | null>(null);
  /** Con un filtro activo solo se ven las categorías que tienen productos de ese tipo. */
  const visible = cat.categories.filter((c) => {
    const n = cat.countOf(c.id);
    return filter === 'todo' || (filter === 'temporada' ? n.seasonal > 0 : n.total - n.seasonal > 0);
  });
  const current = visible.find((c) => c.id === selected) ?? visible[0];
  const products = current ? cat.productsOf(current.id, filter) : [];
  const count = current ? cat.countOf(current.id) : undefined;

  const createCategory = async () => {
    if (!newCat?.trim()) return;
    const name = newCat;
    setNewCat(null);
    setFilter('todo'); // la categoría nueva está vacía: se ve en Toda la carta
    const id = await cat.addCategory(name);
    if (id) setSelected(id);
  };

  const blank = (): ProductDraft => ({
    name: '', categoryId: current?.id ?? '', seasonal: filter === 'temporada', active: true, optionGroupIds: [],
    presentations: [{ id: '', name: 'Unidad', prices: { servir: undefined, llevar: undefined }, recipe: { servir: [] } }],
  });

  if (cat.loading || cat.loadError) return <LoadState loading={cat.loading} error={cat.loadError} />;
  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 pt-4 pb-28 sm:pb-8">
      <ScreenHeader title="Carta" subtitle={cat.canEdit ? 'Lo que cambies aquí se ve al tiro en Vender.' : 'Solo el dueño puede editar la carta.'} />
      {deletingCat && (
        <DeleteCategorySheet cat={cat} category={deletingCat} onClose={() => setDeletingCat(null)}
          onDeleted={() => setSelected(cat.categories.find((c) => c.id !== deletingCat.id)?.id ?? '')} />
      )}
      <ErrorBanner message={cat.error} onClose={cat.dismissError} />

      {/* Pestañas principales: siempre en el mismo lugar, para que la pantalla no salte al cambiar. */}
      <div role="tablist" aria-label="Secciones de la carta" className="mb-5 flex gap-5 sm:gap-6 border-b border-line overflow-x-auto no-scrollbar">
        {([
          { value: 'productos', label: 'Productos', icon: BookOpen, extra: null },
          { value: 'adicionales', label: 'Adicionales', icon: PlusCircle, extra: null },
          { value: 'promociones', label: 'Promociones', icon: Percent, extra: cat.promosToday.length > 0 ? `${cat.promosToday.length} hoy` : null },
        ] as const).map((t) => {
          const on = tab === t.value;
          return (
            <button key={t.value} role="tab" aria-selected={on} onClick={() => setTab(t.value)}
              className={cx('-mb-px min-h-[52px] px-1 shrink-0 flex items-center gap-2 border-b-[3px] text-base font-bold transition-colors',
                on ? 'border-copper text-ink' : 'border-transparent text-muted hover:text-ink')}>
              <t.icon size={18} className="hidden sm:block" /> {t.label}
              {t.extra && <span className="rounded-full bg-copper px-2 py-0.5 text-[12px] font-bold text-white tnum">{t.extra}</span>}
            </button>
          );
        })}
      </div>

      {tab === 'promociones' ? <PromotionsPanel cat={cat} /> : tab === 'adicionales' ? <OptionGroupsPanel cat={cat} onEdit={setGroup} /> : (
      <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-muted">Mostrar</span>
        <Segmented<CatalogFilter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'todo', label: 'Toda la carta' },
            { value: 'siempre', label: 'Siempre' },
            { value: 'temporada', label: <><Sparkles size={16} /> Temporada</> },
          ]}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
        {/* Categorías: lista lateral en tablet y escritorio, fila deslizable en móvil. */}
        <nav aria-label="Categorías de la carta" className="flex md:flex-col gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 md:overflow-visible">
          {visible.map((c) => {
            const n = cat.countOf(c.id);
            const on = current?.id === c.id;
            return (
              <div
                key={c.id}
                className={cx(
                  'shrink-0 min-h-[56px] rounded-2xl border-2 transition flex items-center',
                  on ? 'bg-forest border-forest text-white' : c.hidden ? 'bg-sunk border-line/70 text-muted' : 'bg-card border-line/70 hover:border-forest/40',
                  c.hidden && on && 'opacity-70',
                )}
              >
                <button onClick={() => setSelected(c.id)} aria-current={on ? 'true' : undefined} className="flex-1 min-h-[52px] pl-4 pr-1 py-2 text-left">
                  <span className={cx('block font-semibold', c.hidden && !on && 'text-muted')}>{c.name}</span>
                  <span className={cx('block text-[12px] tnum', on ? 'text-forest-100/80' : 'text-muted')}>
                    {c.hidden ? 'Oculta en Vender · ' : ''}{n.total} {n.total === 1 ? 'producto' : 'productos'}{n.seasonal > 0 && ` · ${n.activeSeasonal}/${n.seasonal} de temporada`}
                  </span>
                </button>
                <button
                  onClick={() => cat.updateCategory(c.id, { hidden: !c.hidden })}
                  aria-pressed={!c.hidden}
                  aria-label={c.hidden ? `Mostrar ${c.name} en Vender` : `Ocultar ${c.name} en Vender`}
                  title={c.hidden ? 'Oculta en Vender: toca para mostrarla' : 'Visible en Vender: toca para ocultarla'}
                  className={cx('mr-1.5 h-11 w-11 shrink-0 grid place-items-center rounded-xl', on ? 'hover:bg-white/10' : 'hover:bg-line/50')}
                >
                  {c.hidden ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            );
          })}
          {newCat == null ? (
            <button
              onClick={() => setNewCat('')}
              className="shrink-0 min-h-[56px] rounded-2xl px-4 border-2 border-dashed border-line text-forest font-semibold flex items-center gap-2 hover:bg-sunk dark:text-forest-100"
            >
              <Plus size={18} /> Nueva categoría
            </button>
          ) : (
            <form
              className="shrink-0 min-w-[240px] rounded-2xl border-2 border-copper bg-card p-2 flex gap-2"
              onSubmit={(e) => { e.preventDefault(); createCategory(); }}
            >
              <input
                autoFocus
                aria-label="Nombre de la categoría"
                placeholder="Ej.: Tortas"
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setNewCat(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-page px-3"
              />
              <button type="submit" disabled={!newCat.trim()} className="h-11 w-11 grid place-items-center rounded-xl bg-copper text-white disabled:opacity-40" aria-label="Crear categoría"><Check size={18} /></button>
              <button type="button" onClick={() => setNewCat(null)} className="h-11 w-11 grid place-items-center rounded-xl hover:bg-sunk" aria-label="Cancelar"><X size={18} /></button>
            </form>
          )}
        </nav>

        <div className="min-w-0 space-y-4">
          {!current && (
            <Card>
              <p className="text-muted text-center py-6">
                {filter === 'temporada' ? 'Todavía no hay productos de temporada. Marca uno como "De temporada" al editarlo.' : 'No hay productos con este filtro.'}
              </p>
            </Card>
          )}
          {current && count && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {renaming != null ? (
                  <form
                    className="flex gap-2 flex-1 min-w-[220px]"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (renaming.trim()) cat.updateCategory(current.id, { name: renaming });
                      setRenaming(null);
                    }}
                  >
                    <input autoFocus aria-label="Nuevo nombre" value={renaming} onChange={(e) => setRenaming(e.target.value)}
                      onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)} className={inputCls} />
                    <button type="submit" className="h-12 w-12 shrink-0 grid place-items-center rounded-xl bg-copper text-white" aria-label="Guardar nombre"><Check size={18} /></button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-2xl font-bold">{current.name}</h2>
                    <button onClick={() => setRenaming(current.name)} className="h-10 w-10 grid place-items-center rounded-xl hover:bg-sunk text-muted" aria-label="Cambiar nombre" title="Cambiar nombre">
                      <Pencil size={16} />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setDeletingCat({ id: current.id, name: current.name })}
                    className="h-11 w-11 grid place-items-center rounded-xl hover:bg-tomato-soft text-tomato" aria-label={`Eliminar categoría ${current.name}`} title="Eliminar categoría"
                  ><Trash2 size={18} /></button>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3">
                <p className="text-sm text-muted">
                  {filter === 'temporada' ? 'Solo productos de temporada.' : filter === 'siempre' ? 'Solo productos que están todo el año.' : 'Todos los productos de la categoría.'}
                </p>
                <PrimaryButton className="!min-h-[48px] shrink-0" onClick={() => setEditing(blank())}><Plus size={18} /> Producto</PrimaryButton>
              </div>

              {products.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-line p-6 text-center text-muted text-sm">
                  {count.total === 0 ? 'Esta categoría todavía no tiene productos.' : 'No hay productos con este filtro.'}
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-line overflow-hidden">
                  {products.map((p) => (
                    <li key={p.id} className={cx('py-3 flex items-center gap-3', p.seasonal && !p.active && 'opacity-60')}>
                      <button onClick={() => setEditing(p)} className="flex-1 text-left rounded-xl -m-1 p-1 hover:bg-sunk/60">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{p.name}</span>
                          {p.lineId && <Badge>{cat.lineName(p.lineId)}</Badge>}
                          {p.seasonal ? <Badge tone="warn"><Sparkles size={13} /> Temporada</Badge> : <Badge tone="good">Siempre</Badge>}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted tnum">
                          <span className="inline-flex items-center gap-1"><Utensils size={13} /> Servir {rangeLabel(p, 'servir')}</span>
                          <span className="inline-flex items-center gap-1"><ShoppingBag size={13} /> Llevar {rangeLabel(p, 'llevar')}</span>
                          <span>{p.presentations.map((x) => x.name).join(' · ')}</span>
                        </div>
                      </button>
                      {p.seasonal && (
                        <div className="flex flex-col items-center gap-0.5">
                          <Switch id={`activo-${p.id}`} label={`${p.active ? 'Quitar' : 'Poner'} ${p.name} en la carta`}
                            checked={p.active} disabled={cat.isUpdatingActive(p.id)} onChange={(v) => { void cat.setActive(p.id, v); }} />
                          <span className="text-[11px] text-muted">{p.active ? 'En carta' : 'Fuera'}</span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

        </div>
      </div>
      </>
      )}

      {editing && <ProductEditor key={editing.id ?? 'nuevo'} cat={cat} draft={editing} onClose={() => setEditing(null)} onRemove={(id) => { void cat.removeProduct(id); }} />}
      {group && <GroupEditor key={group.id || 'nuevo'} cat={cat} group={group} onClose={() => setGroup(null)} />}

    </div>
  );
}

/** Grupo vacío para crear uno nuevo: una opción de ejemplo para empezar a escribir. */
const newGroup = (): OptionGroup => ({ id: '', name: '', min: 0, max: 1, options: [{ id: '', name: '', price: 0, recipe: [] }] });

/** Pestaña Adicionales: grupos de extras (syrups, toppings, variedades) que cada producto puede ofrecer. */
function OptionGroupsPanel({ cat, onEdit }: { cat: Catalog; onEdit: (g: OptionGroup) => void }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Adicionales</h2>
          <p className="text-muted text-sm max-w-prose">
            Extras o variedades que el cliente elige al pedir, como syrups, marshmallow o tipos de té. Primero crea el grupo aquí;
            después, en cada producto, abre <strong>Adicionales</strong> y marca los grupos que ofrece.
          </p>
        </div>
        <PrimaryButton className="!min-h-[48px] shrink-0" onClick={() => onEdit(newGroup())}><Plus size={18} /> Nuevo grupo</PrimaryButton>
      </div>
      {cat.optionGroups.length === 0 && (
        <p className="rounded-xl border border-dashed border-line p-5 text-center text-muted text-sm">No hay adicionales. Crea un grupo si vendes extras, como syrups o toppings.</p>
      )}
      <ul className="divide-y divide-line">
        {cat.optionGroups.map((g) => {
          const n = cat.groupUsage(g.id);
          return (
            <li key={g.id} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold">{g.name}</div>
                <div className="text-[13px] text-muted tnum">
                  {g.options.map((o) => `${o.name} ${o.price > 0 ? clp(o.price) : 'sin costo'}`).join(' · ')}
                  {' · '}hasta {g.max}
                </div>
                <div className={cx('text-[12px] font-semibold', n > 0 ? 'text-forest dark:text-forest-100' : 'text-copper')}>
                  {n > 0 ? (n === 1 ? 'Lo ofrece 1 producto' : `Lo ofrecen ${n} productos`) : 'Ningún producto lo ofrece todavía: asígnalo al editar un producto'}
                </div>
              </div>
              <GhostButton onClick={() => onEdit(g)} disabled={cat.isSavingGroup(g.id)}>
                <Pencil size={16} /> {cat.isSavingGroup(g.id) ? 'Guardando…' : 'Editar'}
              </GhostButton>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const QUICK_SIZES = ['Taza', 'Chico', 'Mediano', 'Grande', 'Porción', 'Entera', 'Simple', 'Doble'];


function ProductEditor({ cat, draft, onClose, onRemove }: { cat: Catalog; draft: ProductDraft; onClose: () => void; onRemove: (id: string) => void }) {
  const [d, setD] = useState<ProductDraft>(draft);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tried, setTried] = useState(false);
  const isNew = !draft.id;
  const problems = productProblems(d);
  const set = (patch: Partial<ProductDraft>) => setD((x) => ({ ...x, ...patch }));
  const setPres = (i: number, patch: Partial<Presentation>) =>
    set({ presentations: d.presentations.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const addPres = (name = '') => {
    // Un tamaño nuevo copia la receta del primero, para no partir de cero.
    const base = d.presentations[0]?.recipe ?? { servir: [] };
    set({ presentations: [...d.presentations, { id: '', name, prices: {}, recipe: base }] });
    setSizesOpen(false);
  };
  // Se cierra solo cuando la API confirma: si falla, lo escrito sigue aquí para reintentar.
  const [saving, run] = useBusy();
  const [saveFailed, setSaveFailed] = useState(false);
  const save = () => {
    setTried(true);
    if (problems.length) return;
    void run(async () => {
      // Un grupo borrado mientras se editaba el producto ya no existe: no se manda.
      const saved = await cat.saveProduct({ ...d, optionGroupIds: d.optionGroupIds.filter((id) => cat.optionGroups.some((g) => g.id === id)) });
      setSaveFailed(saved === undefined);
      if (saved !== undefined) onClose();
    });
  };
  const toggleGroup = (id: string) =>
    set({ optionGroupIds: d.optionGroupIds.includes(id) ? d.optionGroupIds.filter((x) => x !== id) : [...d.optionGroupIds, id] });
  /** Grupo de adicionales que se crea o corrige desde este producto; uno nuevo queda marcado aquí al guardarlo. */
  const [creatingGroup, setCreatingGroup] = useState<OptionGroup | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [sizesOpen, setSizesOpen] = useState(false);
  const [recipeTab, setRecipeTab] = useState(0);
  const multi = d.presentations.length > 1;
  const tab = Math.min(recipeTab, d.presentations.length - 1);
  /** Al quedar un solo tamaño se vuelve a la vista simple de precio. */
  const removePres = (i: number) => {
    const rest = d.presentations.filter((_, j) => j !== i);
    set({ presentations: rest });
    if (rest.length === 1) setSizesOpen(false);
  };
  const used = [...new Set(d.presentations.flatMap((p) => p.recipe.servir.map((l) => l.ingredientId)))];
  const recipeSummary = used.length
    ? `Descuenta ${used.map((id) => cat.ingredients.find((g) => g.id === id)?.name.toLowerCase() ?? id).slice(0, 3).join(', ')}${used.length > 3 ? '…' : ''}`
    : 'No descuenta inventario';
  const groupsSummary = d.optionGroupIds.length
    ? cat.optionGroups.filter((g) => d.optionGroupIds.includes(g.id)).map((g) => g.name).join(', ')
    : 'Ninguno';

  if (creatingGroup) {
    return (
      <GroupEditor cat={cat} group={creatingGroup}
        onClose={() => { setCreatingGroup(null); setGroupsOpen(true); }}
        onSaved={(g) => { if (!creatingGroup.id) set({ optionGroupIds: [...d.optionGroupIds.filter((x) => x !== g.id), g.id] }); }} />
    );
  }

  if (confirmDelete && draft.id) {
    const used = cat.inOpenOrders(draft as Product);
    return (
      <Sheet open onClose={() => setConfirmDelete(false)} title={`¿Eliminar el producto ${draft.name}?`}
        footer={
          <div className="flex gap-2">
            <GhostButton className="flex-1 min-h-[52px]" onClick={() => setConfirmDelete(false)}>No, volver</GhostButton>
            <button className="flex-1 min-h-[52px] rounded-2xl bg-tomato text-white font-bold hover:bg-tomato-600 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={used} onClick={() => { onClose(); onRemove(draft.id!); }}>Sí, eliminar producto</button>
          </div>
        }
      >
        <div className="space-y-2">
          <p><strong>{draft.name}</strong> sale de la carta entero, con sus tamaños y su receta. Las ventas pasadas no cambian.</p>
          {d.optionGroupIds.length > 0 && <p className="text-muted">Si solo quieres quitar o corregir un grupo de adicionales, vuelve y usa el lápiz junto al grupo en «Adicionales».</p>}
          {draft.seasonal && <p className="text-muted">Si es solo por esta temporada, mejor apágalo: vuelve con su precio y su receta.</p>}
          {used && <p className="text-tomato font-semibold">Está en una comanda abierta. Ciérrala o cancélala antes de eliminar este producto.</p>}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'Nuevo producto' : `Editar ${draft.name}`}
      footer={
        <div className="space-y-2">
          {tried && problems.length > 0 && (
            <ul className="text-sm text-tomato font-semibold" role="alert">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          )}
          <div className="flex gap-2">
            <PrimaryButton className="flex-1" onClick={save} loading={saving} loadingText="Guardando…">{isNew ? 'Agregar a la carta' : 'Guardar cambios'}</PrimaryButton>
          </div>
          {saveFailed && cat.error && <p role="alert" className="text-[13px] font-semibold text-tomato">No se guardó: {cat.error}. Tus cambios siguen aquí; inténtalo de nuevo.</p>}
        </div>
      }
    >
      <div className="space-y-6">
        <label className="block">
          <span className="text-sm font-semibold">Nombre</span>
          <input id="producto-nombre" autoFocus={isNew} value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ej.: Torta celestial"
            className={cx(inputCls, 'mt-1 text-lg font-semibold')} />
        </label>

        <div>
          <span className="text-sm font-semibold block mb-1.5">Categoría</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Categoría">
            {cat.categories.map((c) => (
              <button key={c.id} role="radio" aria-checked={d.categoryId === c.id} onClick={() => set({ categoryId: c.id })}
                className={cx('min-h-[40px] rounded-full px-3.5 text-sm font-semibold border transition',
                  d.categoryId === c.id ? 'bg-forest border-forest text-white' : 'border-line hover:bg-sunk')}>
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2 mb-1.5">
            <span className="text-sm font-semibold">{multi ? 'Tamaños y precios' : 'Precio'}</span>
            <span className="text-[12px] text-muted">Vacío = no se vende así</span>
          </div>
          {multi ? (
            <>
              <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_44px] gap-2 text-[12px] font-semibold text-muted px-0.5">
                <span>Tamaño</span>
                <span className="flex items-center gap-1"><Utensils size={12} /> Servir</span>
                <span className="flex items-center gap-1"><ShoppingBag size={12} /> Llevar</span>
                <span />
              </div>
              <ul className="space-y-2 mt-1">
                {d.presentations.map((p, i) => (
                  <li key={i} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_44px] gap-2 items-center">
                    <input aria-label="Nombre del tamaño" value={p.name} onChange={(e) => setPres(i, { name: e.target.value })} placeholder="Ej.: Grande" className={inputCls} />
                    <PriceInput label={`Precio para servir de ${p.name || 'este tamaño'}`} value={p.prices.servir} onChange={(v) => setPres(i, { prices: { ...p.prices, servir: v } })} />
                    <PriceInput label={`Precio para llevar de ${p.name || 'este tamaño'}`} value={p.prices.llevar} onChange={(v) => setPres(i, { prices: { ...p.prices, llevar: v } })} />
                    <button onClick={() => removePres(i)} className="h-11 w-11 grid place-items-center rounded-xl hover:bg-sunk text-muted" aria-label={`Quitar ${p.name || 'tamaño'}`}><X size={18} /></button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[13px] text-muted flex items-center gap-1"><Utensils size={13} /> Para servir</span>
                <PriceInput label="Precio para servir" value={d.presentations[0].prices.servir} onChange={(v) => setPres(0, { prices: { ...d.presentations[0].prices, servir: v } })} />
              </label>
              <label className="block">
                <span className="text-[13px] text-muted flex items-center gap-1"><ShoppingBag size={13} /> Para llevar</span>
                <PriceInput label="Precio para llevar" value={d.presentations[0].prices.llevar} onChange={(v) => setPres(0, { prices: { ...d.presentations[0].prices, llevar: v } })} />
              </label>
            </div>
          )}
          {sizesOpen ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_SIZES.filter((n) => !d.presentations.some((p) => p.name.trim().toLowerCase() === n.toLowerCase())).map((n) => (
                <button key={n} onClick={() => addPres(n)} className="min-h-[36px] rounded-full border border-line px-3 text-[13px] font-semibold hover:bg-sunk flex items-center gap-1">
                  <Plus size={14} /> {n}
                </button>
              ))}
              <button onClick={() => addPres()} className="min-h-[36px] rounded-full border border-dashed border-line px-3 text-[13px] font-semibold hover:bg-sunk flex items-center gap-1">
                <Plus size={14} /> Otro
              </button>
            </div>
          ) : (
            <button onClick={() => setSizesOpen(true)} className="mt-2 min-h-[40px] text-sm font-semibold text-forest dark:text-forest-100 flex items-center gap-1 hover:underline">
              <Plus size={16} /> {multi ? 'Agregar tamaño' : 'Tiene tamaños (porción y entera, mediano y grande…)'}
            </button>
          )}
        </div>

        <div>
          <span className="text-sm font-semibold block mb-1.5">¿Cuándo se vende?</span>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented<'siempre' | 'temporada'>
              value={d.seasonal ? 'temporada' : 'siempre'}
              onChange={(v) => set({ seasonal: v === 'temporada', active: v === 'siempre' ? true : d.active })}
              options={[{ value: 'siempre', label: 'Todo el año' }, { value: 'temporada', label: <><Sparkles size={16} /> De temporada</> }]}
            />
            {d.seasonal && (
              <label className="flex items-center gap-2 text-sm">
                <Switch label="En la carta ahora" checked={d.active} onChange={(v) => set({ active: v })} />
                {d.active ? 'En la carta ahora' : 'Fuera por ahora'}
              </label>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center gap-3 text-[13px] font-semibold text-muted mb-2">
            Opcional <span className="h-px flex-1 bg-line" />
          </div>
          <div className="rounded-2xl border border-line divide-y divide-line overflow-hidden">
            <Disclosure icon={FlaskConical} title="Receta e inventario" summary={recipeSummary}>
              <p className="text-[13px] text-muted mb-3">Insumos clave que se descuentan del inventario por cada unidad vendida. Si no usa ninguno, déjalo vacío.</p>
              {multi && (
                <div className="flex flex-wrap gap-1.5 mb-3" role="tablist" aria-label="Tamaño de la receta">
                  {d.presentations.map((p, i) => (
                    <button key={i} role="tab" aria-selected={recipeTab === i} onClick={() => setRecipeTab(i)}
                      className={cx('min-h-[36px] rounded-full px-3 text-[13px] font-semibold border', recipeTab === i ? 'bg-forest border-forest text-white' : 'border-line hover:bg-sunk')}>
                      {p.name || `Tamaño ${i + 1}`}
                    </button>
                  ))}
                </div>
              )}
              {d.presentations[tab] && (
                <RecipeEditor
                  key={tab}
                  presentation={d.presentations[tab]}
                  ingredients={cat.ingredients}
                  cups={cat.cups}
                  onChange={(recipe) => setPres(tab, { recipe })}
                  onCreateIngredient={cat.createIngredient}
                  createError={cat.error}
                  copyFrom={tab > 0 ? { name: d.presentations[0].name || 'el primero', recipe: d.presentations[0].recipe } : undefined}
                />
              )}
            </Disclosure>

            <Disclosure icon={PlusCircle} title="Adicionales" summary={groupsSummary} defaultOpen={groupsOpen}>
                <p className="text-[13px] text-muted mb-3">Extras o variedades que el cliente puede elegir, como un syrup o un tipo de té. Marca los grupos que ofrece este producto; con el lápiz corriges un grupo (nombre, opciones, precios) o lo eliminas.</p>
                <div className="flex flex-wrap gap-2">
                  {cat.optionGroups.filter((g) => !cat.isUnsavedGroup(g.id)).map((g) => {
                    const on = d.optionGroupIds.includes(g.id);
                    return (
                      <span key={g.id} className={cx('min-h-[44px] rounded-xl border-2 flex items-stretch overflow-hidden', on ? 'border-forest bg-forest text-white' : 'border-line')}>
                        <button onClick={() => toggleGroup(g.id)} aria-pressed={on}
                          className={cx('pl-3 pr-2 text-sm font-semibold flex items-center gap-1.5', on ? 'hover:bg-forest-700' : 'hover:bg-sunk')}>
                          {on && <Check size={16} />} {g.name}
                        </button>
                        <button onClick={() => setCreatingGroup(g)} aria-label={`Editar grupo ${g.name}`} title="Editar grupo"
                          className={cx('px-2.5 grid place-items-center border-l', on ? 'border-white/25 hover:bg-forest-700' : 'border-line text-muted hover:bg-sunk')}>
                          <Pencil size={14} />
                        </button>
                      </span>
                    );
                  })}
                  <button onClick={() => setCreatingGroup(newGroup())}
                    className="min-h-[44px] rounded-xl px-3 text-sm font-semibold border-2 border-dashed border-line text-forest dark:text-forest-100 hover:bg-sunk flex items-center gap-1.5">
                    <Plus size={16} /> Crear grupo nuevo
                  </button>
                </div>
              </Disclosure>

            {cat.lines.length > 0 && (
              <Disclosure icon={Coffee} title="Línea de café" summary={cat.lineName(d.lineId) ?? 'Ninguna'}>
                <Segmented<string>
                  value={d.lineId ?? ''}
                  onChange={(v) => set({ lineId: v || undefined })}
                  options={[{ value: '', label: 'Ninguna' }, ...cat.lines.map((l) => ({ value: l.id, label: l.name }))]}
                />
              </Disclosure>
            )}
          </div>
        </div>

        {!isNew && (
          <div className="pt-2 border-t border-line">
            <button onClick={() => setConfirmDelete(true)} className="min-h-[44px] px-2 -mx-2 rounded-xl flex items-center gap-2 text-sm text-tomato font-semibold hover:bg-tomato-soft">
              <Trash2 size={16} /> Eliminar este producto de la carta
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function GroupEditor({ cat, group, onClose, onSaved }: { cat: Catalog; group: OptionGroup; onClose: () => void; onSaved?: (g: OptionGroup) => void }) {
  const [g, setG] = useState<OptionGroup>(group);
  const valid = g.name.trim() && g.options.length > 0 && g.options.every((o) => o.name.trim());
  const setOpt = (i: number, patch: Partial<OptionGroup['options'][number]>) =>
    setG({ ...g, options: g.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  const isNew = !group.id;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, run] = useBusy();
  const [saveFailed, setSaveFailed] = useState(false);
  const save = () => run(async () => {
    const saved = await cat.saveOptionGroup(g);
    setSaveFailed(saved === undefined);
    if (saved !== undefined) { onSaved?.(saved); onClose(); }
  });
  // Los adicionales nuevos se guardan sin id: el caso de uso les asigna uno a partir del nombre.
  const addOpt = () => setG({ ...g, options: [...g.options, { id: '', name: '', price: 0, recipe: [] }] });
  if (confirmDelete) {
    const n = cat.groupUsage(group.id);
    return (
      <Sheet open onClose={() => setConfirmDelete(false)} title={`¿Eliminar ${group.name}?`}
        footer={
          <div className="flex gap-2">
            <GhostButton className="flex-1 min-h-[52px]" onClick={() => setConfirmDelete(false)}>Cancelar</GhostButton>
            <button className="flex-1 min-h-[52px] rounded-2xl bg-tomato text-white font-bold hover:bg-tomato-600"
              onClick={() => { cat.removeOptionGroup(group.id); onClose(); }}>Eliminar</button>
          </div>
        }
      >
        <p>{n > 0 ? `${n} ${n === 1 ? 'producto deja' : 'productos dejan'} de ofrecer estos adicionales.` : 'Ningún producto lo ofrece.'} Las ventas pasadas no cambian.</p>
      </Sheet>
    );
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'Nuevo grupo de adicionales' : `Adicionales · ${group.name}`}
      footer={
        <div className="space-y-2">
          <div className="flex gap-2">
            {!isNew && (
              <button onClick={() => setConfirmDelete(true)} className="h-[52px] shrink-0 px-4 flex items-center gap-2 rounded-2xl border border-line text-tomato font-semibold hover:bg-tomato-soft">
                <Trash2 size={20} /> Eliminar grupo
              </button>
            )}
            <PrimaryButton className="flex-1" disabled={!valid} loading={saving} loadingText="Guardando…" onClick={save}>{isNew ? 'Crear grupo' : 'Guardar'}</PrimaryButton>
          </div>
          {saveFailed && cat.error && <p role="alert" className="text-[13px] font-semibold text-tomato">No se guardó: {cat.error}. Tus cambios siguen aquí; inténtalo de nuevo.</p>}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-3">
          <label className="block">
            <span className="text-sm font-semibold">Nombre del grupo</span>
            <input autoFocus={isNew} value={g.name} placeholder="Ej.: Variedad de té" onChange={(e) => setG({ ...g, name: e.target.value })} className={cx(inputCls, 'mt-1')} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Máximo</span>
            <input inputMode="numeric" value={g.max} onChange={(e) => setG({ ...g, max: Number(e.target.value.replace(/\D/g, '')) || 1 })} className={cx(inputCls, 'mt-1 tnum')} />
          </label>
        </div>
        <p className="text-[13px] text-muted -mt-2">Siempre es opcional: el cliente puede no elegir nada o hasta {g.max} {g.max === 1 ? 'adicional' : 'adicionales'}. Deja el precio en $0 si no se cobra extra, como una variedad de té.</p>
        <ul className="space-y-2">
          {g.options.map((o, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_120px_44px] gap-2 items-center">
              <input aria-label="Nombre del adicional" value={o.name} placeholder="Ej.: Vainilla" onChange={(e) => setOpt(i, { name: e.target.value })} className={inputCls} />
              <PriceInput label={`Precio de ${o.name || 'el adicional'}`} value={o.price} onChange={(v) => setOpt(i, { price: v ?? 0 })} />
              <button onClick={() => setG({ ...g, options: g.options.filter((_, j) => j !== i) })} disabled={g.options.length === 1}
                className="h-11 w-11 grid place-items-center rounded-xl hover:bg-sunk text-muted disabled:opacity-30" aria-label={`Quitar ${o.name}`}><X size={18} /></button>
            </li>
          ))}
        </ul>
        <GhostButton onClick={addOpt}><Plus size={16} /> Agregar adicional</GhostButton>
      </div>
    </Sheet>
  );
}

const UNIT_LABEL: Record<Ingredient['unit'], string> = { g: 'g', ml: 'ml', u: 'u' };
const CUP_LABEL: Record<CupId, string> = { 'vaso-chico': 'Vaso chico', 'vaso-mediano': 'Vaso mediano', 'vaso-grande': 'Vaso grande' };

/** Receta de un tamaño: insumos con su cantidad y si para llevar suma vaso con tapa. */
function RecipeEditor({ presentation, ingredients, cups, onChange, copyFrom, onCreateIngredient, createError }: {
  presentation: Presentation;
  onCreateIngredient?: (name: string, unit: Unit) => Promise<string | undefined>;
  createError?: string | null;
  ingredients: Ingredient[];
  cups: Partial<CupIngredients>;
  onChange: (r: Presentation['recipe']) => void;
  copyFrom?: { name: string; recipe: Presentation['recipe'] };
}) {
  const lines = presentation.recipe.servir;
  const cup = cupOf(presentation.recipe, cups);
  const sellsTakeaway = presentation.prices.llevar != null;
  const set = (next: RecipeLine[], withCup: CupId | undefined = cup) => onChange(buildRecipe(next, withCup, cups));
  const setLine = (i: number, patch: Partial<RecipeLine>) => set(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const isCup = (id: string) => Object.values(cups).includes(id);
  const choices = (current?: string) => ingredients.filter((g) => !isCup(g.id) && (g.id === current || !lines.some((l) => l.ingredientId === g.id)));
  const unused = choices();
  // Insumo nuevo creado aquí mismo, sin ir a Inventario (p. ej. una kombucha embotellada, en unidades).
  const [newIng, setNewIng] = useState<{ name: string; unit: Unit } | null>(null);
  const [creating, runCreate] = useBusy();
  const [createFailed, setCreateFailed] = useState(false);
  const createIng = () => {
    if (!newIng?.name.trim() || !onCreateIngredient) return;
    void runCreate(async () => {
      const id = await onCreateIngredient(newIng.name, newIng.unit);
      setCreateFailed(!id);
      if (id) { set([...lines, { ingredientId: id, qty: newIng.unit === 'u' ? 1 : 0 }]); setNewIng(null); }
    });
  };
  const cost = recipeCost(sellsTakeaway && cup && cups[cup] ? [...lines, { ingredientId: cups[cup]!, qty: 1 }] : lines, ingredients);
  return (
    <div>
      {lines.length > 0 && (
        <ul className="space-y-2 mb-2">
          {lines.map((l, i) => {
            const ing = ingredients.find((g) => g.id === l.ingredientId);
            const groups = [...new Set(choices(l.ingredientId).map((g) => g.group))];
            return (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_112px_44px] gap-2 items-center">
                <select aria-label="Insumo" value={l.ingredientId} onChange={(e) => setLine(i, { ingredientId: e.target.value })} className={inputCls}>
                  {!ing && <option value="">Elige un insumo</option>}
                  {groups.map((grp) => (
                    <optgroup key={grp} label={grp}>
                      {choices(l.ingredientId).filter((g) => g.group === grp).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </optgroup>
                  ))}
                </select>
                <div className="relative">
                  <input aria-label={`Cantidad de ${ing?.name ?? 'insumo'}`} inputMode="decimal" value={l.qty || ''} placeholder="0"
                    onChange={(e) => setLine(i, { qty: Number(e.target.value.replace(',', '.').replace(/[^\d.]/g, '')) || 0 })}
                    className={cx(inputCls, 'pr-9 tnum')} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{ing ? UNIT_LABEL[ing.unit] : ''}</span>
                </div>
                <button onClick={() => set(lines.filter((_, j) => j !== i))} className="h-11 w-11 grid place-items-center rounded-xl hover:bg-sunk text-muted" aria-label={`Quitar ${ing?.name ?? 'insumo'}`}><X size={18} /></button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={unused.length === 0} onClick={() => set([...lines, { ingredientId: unused[0].id, qty: 0 }])}
          className="min-h-[40px] rounded-full border border-dashed border-line px-3 text-[13px] font-semibold hover:bg-sunk flex items-center gap-1 disabled:opacity-40">
          <Plus size={14} /> Insumo
        </button>
        {onCreateIngredient && !newIng && (
          <button onClick={() => { setNewIng({ name: '', unit: 'u' }); setCreateFailed(false); }}
            className="min-h-[40px] rounded-full border border-dashed border-line px-3 text-[13px] font-semibold text-forest dark:text-forest-100 hover:bg-sunk flex items-center gap-1">
            <Plus size={14} /> Crear insumo nuevo
          </button>
        )}
        {copyFrom && (
          <button onClick={() => onChange(copyFrom.recipe)}
            className="min-h-[40px] rounded-full border border-line px-3 text-[13px] font-semibold hover:bg-sunk flex items-center gap-1">
            <Copy size={14} /> Igual que {copyFrom.name}
          </button>
        )}
      </div>
      {unused.length === 0 && !newIng && (
        <p className="mt-2 text-[13px] text-muted">{lines.length ? 'Ya usaste todos los insumos del inventario.' : 'Todavía no hay insumos en el inventario.'} Crea uno nuevo aquí; después puedes ajustar su mínimo en Inventario.</p>
      )}
      {newIng && (
        <div className="mt-3 rounded-xl border border-line p-3 space-y-3">
          <label className="block">
            <span className="text-sm font-semibold">Nombre del insumo</span>
            <input autoFocus value={newIng.name} onChange={(e) => setNewIng({ ...newIng, name: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') createIng(); }}
              placeholder="Ej.: Kombucha frutos rojos (botella)" className={cx(inputCls, 'mt-1')} />
          </label>
          <div>
            <span className="text-sm font-semibold block mb-1">Se cuenta en</span>
            <Segmented<Unit> value={newIng.unit} onChange={(unit) => setNewIng({ ...newIng, unit })}
              options={[{ value: 'u', label: 'Unidades' }, { value: 'g', label: 'Gramos' }, { value: 'ml', label: 'Mililitros' }]} />
          </div>
          {createFailed && <p role="alert" className="text-[13px] font-semibold text-tomato">No se creó{createError ? `: ${createError}` : ''}. Inténtalo de nuevo.</p>}
          <div className="flex gap-2">
            <GhostButton onClick={() => setNewIng(null)}>Cancelar</GhostButton>
            <PrimaryButton className="flex-1" disabled={!newIng.name.trim()} loading={creating} loadingText="Creando…" onClick={createIng}>Crear y agregar a la receta</PrimaryButton>
          </div>
        </div>
      )}
      {sellsTakeaway && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold flex items-center gap-1.5"><CupSoda size={16} /> Para llevar suma</span>
          <Segmented<string>
            value={cup ?? ''}
            onChange={(v) => set(lines, (v || undefined) as CupId | undefined)}
            options={[{ value: '', label: 'Sin vaso' }, ...CUP_IDS.filter((id) => cups[id] && ingredients.some((g) => g.id === cups[id])).map((id) => ({
              value: id, label: CUP_LABEL[id],
            }))]}
          />
        </div>
      )}
      {lines.length > 0 && (
        <p className="mt-2 text-[12px] text-muted tnum">
          Descuenta {lines.filter((l) => l.qty > 0).map((l) => {
            const g = ingredients.find((x) => x.id === l.ingredientId);
            return g ? `${fmtQty(l.qty, g.unit)} de ${g.name.toLowerCase()}` : '';
          }).filter(Boolean).join(', ') || 'nada todavía'}{sellsTakeaway && cup ? `, más 1 ${CUP_LABEL[cup].toLowerCase()} al llevar` : ''}.
          {cost > 0 && ` Costo de insumos ≈ ${clp(cost)}.`}
        </p>
      )}
    </div>
  );
}

/** Precio en pesos: muestra $ y separador de miles; vacío = no se vende en esa modalidad. */
/** Sección plegable: título y resumen a la vista, el detalle solo al abrirla. */
function Disclosure({ icon: Icon, title, summary, defaultOpen = false, children }: { icon: typeof Coffee; title: string; summary: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const ref = useRef<HTMLDivElement>(null);
  // Si se abre sola (por ejemplo, al volver de crear un grupo), se deja a la vista.
  useEffect(() => { if (defaultOpen) ref.current?.scrollIntoView({ block: 'center' }); }, [defaultOpen]);
  return (
    <div ref={ref} className="bg-card">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full min-h-[60px] px-4 py-2 flex items-center gap-3 text-left hover:bg-sunk/60">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sunk text-forest dark:text-forest-100"><Icon size={18} /></span>
        <span className="flex-1">
          <span className="block font-semibold leading-tight">{title}</span>
          <span className="block text-[13px] text-muted leading-tight truncate">{summary}</span>
        </span>
        <ChevronDown size={20} className={cx('text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="px-4 pb-4 pt-1">{children}</div>}
    </div>
  );
}
