import type { Promo, Sale } from '../types';
import { addDays, parseYmd, weekdayMon0, ymd } from './dates';

const dayOf = (s: Sale) => s.at.slice(0, 10);
const hourOf = (s: Sale) => Number(s.at.slice(11, 13));

export const salesOn = (sales: Sale[], day: string) => sales.filter((s) => dayOf(s) === day);

export const summarize = (sales: Sale[]) => {
  const revenue = sales.reduce((s, x) => s + x.subtotal, 0);
  const cost = sales.reduce((s, x) => s + x.lines.reduce((c, l) => c + l.unitCost * l.qty, 0), 0);
  const tips = sales.reduce((s, x) => s + x.tip, 0);
  return {
    revenue,
    tips,
    tickets: sales.length,
    avgTicket: sales.length ? revenue / sales.length : 0,
    margin: revenue - cost,
    marginPct: revenue ? (revenue - cost) / revenue : 0,
    llevarShare: sales.length ? sales.filter((s) => s.mode === 'llevar').length / sales.length : 0,
  };
};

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

/** Venta por hora de apertura (10 a 20 h). */
export const byHour = (sales: Sale[], from = 10, to = 20) =>
  Array.from({ length: to - from + 1 }, (_, i) => {
    const h = from + i;
    return { hour: h, revenue: sales.filter((s) => hourOf(s) === h).reduce((a, s) => a + s.subtotal, 0) };
  });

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

/**
 * Resultado de una promo: compara la venta de los productos en promo ese día
 * con el mismo día de la semana anterior (día comparable sin promo).
 */
export const promoResult = (promo: Promo, sales: Sale[]) => {
  const units = (day: string) =>
    salesOn(sales, day).reduce(
      (a, s) => a + s.lines.filter((l) => promo.productIds.includes(l.productId)).reduce((b, l) => b + l.qty, 0),
      0,
    );
  const revenue = (day: string) => salesOn(sales, day).reduce((a, s) => a + s.subtotal, 0);
  const baseDay = ymd(addDays(parseYmd(promo.date), -7));
  const withPromo = units(promo.date);
  const without = units(baseDay);
  return {
    baseDay,
    unitsPromo: withPromo,
    unitsBase: without,
    revenuePromo: revenue(promo.date),
    revenueBase: revenue(baseDay),
    liftPct: without ? (withPromo - without) / without : withPromo > 0 ? 1 : 0,
  };
};
