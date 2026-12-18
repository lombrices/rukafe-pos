import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Ingredient } from '@rukafe/domain/types';
import type { Transaction } from 'kysely';
import type { Database } from '../../database/db.types';
import { requirementsForOrders } from '@rukafe/domain/rules/inventory';
import { CartaService } from '../carta/carta.service';
import { ComandasService } from '../comandas/comandas.service';
import { InventarioRepository } from './inventario.repository';

@Injectable()
export class InventarioService {
  constructor(private readonly repo: InventarioRepository, private readonly carta: CartaService,
    private readonly orders: ComandasService) {}
  async ingredients(): Promise<Ingredient[]> {
    const [rows, catalog, orders] = await Promise.all([this.repo.snapshot(), this.carta.getCarta(), this.orders.list()]);
    const committed = requirementsForOrders(orders, catalog);
    return rows.ingredients.map((item) => {
      const lots = rows.lots.filter((lot) => lot.insumo_id === item.id);
      const purchase = rows.purchases.find((row) => row.insumo_id === item.id);
      const lastLot = lots[0];
      return {
        id: item.id, name: item.nombre, group: 'Insumos', unit: item.unidad,
        stock: lots.reduce((sum, lot) => sum + Number(lot.cantidad_disponible), 0),
        committed: committed.get(item.id) ?? 0,
        free: lots.reduce((sum, lot) => sum + Number(lot.cantidad_disponible), 0) - (committed.get(item.id) ?? 0),
        minStock: Number(item.stock_minimo), unitCost: purchase ? Number(purchase.costo_unitario) : Number(lastLot?.costo_unitario ?? 0),
        perishable: item.perecible,
        lots: item.perecible ? lots.filter((lot) => lot.vence_en && Number(lot.cantidad_disponible) > 0)
          .map((lot) => ({ qty: Number(lot.cantidad_disponible), expires: (lot.vence_en as Date).toISOString().slice(0, 10) })) : [],
        lastPurchase: purchase ? { qty: Number(purchase.cantidad), unitCost: Number(purchase.costo_unitario) }
          : { qty: Number(lastLot?.cantidad_inicial ?? 0), unitCost: Number(lastLot?.costo_unitario ?? 0) },
      };
    });
  }
  async create(data: { name: string; unit: 'g' | 'ml' | 'u'; minStock: number; perishable: boolean }) {
    if (!data.name.trim()) throw new BadRequestException('Nombre requerido');
    return this.repo.createIngredient(data);
  }
  async update(id: string, data: { name?: string; minStock?: number; perishable?: boolean; active?: boolean }) {
    const updated = await this.repo.updateIngredient(id, data);
    if (!updated) throw new NotFoundException('Insumo no encontrado');
    return updated;
  }
  async adjust(id: string, quantity: number, reason: string, userId: string) {
    if (!quantity || !reason.trim()) throw new BadRequestException('Cantidad y motivo requeridos');
    try { await this.repo.adjust(id, quantity, reason, userId); }
    catch (error) { if (error instanceof Error && error.message.includes('excede')) throw new BadRequestException(error.message); throw error; }
    return { ok: true };
  }
  movements(id: string) { return this.repo.movements(id); }
  consume(tx: Transaction<Database>, ingredientId: string, quantity: number, saleId: string, userId: string) {
    return this.repo.consume(tx, ingredientId, quantity, saleId, userId);
  }
  restore(tx: Transaction<Database>, saleId: string, userId: string) { return this.repo.restore(tx, saleId, userId); }
}
