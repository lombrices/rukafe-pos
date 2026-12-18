'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { PaymentMethod } from '@rukafe/domain/types';
import { clp } from '@rukafe/domain/rules/pricing';
import { cancelSale, getProductMetrics, getSales, getSummary } from '../../infrastructure/api';
import { ErrorMessage, Notice, PageTitle, useRefresh } from '../common';

const paymentLabels: Record<PaymentMethod, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const periods: Array<[number, string]> = [[1, 'Hoy'], [7, '7 días'], [28, '28 días']];

/** Rango [desde, hasta) en días locales: hoy completo y los días anteriores. */
export function periodRange(days: number, now = new Date()) {
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - days);
  return { from, to };
}

function Bar({ label, value, max, detail }: { label: string; value: number; max: number; detail: string }) {
  return <li className="text-sm"><div className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums">{detail}</span></div>
    <div className="mt-1 h-2 rounded-full bg-page"><div className="h-2 rounded-full bg-forest" style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} /></div></li>;
}

export function DashboardScreen() {
  const [days, setDays] = useState(1);
  const { from, to } = periodRange(days);
  const refresh = useRefresh();
  const [notice, setNotice] = useState('');
  const summary = useQuery({ queryKey: ['dashboard', days, 'summary'], queryFn: () => getSummary(from, to), refetchInterval: 30_000 });
  const metrics = useQuery({ queryKey: ['dashboard', days, 'products'], queryFn: () => getProductMetrics(from, to), refetchInterval: 30_000 });
  const sales = useQuery({ queryKey: ['ventas', days], queryFn: () => getSales(from, to), refetchInterval: 30_000 });
  const cancel = useMutation({ mutationFn: cancelSale, onSuccess: async () => { await refresh(); setNotice('Venta anulada: los insumos volvieron a sus lotes'); } });
  if (summary.isPending || metrics.isPending || sales.isPending) return <p>Cargando dashboard…</p>;
  if (summary.error || metrics.error || sales.error) return <ErrorMessage error={summary.error ?? metrics.error ?? sales.error} />;
  const data = summary.data;
  const paid = Object.entries(data.payments) as Array<[PaymentMethod, number]>;
  const paidTotal = paid.reduce((sum, [, amount]) => sum + amount, 0);
  const topLine = Math.max(0, ...metrics.data.lines.map((line) => line.revenue));
  const topProduct = Math.max(0, ...metrics.data.products.map((product) => product.units));
  return <div><PageTitle title="Dashboard" detail="Ventas válidas del período" />
    <ErrorMessage error={cancel.error} /><Notice text={notice} />
    <div className="mb-5 flex gap-2">{periods.map(([value, label]) => <button key={value} onClick={() => setDays(value)}
      className={`rounded-full px-4 py-2 ${days === value ? 'bg-forest text-white' : 'bg-card'}`}>{label}</button>)}</div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[
      ['Ventas', clp(data.revenue)], ['Tickets', String(data.tickets)], ['Ticket promedio', clp(data.avgTicket)],
      ['Margen', `${clp(data.margin)} · ${Math.round(data.marginPct * 100)}%`], ['Propinas', clp(data.tips)], ['Para llevar', `${Math.round(data.llevarShare * 100)}%`],
    ].map(([label, value]) => <div key={label} className="rounded-2xl bg-card p-5"><p className="text-sm text-muted">{label}</p><strong className="mt-2 block text-2xl tabular-nums">{value}</strong></div>)}</div>
    <div className="mt-6 grid gap-6 lg:grid-cols-3">
      <section className="rounded-2xl bg-card p-5"><h2 className="font-bold">Medios de pago</h2>
        {paid.length ? <ul className="mt-3 space-y-3">{paid.sort((a, b) => b[1] - a[1]).map(([method, amount]) =>
          <Bar key={method} label={paymentLabels[method]} value={amount} max={paidTotal} detail={`${clp(amount)} · ${Math.round((amount / paidTotal) * 100)}%`} />)}</ul>
          : <p className="mt-3 text-sm text-muted">Sin pagos en el período.</p>}</section>
      <section className="rounded-2xl bg-card p-5"><h2 className="font-bold">Venta por línea</h2>
        {metrics.data.lines.length ? <ul className="mt-3 space-y-3">{metrics.data.lines.map((line) =>
          <Bar key={line.lineId ?? 'sin-linea'} label={line.name} value={line.revenue} max={topLine} detail={`${line.units} u · ${clp(line.revenue)} · margen ${clp(line.margin)}`} />)}</ul>
          : <p className="mt-3 text-sm text-muted">Sin ventas en el período.</p>}</section>
      <section className="rounded-2xl bg-card p-5"><h2 className="font-bold">Productos más vendidos</h2>
        <ul className="mt-3 space-y-3">{metrics.data.products.slice(0, 8).map((item) =>
          <Bar key={item.productId} label={item.name} value={item.units} max={topProduct} detail={`${item.units} · ${clp(item.revenue)}`} />)}</ul></section>
    </div>
    <section className="mt-6 rounded-2xl bg-card p-5"><h2 className="font-bold">Ventas del período</h2>
      {sales.data.length ? <table className="mt-3 w-full text-sm"><thead><tr className="text-left text-muted"><th className="py-1">N°</th><th>Hora</th><th>Origen</th><th>Pago</th><th className="text-right">Total</th><th /></tr></thead>
        <tbody>{sales.data.slice(0, 50).map((sale) => <tr key={sale.id} className="border-t border-line">
          <td className="py-2 tabular-nums">{sale.numero}</td>
          <td>{new Date(sale.at).toLocaleString('es-CL', { dateStyle: days > 1 ? 'short' : undefined, timeStyle: 'short' })}</td>
          <td>{sale.label ?? sale.mode}</td>
          <td>{sale.payments.map((payment) => `${paymentLabels[payment.medio]} ${clp(payment.monto)}`).join(' + ')}</td>
          <td className="text-right tabular-nums">{clp(sale.total)}</td>
          <td className="pl-3 text-right"><button disabled={cancel.isPending} className="text-tomato disabled:opacity-50"
            onClick={() => { if (window.confirm(`¿Anular la venta N° ${sale.numero} por ${clp(sale.total)}? Los insumos vuelven a sus lotes.`)) { setNotice(''); cancel.mutate(sale.id); } }}>Anular</button></td></tr>)}</tbody></table>
        : <p className="mt-3 text-sm text-muted">Sin ventas en el período.</p>}</section>
  </div>;
}
