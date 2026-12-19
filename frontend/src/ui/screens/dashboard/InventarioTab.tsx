import type { DashboardInventory, InventoryLoss } from '@rukafe/domain/api';
import { daysBetween, fmtDay } from '@rukafe/domain/rules/dates';
import { fmtQty } from '@rukafe/domain/rules/inventory';
import { clp } from '@rukafe/domain/rules/pricing';
import { Badge, Card } from '../../components/ui';
import { ChartTitle, KpiTile, pct } from './parts';

const sum = (rows: InventoryLoss[]) => rows.reduce((total, r) => total + r.value, 0);

const expiryText = (days: number) => (days < 0 ? 'Vencido' : days === 0 ? 'Vence hoy' : days === 1 ? 'Mañana' : `En ${days} días`);

export function InventarioTab({ inv, today }: { inv: DashboardInventory; today: string }) {
  const losses = sum(inv.losses);
  const shortages = sum(inv.shortages);
  const lossRows = [...inv.losses, ...inv.shortages].sort((a, b) => b.value - a.value);
  return (
    <>
      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3 mb-4">
        <KpiTile hero label="Valor del stock" value={clp(inv.stockValue)} className="col-span-2"><span>Hoy, al costo de compra</span></KpiTile>
        <KpiTile label="Mermas del período" value={clp(losses)}><span>{inv.losses.length ? `${inv.losses.length} registros` : 'Sin mermas'}</span></KpiTile>
        <KpiTile label="Faltantes al cobrar" value={clp(shortages)}><span>{inv.shortages.length ? 'Al último costo de compra' : 'Sin faltantes'}</span></KpiTile>
        <KpiTile label="Compras del período" value={clp(inv.purchases)}>
          <span>{inv.revenue ? `${pct(inv.purchases / inv.revenue)} de la venta (${clp(inv.revenue)})` : 'Sin ventas en el período'}</span>
        </KpiTile>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <ChartTitle title="Lotes por vencer" hint="Próximos 7 días, con lo que queda en cada lote. No depende del período." />
          {inv.expiring.length === 0 ? (
            <p className="text-muted text-sm">Nada por vencer en los próximos 7 días.</p>
          ) : (
            <ul className="divide-y divide-line">
              {inv.expiring.map((l) => {
                const days = daysBetween(today, l.expires);
                return (
                  <li key={l.lotId} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm tnum">
                    <span className="font-semibold">{l.name}</span>
                    <span className="flex items-center gap-2 text-muted">
                      {fmtQty(l.qty, l.unit)} · {clp(l.value)}
                      <Badge tone={days <= 2 ? 'bad' : 'warn'}>{expiryText(days)} · {fmtDay(l.expires)}</Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <ChartTitle title="Insumos bajo mínimo" hint="Stock de hoy menor o igual al mínimo. No depende del período." />
          {inv.low.length === 0 ? (
            <p className="text-muted text-sm">Todos los insumos están sobre su mínimo.</p>
          ) : (
            <ul className="divide-y divide-line">
              {inv.low.map((i) => (
                <li key={i.ingredientId} className="py-2.5 flex justify-between gap-2 text-sm tnum">
                  <span className="font-semibold">{i.name}</span>
                  <span className="text-muted">quedan {fmtQty(i.stock, i.unit)} · mínimo {fmtQty(i.minStock, i.unit)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <ChartTitle title="Mermas y faltantes" hint="Lo que se botó o faltó en el período, con su motivo y su costo." />
          {lossRows.length === 0 ? (
            <p className="text-muted text-sm">Sin mermas ni faltantes en este período.</p>
          ) : (
            <ul className="divide-y divide-line">
              {lossRows.map((l) => (
                <li key={`${l.ingredientId}-${l.reason}`} className="py-2.5 flex flex-wrap justify-between gap-2 text-sm tnum">
                  <span><span className="font-semibold">{l.name}</span> <span className="text-muted">· {l.reason}</span></span>
                  <span className="text-muted">{fmtQty(l.qty, l.unit)} · <span className="font-semibold text-ink">{clp(l.value)}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
