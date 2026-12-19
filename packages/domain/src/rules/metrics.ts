import type { Sale } from '../types';
import { addDays, parseYmd, weekdayMon0, ymd } from './dates';

const dayOf = (s: Sale) => s.at.slice(0, 10);

export const salesOn = (sales: Sale[], day: string) => sales.filter((s) => dayOf(s) === day);

/** Productos estrella por unidades vendidas. */
export const topProducts = (sales: Sale[], limit = 5) => {
  const map = new Map<string, { productId: string; name: string; units: number; revenue: number }>();
  for (const s of sales)
    for (const l of s.lines) {
      const cur = map.get(l.productId) ?? { productId: l.productId, name: l.name.split(' · ')[0], units: 0, revenue: 0 };
      cur.units += l.qty;
      cur.revenue += l.unitPrice * l.qty;
      map.set(l.productId, cur);
    }
  return [...map.values()].sort((a, b) => b.units - a.units).slice(0, limit);
};

/** Promedio de venta por día de la semana en las últimas N semanas (sin contar hoy). */
export const byWeekday = (sales: Sale[], today: string, weeks = 4) => {
  const totals = Array(7).fill(0) as number[];
  const counts = Array(7).fill(0) as number[];
  const t = parseYmd(today);
  for (let i = 1; i <= weeks * 7; i++) {
    const d = addDays(t, -i);
    const wd = weekdayMon0(d);
    totals[wd] += salesOn(sales, ymd(d)).reduce((a, s) => a + s.subtotal, 0);
    counts[wd] += 1;
  }
  return totals.map((v, i) => ({ weekday: i, avg: counts[i] ? v / counts[i] : 0 }));
};

/** Día de la semana más flojo según el historial. */
export const slowestWeekday = (sales: Sale[], today: string) => {
  // Los días sin ventas (cerrado) no cuentan como "flojos".
  const open = byWeekday(sales, today).filter((d) => d.avg > 0);
  return open.length ? open.reduce((min, d) => (d.avg < min.avg ? d : min)).weekday : 0;
};
