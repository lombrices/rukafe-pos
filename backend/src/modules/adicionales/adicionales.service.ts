import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { OptionGroup } from '@rukafe/domain/types';
import { AdicionalesRepository, type GroupInput } from './adicionales.repository.js';

@Injectable()
export class AdicionalesService {
  constructor(private readonly repo: AdicionalesRepository) {}
  async list(): Promise<OptionGroup[]> {
    const { groups, options, recipes } = await this.repo.list();
    return groups.map((group) => ({ id: group.id, name: group.nombre, min: group.min_sel, max: group.max_sel,
      options: options.filter((option) => option.grupo_opcion_id === group.id).map((option) => ({
        id: option.id, name: option.nombre, price: option.monto,
        recipe: recipes.filter((line) => line.opcion_id === option.id)
          .map((line) => ({ ingredientId: line.insumo_id, qty: Number(line.cantidad) })) })) }));
  }
  async save(input: GroupInput): Promise<OptionGroup> {
    if (!input.name.trim() || !Number.isInteger(input.min) || !Number.isInteger(input.max) ||
      input.min < 0 || input.max < input.min || input.max > input.options.length ||
      new Set(input.options.map((option) => option.name.trim().toLowerCase())).size !== input.options.length ||
      input.options.some((option) => !option.name.trim() || !Number.isInteger(option.price) || option.price < 0 ||
        option.recipe.some((line) => !(line.qty > 0)))) throw new BadRequestException('Grupo de adicionales inválido');
    const group = { ...input, name: input.name.trim(),
      options: input.options.map((option) => ({ ...option, name: option.name.trim() })) };
    const result = await this.repo.save(group);
    if (!result) throw new NotFoundException('Grupo no encontrado');
    // Devuelve el grupo tal como quedó, para que la Carta lo muestre sin recargar todo el catálogo.
    return { id: result.id, name: group.name, min: group.min, max: group.max,
      options: group.options.map((option, index) => ({ id: result.optionIds[index], name: option.name,
        price: option.price, recipe: option.recipe.map((line) => ({ ingredientId: line.ingredientId, qty: line.qty })) })) };
  }
  async disable(id: string) {
    const result = await this.repo.disable(id);
    if (!result) throw new NotFoundException('Grupo no encontrado');
    return result;
  }
}
