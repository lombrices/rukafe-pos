import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ApiPromotion } from '@rukafe/domain/api';
import { CartaService } from '../carta/carta.service.js';
import { PromocionesRepository, type PromotionInput } from './promociones.repository.js';

@Injectable()
export class PromocionesService {
  constructor(private readonly repo: PromocionesRepository, private readonly carta: CartaService) {}
  async list(): Promise<ApiPromotion[]> {
    const { promotions, items, days } = await this.repo.list();
    return promotions.map((row) => ({ id: row.id, name: row.nombre, price: row.monto, active: row.activa,
      items: items.filter((item) => item.promocion_id === row.id).map((item) => ({ presentationId: item.presentacion_id, qty: item.cantidad })),
      weekdays: days.filter((day) => day.promocion_id === row.id).map((day) => day.dia_semana) }));
  }
  async save(input: PromotionInput) {
    if (!input.name.trim() || !Number.isInteger(input.price) || input.price <= 0 || !input.items.length ||
      !input.weekdays.length || new Set(input.weekdays).size !== input.weekdays.length ||
      new Set(input.items.map((item) => item.presentationId)).size !== input.items.length ||
      input.items.some((item) => !Number.isInteger(item.qty) || item.qty <= 0) ||
      input.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
      throw new BadRequestException('Promoción inválida');
    }
    const catalog = await this.carta.getCarta();
    const allowed = new Set(catalog.products.filter((product) => !product.promo && product.active)
      .flatMap((product) => product.presentations.map((presentation) => presentation.id)));
    if (input.items.some((item) => !allowed.has(item.presentationId))) {
      throw new BadRequestException('Presentación no disponible');
    }
    const result = await this.repo.save(input);
    if (!result) throw new NotFoundException('Promoción no encontrada');
    return result;
  }
  async disable(id: string) {
    const result = await this.repo.disable(id);
    if (!result) throw new NotFoundException('Promoción no encontrada');
    return result;
  }
}
