import { Injectable } from '@nestjs/common';
import { Kysely, type Transaction } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';
import type { DocumentType } from '@rukafe/domain/types';

/** Ventas que devuelve /ventas si no se pide un límite. */
export const SALES_LIMIT = 1000;
/** Máximo que se puede pedir (exportar un mes completo). */
export const SALES_MAX_LIMIT = 10_000;

@Injectable()
export class CobrosRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  transaction<T>(fn: (tx: Transaction<Database>) => Promise<T>) { return this.db.transaction().execute(fn); }
  findByKey(tx: Transaction<Database>, key: string) {
    return tx.selectFrom('venta').selectAll().where('clave_idempotencia', '=', key).executeTakeFirst();
  }
  findById(id: string) { return this.db.selectFrom('venta').selectAll().where('id', '=', id).executeTakeFirst(); }
  lockSale(tx: Transaction<Database>, id: string) {
    return tx.selectFrom('venta').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  }
  async tableNumber(tx: Transaction<Database>, id: string) {
    return tx.selectFrom('mesa').select('numero').where('id', '=', id).executeTakeFirst();
  }
  insertSale(tx: Transaction<Database>, data: { orderId: string; mode: 'servir' | 'llevar'; label: string;
    subtotal: number; tip: number; total: number; document: DocumentType; userId: string; key: string }) {
    return tx.insertInto('venta').values({ comanda_id: data.orderId, modalidad: data.mode,
      etiqueta: data.label, subtotal: data.subtotal, propina: data.tip, total: data.total,
      tipo_documento: data.document, usuario_id: data.userId, clave_idempotencia: data.key }).returningAll().executeTakeFirstOrThrow();
  }
  async insertDetail(tx: Transaction<Database>, data: { saleId: string; productId: string; presentationId: string | null;
    promotionId: string | null; name: string; presentationName: string | null; quantity: number;
    unitPrice: number; unitCost: number }) {
    return tx.insertInto('venta_detalle').values({ venta_id: data.saleId, producto_id: data.productId,
      presentacion_id: data.presentationId, promocion_id: data.promotionId, nombre: data.name,
      presentacion_nombre: data.presentationName, cantidad: data.quantity,
      precio_unitario: data.unitPrice, costo_unitario: data.unitCost }).returning('id').executeTakeFirstOrThrow();
  }
  insertOption(tx: Transaction<Database>, detailId: string, option: { id: string; name: string; price: number }) {
    return tx.insertInto('venta_detalle_opcion').values({ venta_detalle_id: detailId, opcion_id: option.id,
      nombre: option.name, monto: option.price }).execute();
  }
  insertPayment(tx: Transaction<Database>, saleId: string, payment: { medio: 'efectivo' | 'tarjeta' | 'transferencia'; monto: number }) {
    return tx.insertInto('pago').values({ venta_id: saleId, medio: payment.medio, monto: payment.monto }).execute();
  }
  markCancelled(tx: Transaction<Database>, id: string) {
    return tx.updateTable('venta').set({ estado: 'anulada' }).where('id', '=', id).execute();
  }
  async list(from?: Date, to?: Date, limit = SALES_LIMIT) {
    let query = this.db.selectFrom('venta').selectAll().where('estado', '=', 'valida')
      .orderBy('vendida_en', 'desc').limit(limit);
    if (from) query = query.where('vendida_en', '>=', from);
    if (to) query = query.where('vendida_en', '<', to);
    return this.withDetails(await query.execute());
  }
  async get(id: string) {
    const sale = await this.findById(id);
    return sale ? (await this.withDetails([sale]))[0] : undefined;
  }
  private async withDetails<T extends { id: string }>(sales: T[]) {
    if (!sales.length) return [];
    const ids = sales.map((sale) => sale.id);
    const [details, payments] = await Promise.all([
      this.db.selectFrom('venta_detalle').selectAll().where('venta_id', 'in', ids).execute(),
      this.db.selectFrom('pago').selectAll().where('venta_id', 'in', ids).execute(),
    ]);
    const options = details.length ? await this.db.selectFrom('venta_detalle_opcion').selectAll()
      .where('venta_detalle_id', 'in', details.map((detail) => detail.id)).execute() : [];
    return sales.map((sale) => ({ ...sale,
      details: details.filter((detail) => detail.venta_id === sale.id).map((detail) => ({ ...detail,
        options: options.filter((option) => option.venta_detalle_id === detail.id) })),
      payments: payments.filter((payment) => payment.venta_id === sale.id) }));
  }
}
