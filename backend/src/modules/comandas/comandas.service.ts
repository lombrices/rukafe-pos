import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { ApiOrder, CatalogResponse, OrderState } from '@rukafe/domain/api';
import type { Guests } from '@rukafe/domain/types';
import { availableToday } from '@rukafe/domain/rules/catalog';
import { cartSubtotal, itemKey, priceFor } from '@rukafe/domain/rules/pricing';
import type { Transaction } from 'kysely';
import type { Database } from '../../database/db.types.js';
import { CartaService } from '../carta/carta.service.js';
import { ComandasRepository } from './comandas.repository.js';

@Injectable()
export class ComandasService {
  constructor(private readonly repo: ComandasRepository, private readonly carta: CartaService) {}
  async list(state: OrderState = 'abierta', catalog?: CatalogResponse): Promise<ApiOrder[]> {
    const [snapshot, carta] = await Promise.all([this.repo.snapshot(state), catalog ?? this.carta.getCarta()]);
    const productByPresentation = new Map(carta.products.flatMap((product) =>
      product.presentations.map((presentation) => [presentation.id, product.id] as const)));
    const optionIdsByItem = new Map<string, string[]>();
    for (const option of snapshot.options) {
      const ids = optionIdsByItem.get(option.comanda_item_id) ?? [];
      ids.push(option.opcion_id);
      optionIdsByItem.set(option.comanda_item_id, ids);
    }
    const today = new Date().toISOString().slice(0, 10);
    return snapshot.orders.map((row) => {
      const items = snapshot.items.filter((item) => item.comanda_id === row.id).map((item) => {
        const productId = item.promocion_id ?? productByPresentation.get(item.presentacion_id ?? '') ?? '';
        const presentationId = item.presentacion_id ?? item.promocion_id ?? '';
        const optionIds = optionIdsByItem.get(item.id) ?? [];
        return { id: item.id, key: itemKey(productId, presentationId, optionIds), productId,
          presentationId, optionIds, qty: item.cantidad };
      });
      return { id: row.id, table: row.mesa_numero ?? null, name: row.nombre_cliente ?? undefined,
        guests: row.adultos === null || row.ninos === null ? undefined : { adults: row.adultos, children: row.ninos },
        mode: row.modalidad, state: row.estado, openedAt: row.abierta_en.toISOString(), items,
        subtotal: cartSubtotal(items, carta, row.modalidad, [], today) };
    });
  }
  async open(data: { table: number | null; name?: string } & Partial<Guests>, userId: string) {
    const order = data.table === null ? this.takeawayOrder(data) : await this.tableOrder(data.table, data);
    try { return await this.repo.open(order, userId); }
    catch (error) { if ((error as { code?: string }).code === '23505') throw new ConflictException('Mesa ocupada'); throw error; }
  }
  private takeawayOrder({ name, adults, children }: { name?: string } & Partial<Guests>) {
    if (!name?.trim()) throw new BadRequestException('Nombre requerido para llevar');
    if (adults !== undefined || children !== undefined) throw new BadRequestException('Adultos y niños solo aplican a mesas');
    return { tableId: null, name: name.trim(), mode: 'llevar' as const, guests: null };
  }
  private async tableOrder(table: number, { name, adults, children }: { name?: string } & Partial<Guests>) {
    if (adults === undefined || children === undefined) throw new BadRequestException('Indica cuántos adultos y niños hay en la mesa');
    const found = await this.repo.table(table);
    if (!found?.activa) throw new BadRequestException('Mesa no disponible');
    return { tableId: found.id, name: name?.trim() || null, mode: 'servir' as const, guests: { adults, children } };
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
  async itemsForCheckout(tx: Transaction<Database>, orderId: string, catalog: CatalogResponse) {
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
