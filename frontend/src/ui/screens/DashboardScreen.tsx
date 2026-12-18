import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Receipt } from 'lucide-react';
import type { ApiSale } from '@rukafe/domain/api';
import type { PaymentMethod } from '@rukafe/domain/types';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from 'recharts';
import { useDashboard, type Range } from '../../application/hooks/useDashboard';
import { fmtDay, WEEKDAYS } from '@rukafe/domain/rules/dates';
import { clp } from '@rukafe/domain/rules/pricing';
import { Card, cx, ErrorBanner, GhostButton, LoadState, ScreenHeader, Segmented, Sheet } from '../components/ui';

const COPPER = '#C86D51';
const GREEN = '#4f8a78';
const GRID = '#dedbd2';
const AXIS = '#7a7e77';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const short = (v: number) => (v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${v}`);

function ChartTip({ active, payload, label, closedText }: TooltipProps<number, string> & { closedText?: string }) {
  if (!active || !payload?.length) return null;
  const v = Number(payload[0].value ?? 0);
  return (
    <div className="rounded-xl bg-forest text-white px-3 py-2 shadow-lg text-sm tnum">
      <div className="text-forest-300 text-[12px]">{label}</div>
      <div className="font-bold">{v === 0 && closedText ? closedText : clp(v)}</div>
    </div>
  );
}

function ChartTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

const axisProps = { tickLine: false, axisLine: false, tick: { fill: AXIS, fontSize: 12 } } as const;

const PAY_LABEL: Record<PaymentMethod, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

export function DashboardScreen() {
  const d = useDashboard();
  const [cancelling, setCancelling] = useState<ApiSale | null>(null);
  if (d.loading || d.loadError) return <LoadState loading={d.loading} error={d.loadError} />;
  return <Dashboard d={d} cancelling={cancelling} setCancelling={setCancelling} />;
}

function Dashboard({ d, cancelling, setCancelling }: { d: ReturnType<typeof useDashboard>; cancelling: ApiSale | null; setCancelling: (s: ApiSale | null) => void }) {
  const paid = (Object.entries(d.payments) as Array<[PaymentMethod, number]>).sort((a, b) => b[1] - a[1]);
  const paidTotal = paid.reduce((sum, [, amount]) => sum + amount, 0) || 1;
  const s = d.summary;
  const p = d.prevSummary;
  const star = d.top[0];
  const maxTop = Math.max(1, ...d.top.map((t) => t.units));
  const peak = d.hours.reduce((m, h) => (h.revenue > m.revenue ? h : m));
  const hours = d.hours.map((h) => ({ name: `${h.hour}:00`, hour: h.hour, value: h.revenue }));
  const weekdays = d.weekdays.map((w) => ({ name: WEEKDAYS[w.weekday].slice(0, 3), weekday: w.weekday, value: w.avg }));

  const kpis = [
    { label: 'Ventas', value: clp(s.revenue), now: s.revenue, prev: p.revenue },
    { label: 'Tickets', value: String(s.tickets), now: s.tickets, prev: p.tickets },
    { label: 'Ticket promedio', value: clp(s.avgTicket), now: s.avgTicket, prev: p.avgTicket },
    { label: 'Propinas', value: clp(s.tips), now: s.tips, prev: p.tips },
    { label: 'Margen bruto', value: clp(s.margin), sub: pct(s.marginPct), now: s.margin, prev: p.margin },
    { label: 'Para llevar', value: pct(s.llevarShare), now: s.llevarShare, prev: p.llevarShare },
  ];

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 pt-4 pb-28 sm:pb-8">
      <ScreenHeader
        title={star ? `${star.name} lidera ${d.range === 'hoy' ? 'hoy' : d.range === '7d' ? 'la semana' : 'el mes'}` : 'Aún no hay ventas hoy'}
        subtitle={`Venta más fuerte a las ${peak.hour}:00. El día más flojo es el ${WEEKDAYS[d.slowWeekday].toLowerCase()}.`}
        actions={
          <Segmented<Range>
            id="rango"
            value={d.range}
            onChange={d.setRange}
            options={[{ value: 'hoy', label: 'Hoy' }, { value: '7d', label: '7 días' }, { value: '28d', label: '28 días' }]}
          />
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-5 xl:grid-cols-7 gap-3 mb-4">
        {kpis.map((k, i) => {
          const delta = k.prev ? (k.now - k.prev) / k.prev : 0;
          const up = delta >= 0;
          const hero = i === 0;
          return (
            <div
              key={k.label}
              className={cx(
                'rounded-2xl p-4 flex flex-col justify-between min-h-[112px]',
                hero ? 'col-span-2 md:col-span-5 xl:col-span-2 bg-forest text-white' : 'bg-card border border-line last:col-span-2 md:last:col-span-1',
              )}
            >
              <div className={cx('text-[13px] font-semibold', hero ? 'text-forest-300' : 'text-muted')}>{k.label}</div>
              <div className={cx('font-display font-extrabold leading-none tnum mt-2', hero ? 'text-[40px] sm:text-[44px]' : 'text-[24px] sm:text-[26px]')}>
                {k.value}
                {k.sub && <span className="text-[15px] font-semibold text-muted ml-1.5">{k.sub}</span>}
              </div>
              <div className={cx('mt-2 text-[12px] tnum flex items-center gap-1', hero ? 'text-forest-300' : 'text-muted')}>
                {k.prev > 0 ? (
                  <>
                    <span className={cx('flex items-center font-semibold whitespace-nowrap', up ? (hero ? 'text-[#8fd1b5]' : 'text-moss') : hero ? 'text-[#f0a48f]' : 'text-tomato')}>
                      {up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                      {pct(Math.abs(delta))}
                    </span>
                    {hero && <span>{d.compareLabel}</span>}
                  </>
                ) : (
                  <span>{hero ? 'Sin datos para comparar' : '—'}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <ChartTitle title="Venta por hora" hint={`La hora más fuerte es a las ${peak.hour}:00.`} />
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hours} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
                <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 4" />
                <XAxis dataKey="hour" {...axisProps} interval={0} />
                <YAxis {...axisProps} tickFormatter={short} width={48} />
                <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(22,48,43,.06)' }} labelFormatter={(h) => `${h}:00`} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={34}>
                  {hours.map((h) => (
                    <Cell key={h.hour} fill={h.hour === peak.hour && h.value > 0 ? COPPER : GREEN} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <ChartTitle title="Promedio por día de la semana" hint="Últimas 4 semanas. El día más flojo es buen candidato para una promo." />
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekdays} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
                <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 4" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} tickFormatter={short} width={48} />
                <Tooltip content={<ChartTip closedText="Cerrado" />} cursor={{ fill: 'rgba(22,48,43,.06)' }} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {weekdays.map((w) => (
                    <Cell key={w.weekday} fill={w.weekday === d.slowWeekday ? COPPER : GREEN} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <ChartTitle title="Productos estrella" />
          {d.top.length === 0 && <p className="text-muted">Sin ventas en este periodo.</p>}
          <ol className="space-y-3">
            {d.top.map((t, i) => (
              <li key={t.productId} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 items-center">
                <span className={cx('font-display font-extrabold tnum', i === 0 ? 'text-copper' : 'text-muted')}>{i + 1}</span>
                <div>
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="font-semibold truncate">{t.name}</span>
                    <span className="text-muted tnum shrink-0">{t.units} u · {clp(t.revenue)}</span>
                  </div>
                  <div className="h-1.5 mt-1.5 rounded-full bg-sunk overflow-hidden">
                    <div className={cx('h-full rounded-full', i === 0 ? 'bg-copper' : 'bg-forest/70 dark:bg-forest-300')} style={{ width: `${(t.units / maxTop) * 100}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card>
          <ChartTitle title="Medios de pago" />
          {paid.length === 0 && <p className="text-muted text-sm">Sin pagos en este periodo.</p>}
          <ul className="space-y-3">
            {paid.map(([medio, amount]) => (
              <li key={medio}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="font-semibold">{PAY_LABEL[medio]}</span>
                  <span className="text-muted tnum">{clp(amount)} · {pct(amount / paidTotal)}</span>
                </div>
                <div className="h-1.5 mt-1.5 rounded-full bg-sunk overflow-hidden">
                  <div className="h-full rounded-full bg-forest/70 dark:bg-forest-300" style={{ width: `${(amount / paidTotal) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-5">
            <ChartTitle title="Venta por línea" hint="Especialidad, Marley y el resto de la carta." />
            {d.lines.length === 0 && <p className="text-muted text-sm">Sin ventas en este periodo.</p>}
            <ul className="space-y-2">
              {d.lines.map((l) => (
                <li key={l.lineId ?? 'sin-linea'} className="flex justify-between gap-2 text-sm">
                  <span className="font-semibold">{l.name}</span>
                  <span className="text-muted tnum">{l.units} u · {clp(l.revenue)} · margen {clp(l.margin)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="flex items-center gap-2 mb-3">
          <Receipt size={20} />
          <h2 className="font-display text-lg font-bold">Últimas ventas {d.range === 'hoy' ? 'de hoy' : 'del periodo'}</h2>
        </div>
        <ErrorBanner message={d.cancelError} />
        {d.recent.length === 0 ? (
          <p className="text-muted text-sm">Todavía no hay ventas en este periodo.</p>
        ) : (
          <ul className="divide-y divide-line">
            {d.recent.map((r) => (
              <li key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm tnum">
                <span className="text-muted w-16">{d.range === 'hoy' ? r.at.slice(11, 16) : fmtDay(r.at.slice(0, 10))}</span>
                <span className="flex-1 min-w-[10rem]">{r.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</span>
                <span className="text-muted">{r.label ? `${r.label} · ` : ''}{r.payments.map((x) => PAY_LABEL[x.medio].toLowerCase()).join(' + ')}{r.tip ? ` · propina ${clp(r.tip)}` : ''}</span>
                <span className="font-semibold w-20 text-right">{clp(r.total)}</span>
                <button onClick={() => setCancelling(r)} className="min-h-[36px] rounded-lg px-2 text-[13px] font-semibold text-tomato hover:bg-tomato-soft">Anular</button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Sheet
        open={cancelling != null}
        onClose={() => setCancelling(null)}
        title={`¿Anular la venta N° ${cancelling?.numero ?? ''}?`}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setCancelling(null)}>No, volver</GhostButton>
            <button disabled={d.cancelling} className="min-h-[52px] rounded-2xl bg-tomato text-white font-bold disabled:opacity-50"
              onClick={async () => { if (cancelling) { try { await d.cancelSale(cancelling.id); } catch { /* el aviso queda en pantalla */ } } setCancelling(null); }}>
              Sí, anular
            </button>
          </div>
        }
      >
        <p className="pb-2 text-muted">{cancelling && `${cancelling.label ?? ''} · ${clp(cancelling.total)}. `}La venta queda anulada (no se borra) y los insumos vuelven a sus lotes.</p>
      </Sheet>
    </div>
  );
}
