import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { STOCK_SHORTAGE, TRASH_DAYS, type ApiOrder, type CatalogResponse, type OrderState, type StockShortage } from '@rukafe/domain/api';
import type { Guests } from '@rukafe/domain/types';
import { availableToday } from '@rukafe/domain/rules/catalog';
import { requirementsFor, requirementsForOrders, shortageText, stockShortages } from '@rukafe/domain/rules/inventory';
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
    return this.toOrders(snapshot, carta);
  }
  private toOrders(snapshot: Awaited<ReturnType<ComandasRepository['snapshot']>>, carta: CatalogResponse): ApiOrder[] {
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
        closedAt: row.cerrada_en?.toISOString(),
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
    if (adults !== undefined || children !== undefined) throw new BadRequestException('Las personas solo aplican a mesas');
    return { tableId: null, name: name.trim(), mode: 'llevar' as const, guests: null };
  }
  private async tableOrder(table: number, { name, adults, children }: { name?: string } & Partial<Guests>) {
    if (adults === undefined || children === undefined) throw new BadRequestException('Indica cuántas personas hay en la mesa');
    const found = await this.repo.table(table);
    if (!found?.activa) throw new BadRequestException('Mesa no disponible');
    return { tableId: found.id, name: name?.trim() || null, mode: 'servir' as const, guests: { adults, children } };
  }
  async addItem(orderId: string, data: { productId: string; presentationId: string; optionIds?: string[]; quantity: number },
    allowShortage = false) {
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
    const presentationKey = product.promo ? product.id : data.presentationId;
    const line = { key: '', productId: product.id, presentationId: presentationKey, optionIds, qty: data.quantity };
    return this.repo.transaction(async (tx) => {
      await this.repo.lockStock(tx);
      const locked = await this.repo.lock(tx, orderId);
      if (!locked || locked.estado !== 'abierta') throw new ConflictException('Comanda no abierta');
      if (!allowShortage) await this.assertStock(tx, carta, locked.modalidad, [line]);
      const id = await this.repo.addItem(tx, orderId, product.promo ? null : data.presentationId,
        product.promo ? product.id : null, optionIds, data.quantity);
      return { id };
    });
  }
  async setQuantity(orderId: string, itemId: string, quantity: number, allowShortage = false) {
    const carta = await this.carta.getCarta();
    return this.repo.transaction(async (tx) => {
      await this.repo.lockStock(tx);
      const locked = await this.repo.lock(tx, orderId);
      if (!locked || locked.estado !== 'abierta') throw new NotFoundException('Línea o comanda no encontrada');
      const current = (await this.itemsForCheckout(tx, orderId, carta)).find((item) => item.id === itemId);
      if (!current) throw new NotFoundException('Línea o comanda no encontrada');
      // Solo lo que se suma por encima de lo que la línea ya tenía comprometido.
      if (!allowShortage && quantity > current.qty) {
        await this.assertStock(tx, carta, locked.modalidad, [{ ...current, qty: quantity - current.qty }]);
      }
      await this.repo.setQuantity(tx, itemId, quantity);
      return { ok: true };
    });
  }
  /**
   * Compara lo que piden las líneas con el stock libre (lotes menos lo comprometido en comandas abiertas).
   * Sin receta no hay faltante. Responde 409 con los insumos que no alcanzan.
   */
  private async assertStock(tx: Transaction<Database>, carta: CatalogResponse, mode: 'servir' | 'llevar',
    lines: { key: string; productId: string; presentationId: string; optionIds: string[]; qty: number }[]) {
    const need = requirementsFor(lines, carta, mode);
    if (!need.size) return;
    const [rows, snapshot] = await Promise.all([this.repo.stock(tx, [...need.keys()]), this.repo.snapshot('abierta', tx)]);
    const committed = requirementsForOrders(this.toOrders(snapshot, carta), carta);
    const info = new Map(rows.map((row) => [row.id, row]));
    const shortages: StockShortage[] = stockShortages(need, (id) => Number(info.get(id)?.stock ?? 0) - (committed.get(id) ?? 0))
      .flatMap(({ ingredientId, needed, free }) => {
        const row = info.get(ingredientId);
        return row ? [{ ingredientId, name: row.nombre, unit: row.unidad, needed, free }] : [];
      });
    if (shortages.length) {
      throw new ConflictException({ statusCode: 409, code: STOCK_SHORTAGE, message: shortageText(shortages), shortages });
    }
  }
  /** Cambia cuántas personas hay en la mesa. Se guarda como total; la base ya no separa adultos y niños. */
  async setPeople(id: string, people: number) {
    if (!Number.isInteger(people) || people < 1 || people > 99) throw new BadRequestException('Indica entre 1 y 99 personas');
    if (!await this.repo.setPeople(id, people)) throw new ConflictException('Comanda no abierta o no es de mesa');
    return { ok: true };
  }
  /**
   * Cambia la comanda de mesa. Si la mesa de destino está libre, la comanda se mueve.
   * Si ya tiene una comanda abierta, se juntan: los productos y las personas pasan a la de destino
   * y la de origen se cierra vacía. Devuelve la comanda que queda abierta.
   */
  async moveToTable(id: string, table: number): Promise<{ id: string; merged: boolean }> {
    const found = await this.repo.table(table);
    if (!found?.activa) throw new BadRequestException('Mesa no disponible');
    return this.repo.transaction(async (tx) => {
      const source = await this.repo.lock(tx, id);
      if (!source || source.estado !== 'abierta') throw new ConflictException('Comanda no abierta');
      if (source.modalidad !== 'servir') throw new BadRequestException('Solo se cambian de mesa las comandas de mesa');
      if (source.mesa_id === found.id) return { id, merged: false };
      const target = await this.repo.openAtTable(tx, found.id);
      if (!target) {
        await this.repo.moveTable(tx, id, found.id);
        return { id, merged: false };
      }
      await this.repo.lock(tx, target.id);
      await this.repo.mergeInto(tx, id, target.id);
      return { id: target.id, merged: true };
    }).catch((error: unknown) => {
      // Otra persona abrió esa mesa justo ahora: se puede reintentar y se juntarán.
      if ((error as { code?: string }).code === '23505') throw new ConflictException('La mesa se acaba de ocupar; inténtalo de nuevo');
      throw error;
    });
  }
  /** Comandas canceladas que todavía se pueden restaurar. Antes, borra las que pasaron el plazo. */
  async trash(): Promise<ApiOrder[]> {
    await this.repo.purgeTrash(TRASH_DAYS);
    const orders = await this.list('anulada');
    // Las que se cerraron vacías (o se juntaron con otra mesa) no tienen nada que recuperar.
    return orders.filter((order) => order.items.length > 0);
  }
  /** Vuelve a abrir una comanda cancelada, en su misma mesa si sigue libre. */
  async restore(id: string) {
    try {
      return await this.repo.transaction(async (tx) => {
        const order = await this.repo.lock(tx, id);
        if (!order || order.estado !== 'anulada') throw new NotFoundException('La comanda no está en la papelera');
        if (!order.cerrada_en || Date.now() - order.cerrada_en.getTime() > TRASH_DAYS * 86_400_000) {
          throw new ConflictException('Pasó el plazo para restaurarla');
        }
        if (!await this.repo.hasItems(tx, id)) throw new ConflictException('La comanda no tiene productos');
        await this.repo.reopen(tx, id);
        return { ok: true };
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('Esa mesa ya tiene otra comanda abierta. Cóbrala, muévela o cancélala y vuelve a intentarlo.');
      }
      throw error;
    }
  }
  async deleteFromTrash(id: string) {
    if (!await this.repo.deleteCancelled(id)) throw new NotFoundException('La comanda no está en la papelera');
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
