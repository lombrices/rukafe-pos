// Utilidades de fecha en hora local (nunca toISOString, que usa UTC).

const pad = (n: number) => String(n).padStart(2, '0');

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Interpreta YYYY-MM-DD como fecha local. */
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

export const daysBetween = (from: string, to: string) =>
  Math.round((parseYmd(to).getTime() - parseYmd(from).getTime()) / 86_400_000);

/** 0 = lunes … 6 = domingo. */
export const weekdayMon0 = (d: Date) => (d.getDay() + 6) % 7;

export const localIso = (d: Date) =>
  `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const WEEKDAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export const fmtDay = (s: string) =>
  parseYmd(s).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });

/** Feriados de Chile cercanos a la temporada (para reglas de contenido). */
export const HOLIDAYS: Record<string, string> = {
  '12-08': 'Inmaculada Concepción',
  '12-25': 'Navidad',
  '12-31': 'Fin de año',
  '01-01': 'Año Nuevo',
};

export const holidayOn = (d: Date) => HOLIDAYS[`${pad(d.getMonth() + 1)}-${pad(d.getDate())}`];
