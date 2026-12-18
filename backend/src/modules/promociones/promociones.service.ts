import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CartaService } from '../carta/carta.service';
import { PromocionesRepository, type PromotionInput } from './promociones.repository';

@Injectable()
export class PromocionesService {
  constructor(private readonly repo: PromocionesRepository, private readonly carta: CartaService) {}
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
