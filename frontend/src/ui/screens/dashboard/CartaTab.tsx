import { useState } from 'react';
import type { DashboardMenu, MenuMetric } from '@rukafe/domain/api';
import { clp } from '@rukafe/domain/rules/pricing';
import { Badge, Card, cx, Segmented } from '../../components/ui';
import { BarList, ChartTitle, pct } from './parts';

type RankBy = 'unidades' | 'margen';
const RANK_LIMIT = 10;

const metricRows = (rows: MenuMetric[]) => {
  const total = rows.reduce((sum, r) => sum + r.revenue, 0) || 1;
  return rows.map((r) => ({
    key: r.id ?? r.name, label: r.name, value: r.revenue,
    detail: `${r.units} u · ${clp(r.revenue)} · ${pct(r.revenue / total)} · margen ${clp(r.margin)}`,
  }));
};

export function CartaTab({ m }: { m: DashboardMenu }) {
  const [rankBy, setRankBy] = useState<RankBy>('unidades');
  const ranked = [...m.products].sort((a, b) => (rankBy === 'unidades' ? b.units - a.units : b.margin - a.margin));
  const top = ranked.slice(0, RANK_LIMIT);
  const bottom = ranked.length > RANK_LIMIT ? ranked.slice(-3).reverse() : [];
  const losing = m.products.filter((p) => p.margin < 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <ChartTitle title="Productos más vendidos"
          hint={rankBy === 'unidades' ? 'Por unidades vendidas.' : 'Por margen (venta menos costo de insumos).'}
          right={<Segmented<RankBy> id="ranking" value={rankBy} onChange={setRankBy}
            options={[{ value: 'unidades', label: 'Unidades' }, { value: 'margen', label: 'Margen' }]} />} />
        <BarList highlightFirst empty="Sin ventas en este período."
          rows={top.map((p) => ({
            key: p.id ?? p.name, label: p.name,
            value: rankBy === 'unidades' ? p.units : p.margin,
            detail: `${p.units} u · ${clp(p.revenue)} · margen ${clp(p.margin)}`,
          }))} />
        {bottom.length > 0 && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-muted mb-2">Los que menos {rankBy === 'unidades' ? 'se venden' : 'dejan'}</h3>
            <ul className="space-y-1.5 text-sm">
              {bottom.map((p) => (
                <li key={p.id ?? p.name} className="flex justify-between gap-2">
                  <span className="truncate">{p.name}</span>
                  <span className="text-muted tnum shrink-0">{p.units} u · margen {clp(p.margin)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {losing.length > 0 && (
          <p className="mt-4 text-sm text-tomato font-semibold">
            Se venden bajo su costo: {losing.map((p) => p.name).join(', ')}. Revisa precio o receta.
          </p>
        )}
      </Card>

      <Card>
        <ChartTitle title="Productos sin ventas" hint="Activos en la carta y sin ventas en este período. Candidatos a cambiar o sacar." />
        {m.unsold.length === 0 ? (
          <p className="text-muted text-sm">Todos los productos activos se vendieron.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {m.unsold.map((p) => <Badge key={p.id}>{p.name} <span className="font-normal">· {p.category}</span></Badge>)}
          </div>
        )}
      </Card>

      <Card>
        <ChartTitle title="Venta por categoría" />
        <BarList empty="Sin ventas en este período." rows={metricRows(m.categories)} />
      </Card>

      <Card>
        <ChartTitle title="Venta por línea" hint="Especialidad, Marley y el resto de la carta. Las promociones van aparte." />
        <BarList empty="Sin ventas en este período." rows={metricRows(m.lines)} />
      </Card>

      <Card>
        <ChartTitle title="Adicionales más pedidos" />
        <BarList empty="Sin adicionales en este período."
          rows={m.options.map((o) => ({ key: o.name, label: o.name, value: o.units, detail: `${o.units} · ${clp(o.revenue)}` }))} />
        <div className="mt-5">
          <ChartTitle title="Tamaños más pedidos" />
          <BarList empty="Sin ventas en este período."
            rows={m.sizes.map((s) => ({ key: s.name, label: s.name, value: s.units, detail: `${s.units} u · ${clp(s.revenue)}` }))} />
        </div>
      </Card>

      <Card>
        <ChartTitle title="Promociones" hint="Lo que vendió cada promoción en el período." />
        {m.promotions.length === 0 ? (
          <p className="text-muted text-sm">Sin promociones vendidas en este período.</p>
        ) : (
          <ul className="divide-y divide-line">
            {m.promotions.map((p) => (
              <li key={p.id ?? p.name} className="py-2.5 flex flex-wrap justify-between gap-2 text-sm tnum">
                <span className="font-semibold">{p.name}</span>
                <span className="text-muted">
                  {p.units} u en {p.tickets} {p.tickets === 1 ? 'ticket' : 'tickets'} · {clp(p.revenue)} ·{' '}
                  <span className={cx(p.margin < 0 && 'text-tomato font-semibold')}>margen {clp(p.margin)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
