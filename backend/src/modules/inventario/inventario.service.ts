import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ApiIngredient, ApiMovement } from '@rukafe/domain/api';
import type { Transaction } from 'kysely';
import type { Lot } from '@rukafe/domain/types';
import type { Database } from '../../database/db.types.js';
import { requirementsForOrders } from '@rukafe/domain/rules/inventory';
import { CartaService } from '../carta/carta.service.js';
import { ComandasService } from '../comandas/comandas.service.js';
import { InventarioRepository } from './inventario.repository.js';

type LotRow = Awaited<ReturnType<InventarioRepository['snapshot']>>['lots'][number];

/** Lotes con vencimiento y saldo, en orden FIFO: el que vence antes primero (igual que al descontar). */
const availableLots = (lots: LotRow[]): Lot[] => lots
  .filter((lot): lot is LotRow & { vence_en: Date } => !!lot.vence_en && Number(lot.cantidad_disponible) > 0)
  .sort((a, b) => a.vence_en.getTime() - b.vence_en.getTime() || a.recibido_en.getTime() - b.recibido_en.getTime())
  .map((lot) => ({ id: lot.id, qty: Number(lot.cantidad_disponible), expires: lot.vence_en.toISOString().slice(0, 10),
    receivedAt: lot.recibido_en.toISOString() }));

@Injectable()
export class InventarioService {
  constructor(private readonly repo: InventarioRepository, private readonly carta: CartaService,
    private readonly orders: ComandasService) {}
  async ingredients(): Promise<ApiIngredient[]> {
    const [rows, catalog] = await Promise.all([this.repo.snapshot(), this.carta.getCarta()]);
    const committed = requirementsForOrders(await this.orders.list('abierta', catalog), catalog);
    return rows.ingredients.map((item) => {
      const lots = rows.lots.filter((lot) => lot.insumo_id === item.id);
      const lastPurchase = lots.find((lot) => lot.compra_detalle_id) ?? lots[0];
      const stock = Number(lots.reduce((sum, lot) => sum + Number(lot.cantidad_disponible), 0).toFixed(3));
      const reserved = committed.get(item.id) ?? 0;
      return {
        id: item.id, name: item.nombre, group: 'Insumos', unit: item.unidad, active: item.activo,
        stock, committed: reserved, free: Number((stock - reserved).toFixed(3)),
        minStock: Number(item.stock_minimo), unitCost: Number(lastPurchase?.costo_unitario ?? 0),
        perishable: item.perecible,
        lots: item.perecible ? availableLots(lots) : [],
        lastPurchase: { qty: Number(lastPurchase?.cantidad_inicial ?? 0), unitCost: Number(lastPurchase?.costo_unitario ?? 0) },
      };
    });
  }
  async create(data: { name: string; unit: 'g' | 'ml' | 'u'; minStock: number; perishable: boolean }) {
    const name = data.name.trim();
    if (!name) throw new BadRequestException('Nombre requerido');
    const row = await this.repo.createIngredient({ ...data, name });
    if (!row) throw new BadRequestException(`Ya existe un insumo llamado "${name}"`);
    return row;
  }
  async update(id: string, data: { name?: string; minStock?: number; perishable?: boolean }) {
    const name = data.name?.trim();
    const updated = await this.repo.updateIngredient(id, { ...data, name }).catch((error: { code?: string }) => {
      // Nombre único (también entre los eliminados, que conservan su nombre).
      if (error.code === '23505') throw new BadRequestException(`Ya existe un insumo llamado "${name}"`);
      throw error;
    });
    if (!updated) throw new NotFoundException('Insumo no encontrado');
    return updated;
  }
  async deactivate(id: string) {
    const removed = await this.repo.deactivate(id);
    if (!removed) throw new NotFoundException('Insumo no encontrado');
    return { ok: true, ...removed };
  }
  async adjust(id: string, quantity: number, reason: string, userId: string) {
    if (!quantity || !reason.trim()) throw new BadRequestException('Cantidad y motivo requeridos');
    if (!await this.repo.exists(id)) throw new NotFoundException('Insumo no encontrado');
    await this.repo.adjust(id, quantity, reason.trim(), userId);
    return { ok: true };
  }
  async movements(id: string): Promise<ApiMovement[]> {
    const rows = await this.repo.movements(id);
    return rows.map((row) => ({ id: row.id, type: row.tipo, qty: Number(row.cantidad), lotId: row.lote_id,
      reason: row.motivo, saleId: row.venta_id, purchaseId: row.compra_id, at: row.creado_en.toISOString() }));
  }
  consume(tx: Transaction<Database>, ingredientId: string, quantity: number, saleId: string, userId: string) {
    return this.repo.consume(tx, ingredientId, quantity, saleId, userId);
  }
  restore(tx: Transaction<Database>, saleId: string, userId: string) { return this.repo.restore(tx, saleId, userId); }
}
