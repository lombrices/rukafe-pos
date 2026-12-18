import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { OpenOrder } from '@rukafe/domain/types';
import { availableToday } from '@rukafe/domain/rules/catalog';
import { cartSubtotal, itemKey, priceFor } from '@rukafe/domain/rules/pricing';
import type { Transaction } from 'kysely';
import type { Database } from '../../database/db.types';
import { CartaService } from '../carta/carta.service';
import { ComandasRepository } from './comandas.repository';

export type ApiOrder = OpenOrder & { subtotal: number; items: Array<OpenOrder['items'][number] & { id: string }> };

@Injectable()
export class ComandasService {
  constructor(private readonly repo: ComandasRepository, private readonly carta: CartaService) {}
  async list(): Promise<ApiOrder[]> {
    const [snapshot, catalog] = await Promise.all([this.repo.snapshot(), this.carta.getCarta()]);
    const productByPresentation = new Map(catalog.products.flatMap((product) =>
      product.presentations.map((presentation) => [presentation.id, product.id] as const)));
    const optionIdsByItem = new Map<string, string[]>();
    for (const option of snapshot.options) {
      const ids = optionIdsByItem.get(option.comanda_item_id) ?? [];
      ids.push(option.opcion_id);
      optionIdsByItem.set(option.comanda_item_id, ids);
    }
    return snapshot.orders.map((row) => {
      const items = snapshot.items.filter((item) => item.comanda_id === row.id).map((item) => {
        const productId = item.promocion_id ?? productByPresentation.get(item.presentacion_id ?? '') ?? '';
        const presentationId = item.presentacion_id ?? item.promocion_id ?? '';
        const optionIds = optionIdsByItem.get(item.id) ?? [];
        return { id: item.id, key: itemKey(productId, presentationId, optionIds), productId,
          presentationId, optionIds, qty: item.cantidad };
      });
      const order: ApiOrder = { id: row.id, table: null, name: row.nombre_cliente ?? undefined,
        mode: row.modalidad, openedAt: row.abierta_en.toISOString(), items,
        subtotal: cartSubtotal(items, catalog, row.modalidad, [], new Date().toISOString().slice(0, 10)) };
      return order;
    });
  }
  async listWithTables() {
    const orders = await this.list();
    const snapshot = await this.repo.snapshot();
    const byId = new Map(snapshot.orders.map((row) => [row.id, row]));
    const tables = await Promise.all(snapshot.orders.filter((row) => row.mesa_id).map(async (row) => {
      const table = await this.repo.tableById(row.mesa_id!);
      return [row.id, table?.numero ?? null] as const;
    }));
    const byTable = new Map(tables);
    return orders.map((order) => ({ ...order, table: byId.get(order.id)?.mesa_id ? byTable.get(order.id) ?? null : null }));
  }
  async open(table: number | null, name: string | undefined, userId: string) {
    if (table === null && !name?.trim()) throw new BadRequestException('Nombre requerido para llevar');
    const found = table === null ? null : await this.repo.table(table);
    if (table !== null && (!found || !found.activa)) throw new BadRequestException('Mesa no disponible');
    try { return await this.repo.open(found?.id ?? null, name?.trim() ?? null, table === null ? 'llevar' : 'servir', userId); }
    catch (error) { if ((error as { code?: string }).code === '23505') throw new ConflictException('Mesa ocupada'); throw error; }
  }
  async addItem(orderId: string, data: { productId: string; presentationId: string; optionIds?: string[]; quantity: number }) {
    const order = await this.repo.get(orderId);
    if (!order || order.estado !== 'abierta') throw new ConflictException('Comanda no abierta');
    const carta = await this.carta.getCarta();
    const product = carta.products.find((item) => item.id === data.productId);
    if (!product?.active || !availableToday(product, new Date().toISOString().slice(0, 10))) {
      throw new UnprocessableEntityException('Producto no disponible');
    }
    const presentation = product.presentations.find((item) => item.id === data.presentationId);
    if (!presentation || priceFor(presentation, order.modalidad) === undefined) {
      throw new UnprocessableEntityException('Presentación no disponible');
    }
    const optionIds = [...new Set(data.optionIds ?? [])];
    if (product.promo && optionIds.length) throw new UnprocessableEntityException('La promoción no admite adicionales');
    for (const groupId of product.optionGroupIds) {
      const group = carta.optionGroups.find((item) => item.id === groupId);
      if (!group) continue;
      const count = optionIds.filter((id) => group.options.some((option) => option.id === id)).length;
      if (count < group.min || count > group.max) throw new UnprocessableEntityException(`Opciones inválidas en ${group.name}`);
    }
    const allowed = new Set(carta.optionGroups.filter((group) => product.optionGroupIds.includes(group.id))
      .flatMap((group) => group.options.map((option) => option.id)));
    if (optionIds.some((id) => !allowed.has(id))) throw new UnprocessableEntityException('Adicional no permitido');
    const id = await this.repo.addItem(orderId, product.promo ? null : data.presentationId,
      product.promo ? product.id : null, optionIds, data.quantity);
    if (!id) throw new ConflictException('Comanda no abierta');
    return { id };
  }
  async setQuantity(orderId: string, itemId: string, quantity: number) {
    const ok = await this.repo.setQuantity(orderId, itemId, quantity);
    if (!ok) throw new NotFoundException('Línea o comanda no encontrada');
    return { ok: true };
  }
  async cancel(id: string) {
    if (!await this.repo.cancel(id)) throw new ConflictException('Comanda no abierta');
    return { ok: true };
  }
  lock(tx: Transaction<Database>, id: string) { return this.repo.lock(tx, id); }
  close(tx: Transaction<Database>, id: string) { return this.repo.close(tx, id); }
  async itemsForCheckout(tx: Transaction<Database>, orderId: string, catalog: Awaited<ReturnType<CartaService['getCarta']>>) {
    const { items, options } = await this.repo.items(tx, orderId);
    const productByPresentation = new Map(catalog.products.flatMap((product) =>
      product.presentations.map((presentation) => [presentation.id, product.id] as const)));
    return items.map((item) => {
      const productId = item.promocion_id ?? productByPresentation.get(item.presentacion_id ?? '') ?? '';
      const presentationId = item.presentacion_id ?? item.promocion_id ?? '';
      return { id: item.id, productId, presentationId, optionIds: options.filter((option) => option.comanda_item_id === item.id)
        .map((option) => option.opcion_id), qty: item.cantidad,
        key: itemKey(productId, presentationId) };
    });
  }
}
