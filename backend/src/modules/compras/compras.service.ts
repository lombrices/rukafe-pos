import { BadRequestException, Injectable } from '@nestjs/common';
import { ComprasRepository, type PurchaseLine } from './compras.repository';

@Injectable()
export class ComprasService {
  constructor(private readonly repo: ComprasRepository) {}
  list() { return this.repo.list(); }
  register(data: { supplier?: string; note?: string; items: PurchaseLine[] }, userId: string) {
    if (!data.items.length || data.items.some((item) => !(item.quantity > 0) || item.unitCost < 0)) {
      throw new BadRequestException('La compra requiere insumos con cantidad y costo válidos');
    }
    return this.repo.register(data, userId);
  }
}
