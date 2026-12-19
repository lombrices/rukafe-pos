'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ApiSale } from '@rukafe/domain/api';
import { addDays, localIso, parseYmd, ymd } from '@rukafe/domain/rules/dates';
import { byHour, byWeekday, salesOn, slowestWeekday, summarize, topProducts } from '@rukafe/domain/rules/metrics';
import { cancelSale, getProductMetrics, getSales, getSummary } from '../../infrastructure/api';
import { errorText, useRefresh, useScreenState } from '../session';

export type Range = 'hoy' | '7d' | '28d';
const DAYS: Record<Range, number> = { hoy: 1, '7d': 7, '28d': 28 };
/** Ventana que cubre el periodo más largo, su periodo anterior y el promedio de 4 semanas por día. */
const WINDOW_DAYS = 56;

/** Las reglas de métricas trabajan con hora local (YYYY-MM-DDTHH:MM:SS), la API entrega UTC. */
const toLocal = (sale: ApiSale): ApiSale => ({ ...sale, at: localIso(new Date(sale.at)) });

export function useDashboard() {
  const { today } = useScreenState();
  const refresh = useRefresh();
  const [range, setRange] = useState<Range>('hoy');
  const t = parseYmd(today);
  const end = addDays(t, 1);
  const days = DAYS[range];
  const rangeStart = addDays(t, -(days - 1));
  const salesQuery = useQuery({ queryKey: ['ventas', today], queryFn: () => getSales(addDays(t, -(WINDOW_DAYS - 1)), end), refetchInterval: 30_000 });
  const summaryQuery = useQuery({ queryKey: ['dashboard', 'resumen', range, today], queryFn: () => getSummary(rangeStart, end), refetchInterval: 30_000 });
  const metricsQuery = useQuery({ queryKey: ['dashboard', 'productos', range, today], queryFn: () => getProductMetrics(rangeStart, end), refetchInterval: 30_000 });
  const cancel = useMutation({ mutationFn: cancelSale, onSuccess: () => refresh(['ventas', 'dashboard', 'inventario', 'comandas']) });

  const computed = useMemo(() => {
    const t = parseYmd(today);
    const days = DAYS[range];
    const rangeStart = addDays(t, -(days - 1));
    const sales = (salesQuery.data ?? []).map(toLocal);
    const from = ymd(rangeStart);
    const inRange = sales.filter((s) => s.at.slice(0, 10) >= from);
    const prevFrom = ymd(addDays(t, -(2 * days - 1)));
    const prev = sales.filter((s) => s.at.slice(0, 10) >= prevFrom && s.at.slice(0, 10) < from);
    return {
      summary: summarize(inRange),
      prevSummary: summarize(range === 'hoy' ? salesOn(sales, ymd(addDays(t, -7))) : prev),
      compareLabel: range === 'hoy' ? 'vs. mismo día semana pasada' : 'vs. periodo anterior',
      top: topProducts(inRange, 6),
      hours: byHour(inRange),
      weekdays: byWeekday(sales, today),
      slowWeekday: slowestWeekday(sales, today),
      /** Ventas del periodo, la más reciente primero (para revisar o anular). */
      recent: [...inRange].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12),
    };
  }, [salesQuery.data, today, range]);

  return {
    loading: salesQuery.isPending,
    loadError: salesQuery.error ?? summaryQuery.error ?? metricsQuery.error,
    range, setRange,
    ...computed,
    payments: summaryQuery.data?.payments ?? {},
    lines: metricsQuery.data?.lines ?? [],
    cancelSale: (id: string) => cancel.mutateAsync(id),
    cancelling: cancel.isPending,
    cancelError: cancel.error ? errorText(cancel.error) : null,
  };
}
