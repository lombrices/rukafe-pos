import { BadRequestException, Injectable } from '@nestjs/common';
import type { ApiPurchase } from '@rukafe/domain/api';
import { ComprasRepository, type PurchaseLine } from './compras.repository.js';

@Injectable()
export class ComprasService {
  constructor(private readonly repo: ComprasRepository) {}
  async list(): Promise<ApiPurchase[]> {
    const rows = await this.repo.list();
    return rows.map((row) => ({ id: row.id, supplier: row.proveedor, note: row.nota,
      date: row.comprada_en.toISOString().slice(0, 10), total: row.total,
      items: row.items.map((item) => ({ ingredientId: item.insumo_id, quantity: Number(item.cantidad),
        unitCost: Number(item.costo_unitario), expires: item.vence_en ? item.vence_en.toISOString().slice(0, 10) : null })) }));
  }
  register(data: { supplier?: string; note?: string; items: PurchaseLine[] }, userId: string) {
    if (!data.items.length || data.items.some((item) => !(item.quantity > 0) || item.unitCost < 0)) {
      throw new BadRequestException('La compra requiere insumos con cantidad y costo válidos');
    }
    return this.repo.register(data, userId);
  }
}
