// Exportación de ventas a CSV para abrir en Excel (configuración regional de Chile).
import type { ApiSale } from '../api';
import type { PaymentMethod } from '../types';

/** Excel en español usa punto y coma como separador de lista. */
const SEP = ';';
/** BOM para que Excel reconozca UTF-8 (tildes y ñ). */
const BOM = '\uFEFF';

const PAY_LABEL: Record<PaymentMethod, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

export const SALES_CSV_HEADER = [
  'N° venta', 'Fecha', 'Hora', 'Mesa o pedido', 'Modalidad', 'Documento', 'Productos',
  'Subtotal', 'Propina', 'Total', 'Medio de pago',
] as const;

/** Escapa un valor según RFC 4180 y neutraliza fórmulas (=, +, -, @) para que Excel no las ejecute. */
export function csvCell(value: string | number): string {
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Una fila por venta, ordenadas de la más antigua a la más reciente.
 * `at` debe venir en hora local (YYYY-MM-DDTHH:MM:SS), como lo usa el Dashboard.
 */
export function salesToCsv(sales: ApiSale[]): string {
  const rows = [...sales].sort((a, b) => a.at.localeCompare(b.at)).map((s) => [
    s.numero,
    s.at.slice(0, 10),
    s.at.slice(11, 16),
    s.label ?? '',
    s.mode === 'servir' ? 'Servir' : 'Llevar',
    s.document === 'factura' ? 'Factura' : 'Boleta',
    s.lines.map((l) => `${l.qty}× ${l.name}`).join(', '),
    s.subtotal,
    s.tip,
    s.total,
    s.payments.map((p) => PAY_LABEL[p.medio]).join(' + '),
  ]);
  return BOM + [SALES_CSV_HEADER, ...rows].map((row) => row.map(csvCell).join(SEP)).join('\r\n') + '\r\n';
}

/** Nombre del archivo: rukafe-ventas_2026-12-13_2026-12-19.csv (fechas inclusivas). */
export const salesCsvName = (from: string, to: string) =>
  from === to ? `rukafe-ventas_${from}.csv` : `rukafe-ventas_${from}_${to}.csv`;
