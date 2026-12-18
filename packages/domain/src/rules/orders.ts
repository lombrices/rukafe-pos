import type { OpenOrder } from '../types';

export const orderLabel = (o: Pick<OpenOrder, 'table' | 'name'>) =>
  o.table != null ? `Mesa ${o.table}` : `Llevar${o.name ? ` · ${o.name}` : ''}`;

export const orderUnits = (o: OpenOrder) => o.items.reduce((s, i) => s + i.qty, 0);

/** Minutos desde que se abrió la comanda. */
export const minutesOpen = (o: OpenOrder, now: Date) => {
  const [d, t] = o.openedAt.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [h, mi, s] = t.split(':').map(Number);
  return Math.max(0, Math.floor((now.getTime() - new Date(y, m - 1, day, h, mi, s).getTime()) / 60_000));
};
