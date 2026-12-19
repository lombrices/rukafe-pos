import { BadRequestException, Injectable } from '@nestjs/common';
import type { DashboardInventory, DashboardKpis, DashboardMenu, DashboardOverview, MenuMetric } from '@rukafe/domain/api';
import { addDays, parseYmd, weekdayMon0, ymd } from '@rukafe/domain/rules/dates';
import { isYmd, MAX_PERIOD_DAYS, previousRange, rangeDays, weekdayWindow, type DateRange } from '@rukafe/domain/rules/periods';
import { localToday } from '../../common/local-time.js';
import { DashboardRepository } from './dashboard.repository.js';

/** Días hacia adelante que se consideran "por vencer". */
export const EXPIRING_DAYS = 7;
/** Horario que siempre se muestra en "Venta por hora"; se amplía si hubo ventas fuera de él. */
const OPEN_HOURS = { from: 10, to: 20 };

export interface PeriodQuery { desde?: string; hasta?: string; compararDesde?: string; compararHasta?: string }

/** PostgreSQL entrega bigint y numeric como texto. */
const n = (v: unknown) => Number(v ?? 0);

@Injectable()
export class DashboardService {
  constructor(private readonly repo: DashboardRepository) {}

  /** Rango local (YYYY-MM-DD, inclusivo). Sin fechas, hoy en hora de Chile. */
  range(from?: string, to?: string): DateRange {
    const today = localToday();
    const r = { from: from ?? to ?? today, to: to ?? from ?? today };
    if (!isYmd(r.from) || !isYmd(r.to)) throw new BadRequestException('Las fechas deben tener formato AAAA-MM-DD');
    if (r.to < r.from) throw new BadRequestException('La fecha hasta es anterior a la fecha desde');
    if (rangeDays(r) > MAX_PERIOD_DAYS) throw new BadRequestException(`El rango no puede superar ${MAX_PERIOD_DAYS} días`);
    return r;
  }

  async overview(q: PeriodQuery): Promise<DashboardOverview> {
    const period = this.range(q.desde, q.hasta);
    const compare = q.compararDesde || q.compararHasta ? this.range(q.compararDesde, q.compararHasta) : previousRange(period);
    const window = weekdayWindow(period.to, localToday());
    const [current, previous, star, hours, days, payments, documents, incomplete] = await Promise.all([
      this.kpis(period), this.kpis(compare), this.repo.star(period), this.repo.byHour(period),
      this.repo.byDay(window), this.repo.payments(period), this.repo.documents(period),
      this.repo.incompleteCostSales(period),
    ]);
    const byWeekday = this.weekdayAverages(window, days);
    const open = byWeekday.filter((d) => d.avg > 0);
    const doc = (tipo: 'boleta' | 'factura') => {
      const row = documents.find((d) => d.tipo === tipo);
      return { tickets: n(row?.tickets), total: n(row?.total) };
    };
    return {
      from: period.from, to: period.to, compareFrom: compare.from, compareTo: compare.to,
      current, previous,
      star: star ? { name: star.name, units: n(star.units) } : null,
      byHour: this.hourSeries(hours),
      byWeekday, weekdayFrom: window.from, weekdayTo: window.to,
      slowWeekday: open.length ? open.reduce((min, d) => (d.avg < min.avg ? d : min)).weekday : null,
      payments: Object.fromEntries(payments.map((p) => [p.medio, n(p.amount)])),
      documents: { boleta: doc('boleta'), factura: doc('factura') },
      incompleteCostSales: incomplete,
    };
  }

  async menu(q: PeriodQuery): Promise<DashboardMenu> {
    const r = this.range(q.desde, q.hasta);
    const [products, unsold, categories, lines, options, sizes, promotions] = await Promise.all([
      this.repo.products(r), this.repo.unsold(r), this.repo.groups(r, 'categoria'), this.repo.groups(r, 'linea'),
      this.repo.options(r), this.repo.sizes(r), this.repo.promotions(r),
    ]);
    const metric = (row: { id: string | null; name: string | null; units: unknown; revenue: unknown; margin: unknown }, fallback: string): MenuMetric => ({
      id: row.id, name: row.name ?? fallback, units: n(row.units), revenue: n(row.revenue), margin: Math.round(n(row.margin)),
    });
    return {
      products: products.map((row) => ({ ...metric(row, 'Producto'), category: row.category ?? 'Sin categoría' })),
      unsold,
      categories: categories.map((row) => metric(row, 'Sin categoría')),
      lines: lines.map((row) => metric(row, 'Sin línea')),
      options: options.map((row) => ({ name: row.name, units: n(row.units), revenue: n(row.revenue) })),
      sizes: sizes.map((row) => ({ name: row.name, units: n(row.units), revenue: n(row.revenue) })),
      promotions: promotions.map((row) => ({ ...metric(row, 'Promoción'), tickets: n(row.tickets) })),
    };
  }

