import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { ApiSale, ChargeRequest, ChargeResult, SaleDetail } from '@rukafe/domain/api';
import { itemName, itemRecipe, itemUnitPrice, findOptions } from '@rukafe/domain/rules/pricing';
import { availableToday } from '@rukafe/domain/rules/catalog';
import { CartaService } from '../carta/carta.service.js';
import { ComandasService } from '../comandas/comandas.service.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { CobrosRepository } from './cobros.repository.js';


@Injectable()
export class CobrosService {
  constructor(private readonly repo: CobrosRepository, private readonly orders: ComandasService,
    private readonly carta: CartaService, private readonly inventory: InventarioService) {}

  async charge(orderId: string, key: string, request: ChargeRequest, userId: string): Promise<ChargeResult> {
    const { tip, payments, document = 'boleta' } = request;
    if (!Number.isInteger(tip) || tip < 0 || !payments.length || payments.some((payment) => !Number.isInteger(payment.monto) || payment.monto <= 0)) {
      throw new UnprocessableEntityException('Propina o pagos inválidos');
    }
    return this.repo.transaction(async (tx) => {
      let existing = await this.repo.findByKey(tx, key);
      if (existing) {
        if (existing.comanda_id !== orderId) throw new ConflictException('Clave usada en otra comanda');
        return this.result(existing);
      }
      const order = await this.orders.lock(tx, orderId);
      if (!order || order.estado !== 'abierta') {
        existing = await this.repo.findByKey(tx, key);
        if (existing?.comanda_id === orderId) return this.result(existing);
        throw new ConflictException('Comanda no abierta');
      }
      const catalog = await this.carta.getCarta(new Date(), tx);
      const lines = await this.orders.itemsForCheckout(tx, orderId, catalog);
      if (!lines.length) throw new UnprocessableEntityException('Comanda vacía');
      const validated = lines.map((line) => {
        const product = catalog.products.find((item) => item.id === line.productId);
        const presentation = product?.presentations.find((item) => item.id === line.presentationId);
        if (!product?.active || !availableToday(product, new Date().toISOString().slice(0, 10)) ||
          !presentation || presentation.prices[order.modalidad] === undefined) {
          throw new UnprocessableEntityException('Producto no disponible');
        }
        const unitPrice = itemUnitPrice(catalog, line, order.modalidad);
        const options = findOptions(catalog, line.optionIds);
        if (options.length !== line.optionIds.length) throw new UnprocessableEntityException('Adicional no disponible');
        return { line, product, presentation, unitPrice, options };
      });
      const subtotal = validated.reduce((sum, row) => sum + row.unitPrice * row.line.qty, 0);
      const total = subtotal + tip;
      if (payments.reduce((sum, payment) => sum + payment.monto, 0) !== total) {
        throw new UnprocessableEntityException('Los pagos no suman el total');
      }
      const table = order.mesa_id ? await this.repo.tableNumber(tx, order.mesa_id) : null;
      const label = table ? `Mesa ${table.numero}` : `Llevar${order.nombre_cliente ? `: ${order.nombre_cliente}` : ''}`;
      const sale = await this.repo.insertSale(tx, { orderId, mode: order.modalidad, label,
        subtotal, tip, total, document, userId, key });
      const changed = new Set<string>();
      const missing = new Set<string>();
      for (const row of validated) {
        let lineCost = 0;
        const requirement = new Map<string, number>();
        for (const recipe of itemRecipe(catalog, row.line, order.modalidad)) {
          requirement.set(recipe.ingredientId, (requirement.get(recipe.ingredientId) ?? 0) + recipe.qty * row.line.qty);
        }
        for (const [ingredientId, quantity] of [...requirement].sort(([a], [b]) => a.localeCompare(b))) {
          const consumption = await this.inventory.consume(tx, ingredientId, quantity, sale.id, userId);
          lineCost += consumption.cost;
          changed.add(ingredientId);
          if (consumption.missing > 0) missing.add(ingredientId);
        }
        const detail = await this.repo.insertDetail(tx, { saleId: sale.id, productId: row.product.id,
          presentationId: row.product.promo ? null : row.presentation.id,
          promotionId: row.product.promo ? row.product.id : null,
          name: itemName(row.product, row.presentation, row.options), presentationName: row.presentation.name,
          quantity: row.line.qty, unitPrice: row.unitPrice, unitCost: lineCost / row.line.qty });
        for (const option of row.options) await this.repo.insertOption(tx, detail.id, option);
      }
      for (const payment of payments) await this.repo.insertPayment(tx, sale.id, payment);
      await this.orders.close(tx, orderId);
      return this.result(sale, [...changed], [...missing]);
    });
  }
  async cancel(id: string, userId: string) {
    return this.repo.transaction(async (tx) => {
      const sale = await this.repo.lockSale(tx, id);
      if (!sale) throw new NotFoundException('Venta no encontrada');
      if (sale.estado !== 'valida') throw new ConflictException('Venta ya anulada');
      await this.inventory.restore(tx, id, userId);
      await this.repo.markCancelled(tx, id);
      return { id, state: 'anulada' };
    });
  }
  async sales(from?: Date, to?: Date, limit?: number): Promise<ApiSale[]> {
    return (await this.repo.list(from, to, limit)).map((row) => this.toApi(row));
  }
  async sale(id: string): Promise<SaleDetail> {
    const row = await this.repo.get(id);
    if (!row) throw new NotFoundException('Venta no encontrada');
    return { ...this.toApi(row), state: row.estado };
  }
  private result(sale: { id: string; numero: string | number; total: number }, changed: string[] = [],
    missing: string[] = []): ChargeResult {
    return { saleId: sale.id, numero: Number(sale.numero), total: sale.total, changedIngredients: changed, missingIngredients: missing };
  }
  private toApi(row: NonNullable<Awaited<ReturnType<CobrosRepository['get']>>>): ApiSale {
    const payments = row.payments.map((payment) => ({ medio: payment.medio, monto: payment.monto }));
    const [main] = [...payments].sort((a, b) => b.monto - a.monto);
    return {
      id: row.id, numero: Number(row.numero), at: row.vendida_en.toISOString(), mode: row.modalidad, label: row.etiqueta,
      subtotal: row.subtotal, tip: row.propina, total: row.total, document: row.tipo_documento, payment: main?.medio ?? 'efectivo', payments,
      lines: row.details.map((detail) => ({ productId: detail.producto_id,
        presentationId: detail.presentacion_id ?? detail.promocion_id ?? '',
        name: detail.nombre, qty: detail.cantidad, unitPrice: detail.precio_unitario,
        unitCost: Number(detail.costo_unitario), options: detail.options.map((option) => ({
          id: option.opcion_id, name: option.nombre, price: option.monto })) })),
    };
  }
}
