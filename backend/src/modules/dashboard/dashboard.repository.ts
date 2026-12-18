import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class DashboardRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  async summary(from: Date, to: Date) {
    const sales = await this.db.selectFrom('venta').select(({ fn }) => [
      fn.count<number>('id').as('tickets'), fn.sum<number>('subtotal').as('revenue'),
      fn.sum<number>('propina').as('tips'),
      sql<number>`count(*) filter (where modalidad = 'llevar')`.as('takeaway'),
    ]).where('estado', '=', 'valida').where('vendida_en', '>=', from).where('vendida_en', '<', to)
      .executeTakeFirstOrThrow();
    const costs = await this.db.selectFrom('venta_detalle').innerJoin('venta', 'venta.id', 'venta_detalle.venta_id')
      .select(sql<string>`coalesce(sum(venta_detalle.costo_unitario * venta_detalle.cantidad), 0)`.as('cost'))
      .where('venta.estado', '=', 'valida').where('venta.vendida_en', '>=', from)
      .where('venta.vendida_en', '<', to).executeTakeFirstOrThrow();
    const payments = await this.db.selectFrom('pago').innerJoin('venta', 'venta.id', 'pago.venta_id')
      .select(['pago.medio', sql<string>`sum(pago.monto)`.as('amount')])
      .where('venta.estado', '=', 'valida').where('venta.vendida_en', '>=', from)
      .where('venta.vendida_en', '<', to).groupBy('pago.medio').execute();
    return { sales, costs, payments };
  }
  lines(from: Date, to: Date) {
    return this.db.selectFrom('venta_detalle').innerJoin('venta', 'venta.id', 'venta_detalle.venta_id')
      .leftJoin('producto', 'producto.id', 'venta_detalle.producto_id')
      .leftJoin('linea', 'linea.id', 'producto.linea_id')
      .select(['linea.id as linea_id', 'linea.nombre as linea_nombre',
        sql<string>`sum(venta_detalle.cantidad)`.as('units'),
        sql<string>`sum(venta_detalle.cantidad * venta_detalle.precio_unitario)`.as('revenue'),
        sql<string>`sum(venta_detalle.cantidad * (venta_detalle.precio_unitario - venta_detalle.costo_unitario))`.as('margin')])
      .where('venta.estado', '=', 'valida').where('venta.vendida_en', '>=', from)
      .where('venta.vendida_en', '<', to).where('venta_detalle.promocion_id', 'is', null)
      .groupBy(['linea.id', 'linea.nombre']).orderBy('revenue', 'desc').execute();
  }
  products(from: Date, to: Date) {
    return this.db.selectFrom('venta_detalle').innerJoin('venta', 'venta.id', 'venta_detalle.venta_id')
      .select(['venta_detalle.producto_id', sql<string>`min(split_part(venta_detalle.nombre, ' · ', 1))`.as('nombre'),
        sql<string>`sum(venta_detalle.cantidad)`.as('units'),
        sql<string>`sum(venta_detalle.cantidad * venta_detalle.precio_unitario)`.as('revenue')])
      .where('venta.estado', '=', 'valida').where('venta.vendida_en', '>=', from)
      .where('venta.vendida_en', '<', to).groupBy('venta_detalle.producto_id')
      .orderBy('units', 'desc').execute();
  }
}