  async inventory(q: PeriodQuery): Promise<DashboardInventory> {
    const r = this.range(q.desde, q.hasta);
    const until = ymd(addDays(parseYmd(localToday()), EXPIRING_DAYS));
    const [stockValue, expiring, low, losses, shortages, purchases, revenue] = await Promise.all([
      this.repo.stockValue(), this.repo.expiring(until), this.repo.low(), this.repo.losses(r),
      this.repo.shortages(r), this.repo.purchases(r), this.repo.revenue(r),
    ]);
    return {
      stockValue: Math.round(stockValue),
      expiring: expiring.map((row) => ({ lotId: row.lot_id, ingredientId: row.ingredient_id, name: row.name, unit: row.unit,
        qty: n(row.qty), expires: row.expires, value: Math.round(n(row.value)) })),
      low: low.map((row) => ({ ingredientId: row.ingredient_id, name: row.name, unit: row.unit,
        stock: n(row.stock), minStock: n(row.min_stock) })),
      losses: losses.map((row) => ({ ingredientId: row.ingredient_id, name: row.name, unit: row.unit,
        reason: row.reason ?? 'Sin motivo', qty: n(row.qty), value: Math.round(n(row.value)) })),
      shortages: shortages.map((row) => ({ ingredientId: row.ingredient_id, name: row.name, unit: row.unit,
        reason: 'Faltante al cobrar', qty: n(row.qty), value: Math.round(n(row.value)) })),
      purchases, revenue,
    };
  }

  private async kpis(r: DateRange): Promise<DashboardKpis> {
    const row = await this.repo.kpis(r);
    const revenue = n(row?.revenue);
    const tickets = n(row?.tickets);
    const cost = n(row?.cost);
    const people = n(row?.people);
    const dineRevenue = n(row?.dine_revenue);
    return {
      revenue, tickets, avgTicket: tickets ? Math.round(revenue / tickets) : 0, tips: n(row?.tips),
      margin: Math.round(revenue - cost), marginPct: revenue ? (revenue - cost) / revenue : 0,
      perPerson: people ? Math.round(dineRevenue / people) : null, people,
      modes: {
        servir: { tickets: n(row?.dine_tickets), revenue: dineRevenue },
        llevar: { tickets: n(row?.takeaway_tickets), revenue: n(row?.takeaway_revenue) },
      },
    };
  }

  /** Horario fijo de atención, ampliado a las horas con ventas fuera de él. */
  private hourSeries(rows: Array<{ hour: number; revenue: unknown }>) {
    const from = Math.min(OPEN_HOURS.from, ...rows.map((h) => h.hour));
    const to = Math.max(OPEN_HOURS.to, ...rows.map((h) => h.hour));
    return Array.from({ length: to - from + 1 }, (_, i) => ({
      hour: from + i, revenue: n(rows.find((h) => h.hour === from + i)?.revenue),
    }));
  }

  /** Promedio por día de la semana: los días sin ventas cuentan como 0 (cerrado o flojo). */
  private weekdayAverages(window: DateRange, days: Array<{ day: string; revenue: unknown }>) {
    const totals = Array(7).fill(0) as number[];
    const counts = Array(7).fill(0) as number[];
    const byDay = new Map(days.map((d) => [d.day, n(d.revenue)]));
    for (let d = parseYmd(window.from); ymd(d) <= window.to; d = addDays(d, 1)) {
      const wd = weekdayMon0(d);
      totals[wd] += byDay.get(ymd(d)) ?? 0;
      counts[wd] += 1;
    }
    return totals.map((total, weekday) => ({ weekday, avg: counts[weekday] ? Math.round(total / counts[weekday]) : 0 }));
  }
}
