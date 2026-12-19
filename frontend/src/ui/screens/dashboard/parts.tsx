// Piezas visuales del Dashboard que comparten sus tres pestañas.
import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { TooltipProps } from 'recharts';
import { delta } from '@rukafe/domain/rules/periods';
import { clp } from '@rukafe/domain/rules/pricing';
import { cx, LoadState, Skeleton, Spinner } from '../../components/ui';

export const COPPER = '#C86D51';
export const GREEN = '#4f8a78';
export const GRID = '#dedbd2';
export const AXIS = '#7a7e77';
export const axisProps = { tickLine: false, axisLine: false, tick: { fill: AXIS, fontSize: 12 } } as const;

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const short = (v: number) => (v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${v}`);

export function ChartTip({ active, payload, label, closedText }: TooltipProps<number, string> & { closedText?: string }) {
  if (!active || !payload?.length) return null;
  const v = Number(payload[0].value ?? 0);
  return (
    <div className="rounded-xl bg-forest text-white px-3 py-2 shadow-lg text-sm tnum">
      <div className="text-forest-300 text-[12px]">{label}</div>
      <div className="font-bold">{v === 0 && closedText ? closedText : clp(v)}</div>
    </div>
  );
}

export function ChartTitle({ title, hint, right }: { title: string; hint?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="font-display text-lg font-bold">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

/** Flecha y porcentaje de variación; "—" si no hay base para comparar. */
export function Delta({ now, prev, hero, label, lowerIsBetter }: { now: number; prev: number | null; hero?: boolean; label?: string; lowerIsBetter?: boolean }) {
  const d = prev == null ? null : delta(now, prev);
  if (d == null) return <span>{hero ? 'Sin datos para comparar' : '—'}</span>;
  const good = lowerIsBetter ? d <= 0 : d >= 0;
  return (
    <>
      <span className={cx('flex items-center font-semibold whitespace-nowrap',
        good ? (hero ? 'text-[#8fd1b5]' : 'text-moss') : hero ? 'text-[#f0a48f]' : 'text-tomato')}>
        {d >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
        {pct(Math.abs(d))}
      </span>
      {label && <span>{label}</span>}
    </>
  );
}

/** Tarjeta de cifra clave. La primera (hero) va en verde bosque. */
export function KpiTile({ label, value, sub, hero, className, children }: { label: string; value: string; sub?: ReactNode; hero?: boolean; className?: string; children?: ReactNode }) {
  return (
    <div className={cx('rounded-2xl p-4 flex flex-col justify-between min-h-[112px]',
      hero ? 'bg-forest text-white' : 'bg-card border border-line', className)}>
      <div className={cx('text-[13px] font-semibold', hero ? 'text-forest-300' : 'text-muted')}>{label}</div>
      <div className={cx('font-display font-extrabold leading-none tnum mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1', hero ? 'text-[40px] sm:text-[44px]' : 'text-[24px] sm:text-[26px]')}>
        {value}
        {sub && <span className="text-[15px] font-semibold text-muted">{sub}</span>}
      </div>
      <div className={cx('mt-2 text-[12px] tnum flex flex-wrap items-center gap-1', hero ? 'text-forest-300' : 'text-muted')}>{children}</div>
    </div>
  );
}

/** Lista con barra proporcional (ranking, medios de pago, categorías). */
export function BarList({ rows, empty, highlightFirst }: {
  rows: Array<{ key: string; label: ReactNode; detail: ReactNode; value: number }>;
  empty: string; highlightFirst?: boolean;
}) {
  if (!rows.length) return <p className="text-muted text-sm">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={r.key}>
          <div className="flex justify-between gap-2 text-sm">
            <span className="font-semibold truncate">{r.label}</span>
            <span className="text-muted tnum shrink-0">{r.detail}</span>
          </div>
          <div className="h-1.5 mt-1.5 rounded-full bg-sunk overflow-hidden">
            <div className={cx('h-full rounded-full', r.value < 0 ? 'bg-tomato' : highlightFirst && i === 0 ? 'bg-copper' : 'bg-forest/70 dark:bg-forest-300')}
              style={{ width: `${(Math.abs(r.value) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Estado de carga o error de una pestaña; si hay datos, los muestra. */
export function Loaded<T>({ query, children }: { query: { data?: T; isPending: boolean; error: unknown }; children: (data: T) => ReactNode }) {
  if (query.data === undefined) {
    if (!query.isPending) return <LoadState loading={false} error={query.error} />;
    // Con la forma de la pestaña: cifras arriba y gráficos abajo.
    return (
      <div role="status" className="space-y-4">
        <span className="flex items-center gap-2 text-sm text-muted"><Spinner size={16} /> Calculando el período…</span>
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  return <>{children(query.data)}</>;
}
