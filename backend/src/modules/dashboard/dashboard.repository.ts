import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { InjectDb } from '../../database/database.module';
import type { Database } from '../../database/db.types';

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
  products(from: Date, to: Date) {
    return this.db.selectFrom('venta_detalle').innerJoin('venta', 'venta.id', 'venta_detalle.venta_id')
      .select(['venta_detalle.producto_id', 'venta_detalle.nombre',
        sql<string>`sum(venta_detalle.cantidad)`.as('units'),
        sql<string>`sum(venta_detalle.cantidad * venta_detalle.precio_unitario)`.as('revenue')])
      .where('venta.estado', '=', 'valida').where('venta.vendida_en', '>=', from)
      .where('venta.vendida_en', '<', to).groupBy(['venta_detalle.producto_id', 'venta_detalle.nombre'])
      .orderBy('units', 'desc').execute();
  }
}
