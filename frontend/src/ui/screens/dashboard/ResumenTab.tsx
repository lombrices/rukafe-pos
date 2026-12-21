import { useState } from 'react';
import { AlertTriangle, CalendarClock, ChevronDown, PackageMinus, Receipt, Trash2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ApiSale, DashboardInventory, DashboardOverview } from '@rukafe/domain/api';
import type { PaymentMethod } from '@rukafe/domain/types';
import { fmtDay, WEEKDAYS } from '@rukafe/domain/rules/dates';
import { clp } from '@rukafe/domain/rules/pricing';
import type { DashboardState } from '../../../application/hooks/useDashboard';
import { Card, cx, ErrorBanner, GhostButton, Sheet, Spinner } from '../../components/ui';
import { axisProps, BarList, ChartTip, ChartTitle, COPPER, Delta, GREEN, GRID, KpiTile, pct, short } from './parts';

export const PAY_LABEL: Record<PaymentMethod, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
/** IVA de Chile, para estimar el neto de lo vendido. */
const IVA = 0.19;

export function ResumenTab({ d, o, inv }: { d: DashboardState; o: DashboardOverview; inv?: DashboardInventory }) {
  const s = o.current;
  const p = o.previous;
  const label = d.period.compareLabel;
  const hasPeople = s.perPerson != null;
  const peak = o.byHour.reduce((m, h) => (h.revenue > m.revenue ? h : m), o.byHour[0]);
  const hours = o.byHour.map((h) => ({ name: `${h.hour}:00`, hour: h.hour, value: h.revenue }));
  const weekdays = o.byWeekday.map((w) => ({ name: WEEKDAYS[w.weekday].slice(0, 3), weekday: w.weekday, value: w.avg }));

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-4">
        <KpiTile hero label="Ventas" value={clp(s.revenue)} className="col-span-2 md:col-span-3 xl:col-span-2">
          <Delta hero now={s.revenue} prev={p.revenue} label={label} />
        </KpiTile>
        <KpiTile label="Tickets" value={String(s.tickets)}><Delta now={s.tickets} prev={p.tickets} /></KpiTile>
        <KpiTile label="Ticket promedio" value={clp(s.avgTicket)}><Delta now={s.avgTicket} prev={p.avgTicket} /></KpiTile>
        <KpiTile label="Venta por persona" value={hasPeople ? clp(s.perPerson ?? 0) : '—'}>
          {hasPeople ? <><Delta now={s.perPerson ?? 0} prev={p.perPerson} /><span>· {s.people} en mesa</span></> : <span>Sin ventas en mesa</span>}
        </KpiTile>
        <KpiTile label="Margen bruto" value={clp(s.margin)} sub={pct(s.marginPct)}>
          <Delta now={s.margin} prev={p.margin} />
        </KpiTile>
      </div>

      {o.incompleteCostSales > 0 && (
        <div className="mb-4 rounded-2xl bg-honey-soft text-honey px-4 py-3 text-sm font-semibold flex items-start gap-2">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <span>
            En {o.incompleteCostSales === 1 ? '1 venta' : `${o.incompleteCostSales} ventas`} faltó stock al cobrar: ese consumo no tiene costo y el margen sale más alto de lo real.
          </span>
        </div>
      )}

      {inv && <InventoryAlerts inv={inv} onOpen={() => d.setTab('inventario')} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <ChartTitle title="Venta por hora" hint={peak && peak.revenue > 0 ? `La hora más fuerte es a las ${peak.hour}:00.` : 'Sin ventas en este período.'} />
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hours} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
                <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 4" />
                <XAxis dataKey="hour" {...axisProps} interval={0} />
                <YAxis {...axisProps} tickFormatter={short} width={48} />
                <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(22,48,43,.06)' }} labelFormatter={(h) => `${h}:00`} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={34}>
                  {hours.map((h) => <Cell key={h.hour} fill={h.hour === peak?.hour && h.value > 0 ? COPPER : GREEN} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <ChartTitle title="Promedio por día de la semana"
            hint={`${fmtDay(o.weekdayFrom)} a ${fmtDay(o.weekdayTo)}. El día más flojo es buen candidato para una promo.`} />
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekdays} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
                <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 4" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} tickFormatter={short} width={48} />
                <Tooltip content={<ChartTip closedText="Cerrado" />} cursor={{ fill: 'rgba(22,48,43,.06)' }} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {weekdays.map((w) => <Cell key={w.weekday} fill={w.weekday === o.slowWeekday ? COPPER : GREEN} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <PaymentsCard o={o} />
        <ModesCard o={o} />
      </div>

      <RecentSales d={d} />
    </>
  );
}

/** Avisos de inventario: por vencer, bajo mínimo y mermas del período; llevan a la pestaña Inventario. */
function InventoryAlerts({ inv, onOpen }: { inv: DashboardInventory; onOpen: () => void }) {
  const expiringValue = inv.expiring.reduce((sum, l) => sum + l.value, 0);
  const lossValue = inv.losses.reduce((sum, l) => sum + l.value, 0);
  const alerts = [
    { key: 'vence', icon: CalendarClock, title: 'Por vencer en 7 días', active: inv.expiring.length > 0,
      text: inv.expiring.length ? `${inv.expiring.length} ${inv.expiring.length === 1 ? 'lote' : 'lotes'} · ${clp(expiringValue)}` : 'Nada por vencer' },
    { key: 'minimo', icon: PackageMinus, title: 'Bajo mínimo', active: inv.low.length > 0,
      text: inv.low.length ? `${inv.low.length} ${inv.low.length === 1 ? 'insumo' : 'insumos'} por comprar` : 'Todo sobre el mínimo' },
    { key: 'mermas', icon: Trash2, title: 'Mermas del período', active: lossValue > 0,
      text: lossValue > 0 ? clp(lossValue) : 'Sin mermas' },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-3 mb-4">
      {alerts.map(({ key, icon: Icon, title, active, text }) => (
        <button key={key} onClick={onOpen}
          className={cx('rounded-2xl p-4 text-left flex items-center gap-3 border min-h-[72px]',
            active ? 'bg-copper-soft border-copper/30' : 'bg-card border-line hover:bg-sunk')}>
          <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', active ? 'bg-copper text-white' : 'bg-sunk text-muted')}>
            <Icon size={20} />
          </span>
          <span>
            <span className="block text-[13px] font-semibold text-muted">{title}</span>
            <span className="block font-bold tnum">{text}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function PaymentsCard({ o }: { o: DashboardOverview }) {
  const paid = (Object.entries(o.payments) as Array<[PaymentMethod, number]>).sort((a, b) => b[1] - a[1]);
  const total = paid.reduce((sum, [, amount]) => sum + amount, 0) || 1;
  const docs = [
    { key: 'boleta', label: 'Boletas', ...o.documents.boleta },
    { key: 'factura', label: 'Facturas', ...o.documents.factura },
  ];
  const docTotal = docs.reduce((sum, x) => sum + x.total, 0);
  return (
    <Card>
      <ChartTitle title="Medios de pago" hint="Incluye propinas." />
      <BarList empty="Sin pagos en este período."
        rows={paid.map(([medio, amount]) => ({ key: medio, label: PAY_LABEL[medio], detail: `${clp(amount)} · ${pct(amount / total)}`, value: amount }))} />
      <div className="mt-5">
        <ChartTitle title="Boleta o factura" hint={docTotal ? `Neto estimado ${clp(Math.round(docTotal / (1 + IVA)))} · IVA ${clp(docTotal - Math.round(docTotal / (1 + IVA)))}` : undefined} />
        <ul className="space-y-2">
          {docs.map((x) => (
            <li key={x.key} className="flex justify-between gap-2 text-sm">
              <span className="font-semibold">{x.label}</span>
              <span className="text-muted tnum">{x.tickets} · {clp(x.total)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function ModesCard({ o }: { o: DashboardOverview }) {
  const s = o.current;
  const p = o.previous;
  const tickets = s.tickets || 1;
  return (
    <Card>
      <ChartTitle title="Propinas" />
      <div className="flex items-end justify-between gap-2">
        <div className="font-display text-[26px] font-extrabold tnum leading-none">{clp(s.tips)}</div>
        <div className="text-sm text-muted tnum flex items-center gap-1">
          {s.revenue ? `${pct(s.tips / s.revenue)} de la venta` : ''} <Delta now={s.tips} prev={p.tips} />
        </div>
      </div>
      <div className="mt-5">
        <ChartTitle title="Servir o llevar" />
        <BarList empty="Sin ventas en este período."
          rows={(['servir', 'llevar'] as const).filter((m) => s.modes[m].tickets > 0).map((m) => ({
            key: m, label: m === 'servir' ? 'Servir en mesa' : 'Para llevar',
            detail: `${s.modes[m].tickets} tickets · ${pct(s.modes[m].tickets / tickets)} · ${clp(s.modes[m].revenue)}`,
            value: s.modes[m].revenue,
          }))} />
      </div>
    </Card>
  );
}

/** Últimas ventas del período, plegadas: anular es tarea de la dueña y no se usa todos los días. */
export function RecentSales({ d, alwaysOpen = false, canCancel = true }: { d: DashboardState; alwaysOpen?: boolean; canCancel?: boolean }) {
  const [opened, setOpen] = useState(false);
  const open = alwaysOpen || opened;
  const [cancelling, setCancelling] = useState<ApiSale | null>(null);
  const sales = d.recent.data ?? [];
  const sameDay = d.period.from === d.period.to;
  return (
    <Card className={alwaysOpen ? undefined : 'mt-4'}>
      {alwaysOpen ? (
        <div className="flex items-center justify-between gap-2 min-h-[44px]">
          <span className="flex items-center gap-2">
            <Receipt size={20} />
            <span className="font-display text-lg font-bold">Ventas {sameDay ? 'del día' : 'del período'}</span>
          </span>
          <span className="text-sm text-muted tnum">{sales.length} {sales.length === 1 ? 'venta' : 'ventas'}</span>
        </div>
      ) : (
        <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-2 min-h-[44px]" aria-expanded={open}>
          <span className="flex items-center gap-2">
            <Receipt size={20} />
            <span className="font-display text-lg font-bold">Últimas ventas {sameDay ? 'del día' : 'del período'}</span>
          </span>
          <ChevronDown size={20} className={cx('transition-transform', open && 'rotate-180')} />
        </button>
      )}
      {open && (
        <div className="mt-3">
          <ErrorBanner message={d.cancelError} />
          {sales.length === 0 ? (
            <p className="text-muted text-sm flex items-center gap-2">{d.recent.isPending ? <><Spinner size={16} /> Cargando ventas…</> : 'Todavía no hay ventas en este período.'}</p>
          ) : (
            <ul className="divide-y divide-line">
              {sales.map((r) => (
                <li key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm tnum">
                  <span className={cx('text-muted whitespace-nowrap', sameDay ? 'w-12' : 'w-32')}>{sameDay ? r.at.slice(11, 16) : `${fmtDay(r.at.slice(0, 10))} · ${r.at.slice(11, 16)}`}</span>
                  <span className="flex-1 min-w-[10rem]">{r.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</span>
                  <span className="text-muted">{r.label ? `${r.label} · ` : ''}{r.payments.map((x) => PAY_LABEL[x.medio].toLowerCase()).join(' + ')}{r.tip ? ` · propina ${clp(r.tip)}` : ''}</span>
                  <span className="font-semibold w-20 text-right">{clp(r.total)}</span>
                  {canCancel && <button onClick={() => setCancelling(r)} className="min-h-[36px] rounded-lg px-2 text-[13px] font-semibold text-tomato hover:bg-tomato-soft">Anular</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Sheet
        open={cancelling != null}
        onClose={() => setCancelling(null)}
        title={`¿Anular la venta N° ${cancelling?.numero ?? ''}?`}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setCancelling(null)}>No, volver</GhostButton>
            <button disabled={d.cancelling} aria-busy={d.cancelling || undefined} className="min-h-[52px] rounded-2xl bg-tomato text-white font-bold disabled:opacity-50 flex items-center justify-center gap-2"
              onClick={async () => { if (cancelling) { try { await d.cancelSale(cancelling.id); } catch { /* el aviso queda en pantalla */ } } setCancelling(null); }}>
              {d.cancelling ? <><Spinner size={18} /> Anulando…</> : 'Sí, anular'}
            </button>
          </div>
        }
      >
        <p className="pb-2 text-muted">{cancelling && `${cancelling.label ?? ''} · ${clp(cancelling.total)}. `}La venta queda anulada (no se borra) y los insumos vuelven a sus lotes.</p>
      </Sheet>
    </Card>
  );
}
