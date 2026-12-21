'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ApiSale } from '@rukafe/domain/api';
import { addDays, localIso, parseYmd } from '@rukafe/domain/rules/dates';
import { salesCsvName, salesToCsv } from '@rukafe/domain/rules/export';
import { periodFor, type DateRange, type PeriodPreset } from '@rukafe/domain/rules/periods';
import { cancelSale, getDashboardInventory, getDashboardMenu, getDashboardOverview, getSales } from '../../infrastructure/api';
import { downloadText } from '../../infrastructure/download';
import { errorText, useRefresh, useScreenState } from '../session';

export type DashboardTab = 'resumen' | 'carta' | 'inventario';

const REFRESH_MS = 30_000;
/** Últimas ventas que se muestran en el Resumen. */
const RECENT_LIMIT = 12;
/** En la pantalla Ventas se ven todas las del período (hasta este tope). */
const SALES_SCREEN_LIMIT = 300;
/** Tope de ventas por archivo exportado (igual al máximo que acepta la API). */
export const EXPORT_LIMIT = 10_000;

/** Las ventas llegan en UTC; en pantalla y en el CSV van en hora local. */
const toLocal = (sale: ApiSale): ApiSale => ({ ...sale, at: localIso(new Date(sale.at)) });

/** Límites del período como instantes, para /ventas (que recibe fecha y hora). */
const bounds = (r: DateRange) => [parseYmd(r.from), addDays(parseYmd(r.to), 1)] as const;

/** `salesOnly`: para la pantalla Ventas, que solo necesita la lista de ventas y no los gráficos. */
export function useDashboard({ salesOnly = false }: { salesOnly?: boolean } = {}) {
  const { today } = useScreenState();
  const refresh = useRefresh();
  const [tab, setTab] = useState<DashboardTab>('resumen');
  const [preset, setPreset] = useState<PeriodPreset>('hoy');
  const [custom, setCustom] = useState<DateRange>({ from: today, to: today });
  const period = useMemo(() => periodFor(preset, today, custom), [preset, today, custom]);
  const key = [period.from, period.to, period.compareFrom, period.compareTo];

  const overview = useQuery({ queryKey: ['dashboard', 'resumen', ...key], queryFn: () => getDashboardOverview(period),
    enabled: tab === 'resumen' && !salesOnly, refetchInterval: REFRESH_MS });
  // Los avisos del Resumen salen de la misma consulta que la pestaña Inventario.
  const inventory = useQuery({ queryKey: ['dashboard', 'inventario', ...key], queryFn: () => getDashboardInventory(period),
    enabled: tab !== 'carta' && !salesOnly, refetchInterval: REFRESH_MS });
  const menu = useQuery({ queryKey: ['dashboard', 'carta', ...key], queryFn: () => getDashboardMenu(period),
    enabled: tab === 'carta' && !salesOnly, refetchInterval: REFRESH_MS });
  const recentLimit = salesOnly ? SALES_SCREEN_LIMIT : RECENT_LIMIT;
  const recent = useQuery({ queryKey: ['ventas', 'recientes', period.from, period.to, recentLimit],
    queryFn: async () => (await getSales(...bounds(period), recentLimit)).map(toLocal),
    enabled: tab === 'resumen' || salesOnly, refetchInterval: REFRESH_MS });

  const cancel = useMutation({ mutationFn: cancelSale, onSuccess: () => refresh(['ventas', 'dashboard', 'inventario', 'comandas']) });
  const exporter = useMutation({
    mutationFn: async () => {
      const sales = (await getSales(...bounds(period), EXPORT_LIMIT)).map(toLocal);
      if (!sales.length) throw new Error('No hay ventas en este período para exportar');
      downloadText(salesCsvName(period.from, period.to), salesToCsv(sales), 'text/csv;charset=utf-8');
      return sales.length;
    },
  });

  return {
    tab, setTab,
    preset, setPreset, custom, setCustom, period,
    overview, inventory, menu, recent,
    cancelSale: (id: string) => cancel.mutateAsync(id),
    cancelling: cancel.isPending,
    cancelError: cancel.error ? errorText(cancel.error) : null,
    exportSales: () => exporter.mutate(),
    exporting: exporter.isPending,
    exportError: exporter.error ? errorText(exporter.error) : null,
    exported: exporter.data ?? null,
    exportCapped: exporter.data === EXPORT_LIMIT,
    dismissExport: () => exporter.reset(),
  };
}

export type DashboardState = ReturnType<typeof useDashboard>;
