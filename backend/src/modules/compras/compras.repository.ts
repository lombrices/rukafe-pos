import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

export interface PurchaseLine { ingredientId: string; quantity: number; unitCost: number; expires?: string }

@Injectable()
export class ComprasRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  async register(data: { supplier?: string; note?: string; items: PurchaseLine[] }, userId: string) {
    return this.db.transaction().execute(async (tx) => {
      const total = Math.round(data.items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0));
      const purchase = await tx.insertInto('compra').values({ proveedor: data.supplier ?? null,
        nota: data.note ?? null, total, usuario_id: userId }).returning(['id', 'comprada_en', 'total']).executeTakeFirstOrThrow();
      for (const item of data.items) {
        const detail = await tx.insertInto('compra_detalle').values({ compra_id: purchase.id,
          insumo_id: item.ingredientId, cantidad: item.quantity, costo_unitario: item.unitCost,
          vence_en: item.expires ?? null }).returning('id').executeTakeFirstOrThrow();
        const lot = await tx.insertInto('lote').values({ insumo_id: item.ingredientId, compra_detalle_id: detail.id,
          cantidad_inicial: item.quantity, cantidad_disponible: item.quantity,
          costo_unitario: item.unitCost, vence_en: item.expires ?? null }).returning('id').executeTakeFirstOrThrow();
        await tx.insertInto('movimiento_inventario').values({ insumo_id: item.ingredientId, lote_id: lot.id,
          tipo: 'compra', cantidad: item.quantity, compra_id: purchase.id, venta_id: null, usuario_id: userId,
          motivo: null }).execute();
      }
      return purchase;
    });
  }
  async list() {
    const purchases = await this.db.selectFrom('compra').selectAll().orderBy('comprada_en', 'desc').limit(100).execute();
    const details = purchases.length ? await this.db.selectFrom('compra_detalle').selectAll()
      .where('compra_id', 'in', purchases.map((purchase) => purchase.id)).execute() : [];
    return purchases.map((purchase) => ({ ...purchase, items: details.filter((item) => item.compra_id === purchase.id) }));
  }
}
