import { ArrowDownRight, ArrowUpRight, Megaphone, Receipt } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from 'recharts';
import { useDashboard, type Range } from '../../application/hooks/useDashboard';
import { fmtDay, WEEKDAYS } from '../../domain/rules/dates';
import { clp } from '../../domain/rules/pricing';
import { Card, cx, ScreenHeader, Segmented } from '../components/ui';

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

export function DashboardScreen() {
  const d = useDashboard();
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
          <div className="flex items-center gap-2 mb-1">
            <Megaphone size={20} className="text-copper" />
            <h2 className="font-display text-lg font-bold">Resultado de las promos</h2>
          </div>
          <p className="text-sm text-muted mb-3">Unidades de los productos en promo frente al mismo día de la semana anterior.</p>
          <ul className="space-y-3">
            {d.promos.map(({ promo, result }) => (
              <li key={promo.id} className="rounded-2xl bg-sunk p-3">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{promo.title}</span>
                  <span className={cx('font-display text-xl font-extrabold tnum', result.liftPct >= 0 ? 'text-moss' : 'text-tomato')}>
                    {result.liftPct >= 0 ? '+' : ''}{pct(result.liftPct)}
                  </span>
                </div>
                <div className="text-[13px] text-muted mt-1 tnum">
                  {fmtDay(promo.date)}: {result.unitsPromo} u · {clp(result.revenuePromo)} del día. {fmtDay(result.baseDay)}: {result.unitsBase} u · {clp(result.revenueBase)}.
                </div>
              </li>
            ))}
            {d.promos.length === 0 && <p className="text-muted text-sm">Aún no hay promos. Agenda una desde Publicaciones.</p>}
          </ul>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="flex items-center gap-2 mb-3">
          <Receipt size={20} />
          <h2 className="font-display text-lg font-bold">Últimas ventas de hoy</h2>
        </div>
        {d.recent.length === 0 ? (
          <p className="text-muted text-sm">Todavía no hay ventas hoy.</p>
        ) : (
          <ul className="divide-y divide-line">
            {d.recent.map((r) => (
              <li key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm tnum">
                <span className="text-muted w-12">{r.at.slice(11, 16)}</span>
                <span className="flex-1 min-w-[10rem]">{r.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</span>
                <span className="text-muted">{r.label ? `${r.label} · ` : ''}{r.mode} · {r.payment}{r.tip ? ` · propina ${clp(r.tip)}` : ''}</span>
                <span className="font-semibold w-20 text-right">{clp(r.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
