// Períodos del Dashboard (fechas locales YYYY-MM-DD, inclusivas) y su período de comparación.
import { addDays, daysBetween, parseYmd, weekdayMon0, ymd } from './dates';

export type PeriodPreset = 'hoy' | 'semana' | 'mes' | 'fechas';

export interface DateRange { from: string; to: string }
export interface Period extends DateRange {
  compareFrom: string;
  compareTo: string;
  /** Contra qué se compara, para mostrarlo junto a la variación. */
  compareLabel: string;
}

/** Máximo de días que acepta un rango del Dashboard (un año). */
export const MAX_PERIOD_DAYS = 366;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** true si es una fecha real en formato YYYY-MM-DD (rechaza 2026-02-30). */
export const isYmd = (s: unknown): s is string => typeof s === 'string' && YMD.test(s) && ymd(parseYmd(s)) === s;

/** Días del rango, contando ambos extremos. */
export const rangeDays = (r: DateRange) => daysBetween(r.from, r.to) + 1;

/** Los mismos días inmediatamente antes del rango. */
export const previousRange = (r: DateRange): DateRange => {
  const n = rangeDays(r);
  return { from: ymd(addDays(parseYmd(r.from), -n)), to: ymd(addDays(parseYmd(r.from), -1)) };
};

const lastDayOfMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/**
 * Período elegido y su comparación justa:
 * - Hoy vs. el mismo día de la semana pasada.
 * - Semana (lunes a hoy) vs. los mismos días de la semana anterior.
 * - Mes (día 1 a hoy) vs. los mismos días del mes anterior.
 * - Fechas vs. la misma cantidad de días justo antes.
 */
export function periodFor(preset: PeriodPreset, today: string, custom?: DateRange): Period {
  const t = parseYmd(today);
  if (preset === 'hoy') {
    const prev = ymd(addDays(t, -7));
    return { from: today, to: today, compareFrom: prev, compareTo: prev, compareLabel: 'vs. mismo día semana pasada' };
  }
  if (preset === 'semana') {
    const monday = addDays(t, -weekdayMon0(t));
    return { from: ymd(monday), to: today, compareFrom: ymd(addDays(monday, -7)), compareTo: ymd(addDays(t, -7)),
      compareLabel: 'vs. mismos días semana pasada' };
  }
  if (preset === 'mes') {
    const y = t.getMonth() === 0 ? t.getFullYear() - 1 : t.getFullYear();
    const m = (t.getMonth() + 11) % 12;
    const day = Math.min(t.getDate(), lastDayOfMonth(y, m));
    return { from: ymd(new Date(t.getFullYear(), t.getMonth(), 1)), to: today,
      compareFrom: ymd(new Date(y, m, 1)), compareTo: ymd(new Date(y, m, day)), compareLabel: 'vs. mismos días mes anterior' };
  }
  const base = custom && isYmd(custom.from) && isYmd(custom.to) ? custom : { from: today, to: today };
  const range = base.from <= base.to ? base : { from: base.to, to: base.from };
  const prev = previousRange(range);
  const n = rangeDays(range);
  return { ...range, compareFrom: prev.from, compareTo: prev.to,
    compareLabel: n === 1 ? 'vs. día anterior' : `vs. ${n} días anteriores` };
}

/** Variación relativa; null si no hay base para comparar. */
export const delta = (now: number, prev: number) => (prev > 0 ? (now - prev) / prev : null);

/** Ventana del promedio por día de la semana: las 4 semanas que terminan en `to` (sin contar hoy, que va a medias). */
export const weekdayWindow = (to: string, today: string): DateRange => {
  const end = to >= today ? ymd(addDays(parseYmd(today), -1)) : to;
  return { from: ymd(addDays(parseYmd(end), -27)), to: end };
};
