import type { OpenOrder } from '../types';

export const orderLabel = (o: Pick<OpenOrder, 'table' | 'name'>) =>
  o.table != null ? `Mesa ${o.table}` : `Llevar${o.name ? ` · ${o.name}` : ''}`;

export const orderUnits = (o: OpenOrder) => o.items.reduce((s, i) => s + i.qty, 0);

/** Minutos desde que se abrió la comanda. Acepta ISO local o con zona (como lo entrega la API). */
export const minutesOpen = (o: Pick<OpenOrder, 'openedAt'>, now: Date) => {
  const opened = /(Z|[+-]\d{2}:?\d{2})$/.test(o.openedAt) ? new Date(o.openedAt) : parseLocal(o.openedAt);
  return Math.max(0, Math.floor((now.getTime() - opened.getTime()) / 60_000));
};

const parseLocal = (iso: string) => {
  const [d, t = '00:00:00'] = iso.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [h, mi, s] = t.split(':').map(Number);
  return new Date(y, m - 1, day, h, mi, Math.floor(s || 0));
};
