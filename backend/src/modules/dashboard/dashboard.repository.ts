import { Injectable } from '@nestjs/common';
import { Kysely, sql, type RawBuilder } from 'kysely';
import type { DateRange } from '@rukafe/domain/rules/periods';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';
import { LOCAL_TZ } from '../../common/local-time.js';

/** Condición "la columna cae entre los días locales from y to (inclusive)", usando el índice por fecha. */
const within = (column: string, r: DateRange) => sql`${sql.ref(column)} >= (${r.from}::date::timestamp AT TIME ZONE ${LOCAL_TZ})
  AND ${sql.ref(column)} < ((${r.to}::date + 1)::timestamp AT TIME ZONE ${LOCAL_TZ})`;

/** Ventas válidas del rango (alias v). */
const validSales = (r: DateRange) => sql`v.estado = 'valida' AND ${within('v.vendida_en', r)}`;

/** Agrupa los detalles de promoción aparte para que categorías y líneas sumen la venta total. */
const PROMO_KEY = 'promociones';

type Num = string | number | null;

@Injectable()
export class DashboardRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}

  private async rows<T>(query: RawBuilder<T>) { return (await query.execute(this.db)).rows; }

  // ---------- Resumen ----------

  async kpis(r: DateRange) {
    const [row] = await this.rows(sql<{
      tickets: Num; revenue: Num; tips: Num; cost: Num; people: Num;
      dine_tickets: Num; dine_revenue: Num; takeaway_tickets: Num; takeaway_revenue: Num;
    }>`
      SELECT count(*) AS tickets, coalesce(sum(v.subtotal), 0) AS revenue, coalesce(sum(v.propina), 0) AS tips,
        coalesce(sum(d.cost), 0) AS cost,
        coalesce(sum(c.adultos + c.ninos) FILTER (WHERE v.modalidad = 'servir'), 0) AS people,
        count(*) FILTER (WHERE v.modalidad = 'servir') AS dine_tickets,
        coalesce(sum(v.subtotal) FILTER (WHERE v.modalidad = 'servir'), 0) AS dine_revenue,
        count(*) FILTER (WHERE v.modalidad = 'llevar') AS takeaway_tickets,
        coalesce(sum(v.subtotal) FILTER (WHERE v.modalidad = 'llevar'), 0) AS takeaway_revenue
      FROM venta v
      JOIN comanda c ON c.id = v.comanda_id
      LEFT JOIN LATERAL (SELECT sum(vd.costo_unitario * vd.cantidad) AS cost FROM venta_detalle vd WHERE vd.venta_id = v.id) d ON true
      WHERE ${validSales(r)}`);
    return row;
  }

  async star(r: DateRange) {
    const [row] = await this.rows(sql<{ name: string; units: Num }>`
      SELECT coalesce(min(p.nombre), min(split_part(d.nombre, ' · ', 1))) AS name, sum(d.cantidad) AS units
      FROM venta_detalle d JOIN venta v ON v.id = d.venta_id LEFT JOIN producto p ON p.id = d.producto_id
      WHERE ${validSales(r)} AND d.promocion_id IS NULL
      GROUP BY d.producto_id ORDER BY units DESC, name LIMIT 1`);
    return row;
  }

  byHour(r: DateRange) {
    return this.rows(sql<{ hour: number; revenue: Num }>`
      SELECT extract(hour FROM v.vendida_en AT TIME ZONE ${LOCAL_TZ})::int AS hour, sum(v.subtotal) AS revenue
      FROM venta v WHERE ${validSales(r)} GROUP BY 1 ORDER BY 1`);
  }

  /** Venta por día local, solo los días con ventas. */
  byDay(r: DateRange) {
    return this.rows(sql<{ day: string; revenue: Num }>`
      SELECT to_char(v.vendida_en AT TIME ZONE ${LOCAL_TZ}, 'YYYY-MM-DD') AS day, sum(v.subtotal) AS revenue
      FROM venta v WHERE ${validSales(r)} GROUP BY 1 ORDER BY 1`);
  }

  payments(r: DateRange) {
    return this.rows(sql<{ medio: 'efectivo' | 'tarjeta' | 'transferencia'; amount: Num }>`
      SELECT pg.medio, sum(pg.monto) AS amount FROM pago pg JOIN venta v ON v.id = pg.venta_id
      WHERE ${validSales(r)} GROUP BY pg.medio`);
  }

  documents(r: DateRange) {
    return this.rows(sql<{ tipo: 'boleta' | 'factura'; tickets: Num; total: Num }>`
      SELECT v.tipo_documento AS tipo, count(*) AS tickets, sum(v.total) AS total
      FROM venta v WHERE ${validSales(r)} GROUP BY v.tipo_documento`);
  }

  /** Ventas en que faltó un insumo al cobrar (el consumo sin lote quedó con costo 0). */
  async incompleteCostSales(r: DateRange) {
    const [row] = await this.rows(sql<{ sales: Num }>`
      SELECT count(DISTINCT v.id) AS sales FROM movimiento_inventario m JOIN venta v ON v.id = m.venta_id
      WHERE ${validSales(r)} AND m.tipo = 'ajuste' AND m.lote_id IS NULL AND m.cantidad < 0`);
    return Number(row?.sales ?? 0);
  }

  // ---------- Carta ----------

  products(r: DateRange) {
    return this.rows(sql<{ id: string; name: string; category: string | null; units: Num; revenue: Num; margin: Num }>`
      SELECT d.producto_id AS id, coalesce(min(p.nombre), min(split_part(d.nombre, ' · ', 1))) AS name,
        min(cat.nombre) AS category, sum(d.cantidad) AS units,
        sum(d.cantidad * d.precio_unitario) AS revenue,
        sum(d.cantidad * (d.precio_unitario - d.costo_unitario)) AS margin
      FROM venta_detalle d JOIN venta v ON v.id = d.venta_id
      LEFT JOIN producto p ON p.id = d.producto_id LEFT JOIN categoria cat ON cat.id = p.categoria_id
      WHERE ${validSales(r)} AND d.promocion_id IS NULL
      GROUP BY d.producto_id ORDER BY units DESC, name`);
  }

  /** Productos activos y visibles en la carta sin ventas en el rango. */
  unsold(r: DateRange) {
    return this.rows(sql<{ id: string; name: string; category: string }>`
      SELECT p.id, p.nombre AS name, cat.nombre AS category
      FROM producto p JOIN categoria cat ON cat.id = p.categoria_id
      WHERE p.activo AND p.archivado_en IS NULL AND NOT cat.oculta
        AND NOT EXISTS (SELECT 1 FROM venta_detalle d JOIN venta v ON v.id = d.venta_id
          WHERE d.producto_id = p.id AND ${validSales(r)})
      ORDER BY cat.orden, p.orden, p.nombre`);
  }

  /** Venta y margen agrupados por categoría o por línea; las promociones van en su propio grupo. */
  groups(r: DateRange, by: 'categoria' | 'linea') {
    const table = sql.table(by);
    const fk = sql.ref(`p.${by}_id`);
    return this.rows(sql<{ id: string | null; name: string | null; units: Num; revenue: Num; margin: Num }>`
      SELECT CASE WHEN d.promocion_id IS NOT NULL THEN ${PROMO_KEY} ELSE g.id::text END AS id,
        CASE WHEN d.promocion_id IS NOT NULL THEN 'Promociones' ELSE min(g.nombre) END AS name,
        sum(d.cantidad) AS units, sum(d.cantidad * d.precio_unitario) AS revenue,
        sum(d.cantidad * (d.precio_unitario - d.costo_unitario)) AS margin
      FROM venta_detalle d JOIN venta v ON v.id = d.venta_id
      LEFT JOIN producto p ON p.id = d.producto_id AND d.promocion_id IS NULL
      LEFT JOIN ${table} g ON g.id = ${fk}
      WHERE ${validSales(r)}
      GROUP BY d.promocion_id IS NOT NULL, g.id ORDER BY revenue DESC`);
  }

  options(r: DateRange) {
    return this.rows(sql<{ name: string; units: Num; revenue: Num }>`
      SELECT o.nombre AS name, sum(d.cantidad) AS units, sum(d.cantidad * o.monto) AS revenue
      FROM venta_detalle_opcion o JOIN venta_detalle d ON d.id = o.venta_detalle_id JOIN venta v ON v.id = d.venta_id
      WHERE ${validSales(r)} GROUP BY o.nombre ORDER BY units DESC, name LIMIT 10`);
  }

  sizes(r: DateRange) {
    return this.rows(sql<{ name: string; units: Num; revenue: Num }>`
      SELECT d.presentacion_nombre AS name, sum(d.cantidad) AS units, sum(d.cantidad * d.precio_unitario) AS revenue
      FROM venta_detalle d JOIN venta v ON v.id = d.venta_id
      WHERE ${validSales(r)} AND d.promocion_id IS NULL AND d.presentacion_nombre IS NOT NULL
      GROUP BY d.presentacion_nombre ORDER BY units DESC, name`);
  }

  promotions(r: DateRange) {
    return this.rows(sql<{ id: string; name: string; units: Num; revenue: Num; margin: Num; tickets: Num }>`
      SELECT d.promocion_id AS id, coalesce(min(pr.nombre), min(d.nombre)) AS name, sum(d.cantidad) AS units,
        sum(d.cantidad * d.precio_unitario) AS revenue,
        sum(d.cantidad * (d.precio_unitario - d.costo_unitario)) AS margin, count(DISTINCT v.id) AS tickets
      FROM venta_detalle d JOIN venta v ON v.id = d.venta_id LEFT JOIN promocion pr ON pr.id = d.promocion_id
      WHERE ${validSales(r)} AND d.promocion_id IS NOT NULL
      GROUP BY d.promocion_id ORDER BY revenue DESC`);
  }

  // ---------- Inventario ----------

  async stockValue() {
    const [row] = await this.rows(sql<{ value: Num }>`
      SELECT coalesce(sum(l.cantidad_disponible * l.costo_unitario), 0) AS value
      FROM lote l JOIN insumo i ON i.id = l.insumo_id WHERE i.activo AND l.cantidad_disponible > 0`);
    return Number(row?.value ?? 0);
  }

  /** Lotes con stock que vencen hasta `until` (incluye los ya vencidos). */
  expiring(until: string) {
    return this.rows(sql<{ lot_id: string; ingredient_id: string; name: string; unit: 'g' | 'ml' | 'u'; qty: Num; expires: string; value: Num }>`
      SELECT l.id AS lot_id, i.id AS ingredient_id, i.nombre AS name, i.unidad AS unit, l.cantidad_disponible AS qty,
        to_char(l.vence_en, 'YYYY-MM-DD') AS expires, l.cantidad_disponible * l.costo_unitario AS value
      FROM lote l JOIN insumo i ON i.id = l.insumo_id
      WHERE i.activo AND l.cantidad_disponible > 0 AND l.vence_en IS NOT NULL AND l.vence_en <= ${until}::date
      ORDER BY l.vence_en, i.nombre`);
  }

  /** Mismo criterio que la pantalla Inventario: stock disponible menor o igual al mínimo. */
  low() {
    return this.rows(sql<{ ingredient_id: string; name: string; unit: 'g' | 'ml' | 'u'; stock: Num; min_stock: Num }>`
      SELECT i.id AS ingredient_id, i.nombre AS name, i.unidad AS unit,
        coalesce(sum(l.cantidad_disponible), 0) AS stock, i.stock_minimo AS min_stock
      FROM insumo i LEFT JOIN lote l ON l.insumo_id = i.id
      WHERE i.activo GROUP BY i.id HAVING coalesce(sum(l.cantidad_disponible), 0) <= i.stock_minimo
      ORDER BY i.nombre`);
  }

  /** Mermas del rango, valorizadas al costo del lote del que salieron. */
  losses(r: DateRange) {
    return this.rows(sql<{ ingredient_id: string; name: string; unit: 'g' | 'ml' | 'u'; reason: string | null; qty: Num; value: Num }>`
      SELECT i.id AS ingredient_id, i.nombre AS name, i.unidad AS unit, m.motivo AS reason,
        sum(-m.cantidad) AS qty, sum(-m.cantidad * coalesce(l.costo_unitario, 0)) AS value
      FROM movimiento_inventario m JOIN insumo i ON i.id = m.insumo_id LEFT JOIN lote l ON l.id = m.lote_id
      WHERE m.tipo = 'merma' AND ${within('m.creado_en', r)}
      GROUP BY i.id, m.motivo ORDER BY value DESC, name`);
  }

  /** Faltantes al cobrar en ventas válidas, valorizados al último costo de compra del insumo. */
  shortages(r: DateRange) {
    return this.rows(sql<{ ingredient_id: string; name: string; unit: 'g' | 'ml' | 'u'; qty: Num; value: Num }>`
      SELECT i.id AS ingredient_id, i.nombre AS name, i.unidad AS unit,
        sum(-m.cantidad) AS qty, sum(-m.cantidad * coalesce(last.costo_unitario, 0)) AS value
      FROM movimiento_inventario m JOIN venta v ON v.id = m.venta_id JOIN insumo i ON i.id = m.insumo_id
      LEFT JOIN LATERAL (SELECT l.costo_unitario FROM lote l WHERE l.insumo_id = i.id AND l.costo_unitario > 0
        ORDER BY l.recibido_en DESC LIMIT 1) last ON true
      WHERE ${validSales(r)} AND m.tipo = 'ajuste' AND m.lote_id IS NULL AND m.cantidad < 0
      GROUP BY i.id ORDER BY value DESC, name`);
  }

  async purchases(r: DateRange) {
    const [row] = await this.rows(sql<{ total: Num }>`
      SELECT coalesce(sum(total), 0) AS total FROM compra WHERE comprada_en BETWEEN ${r.from}::date AND ${r.to}::date`);
    return Number(row?.total ?? 0);
  }

  async revenue(r: DateRange) {
    const [row] = await this.rows(sql<{ revenue: Num }>`
      SELECT coalesce(sum(v.subtotal), 0) AS revenue FROM venta v WHERE ${validSales(r)}`);
    return Number(row?.revenue ?? 0);
  }
}
