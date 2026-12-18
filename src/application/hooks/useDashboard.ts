import { useMemo, useState } from 'react';
import { addDays, parseYmd, ymd } from '../../domain/rules/dates';
import { byHour, byWeekday, promoResult, salesOn, slowestWeekday, summarize, topProducts } from '../../domain/rules/metrics';
import { useStore } from '../store';

export type Range = 'hoy' | '7d' | '28d';

export function useDashboard() {
  const { state, today } = useStore();
  const [range, setRange] = useState<Range>('hoy');

  return useMemo(() => {
    const t = parseYmd(today);
    const days = range === 'hoy' ? 1 : range === '7d' ? 7 : 28;
    const from = ymd(addDays(t, -(days - 1)));
    const inRange = state.sales.filter((s) => s.at.slice(0, 10) >= from);
    // Periodo anterior de igual largo, para comparar.
    const prevFrom = ymd(addDays(t, -(2 * days - 1)));
    const prev = state.sales.filter((s) => s.at.slice(0, 10) >= prevFrom && s.at.slice(0, 10) < from);
    const nowSummary = summarize(inRange);
    const prevSummary = summarize(range === 'hoy' ? salesOn(state.sales, ymd(addDays(t, -7))) : prev);
    const promos = state.promos
      .filter((p) => p.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((p) => ({ promo: p, result: promoResult(p, state.sales) }));
    return {
      range,
      setRange,
      summary: nowSummary,
      prevSummary,
      compareLabel: range === 'hoy' ? 'vs. mismo día semana pasada' : 'vs. periodo anterior',
      top: topProducts(inRange, 6),
      hours: byHour(inRange),
      weekdays: byWeekday(state.sales, today),
      slowWeekday: slowestWeekday(state.sales, today),
      promos,
      recent: [...salesOn(state.sales, today)].reverse().slice(0, 8),
    };
  }, [state.sales, state.promos, today, range]);
}
