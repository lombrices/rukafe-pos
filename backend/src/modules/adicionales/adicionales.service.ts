import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AdicionalesRepository, type GroupInput } from './adicionales.repository';

@Injectable()
export class AdicionalesService {
  constructor(private readonly repo: AdicionalesRepository) {}
  async save(input: GroupInput) {
    if (!input.name.trim() || !Number.isInteger(input.min) || !Number.isInteger(input.max) ||
      input.min < 0 || input.max < input.min || input.max > input.options.length ||
      new Set(input.options.map((option) => option.name.trim().toLowerCase())).size !== input.options.length ||
      input.options.some((option) => !option.name.trim() || !Number.isInteger(option.price) || option.price < 0 ||
        option.recipe.some((line) => !(line.qty > 0)))) throw new BadRequestException('Grupo de adicionales inválido');
    const result = await this.repo.save(input);
    if (!result) throw new NotFoundException('Grupo no encontrado');
    return result;
  }
  async disable(id: string) {
    const result = await this.repo.disable(id);
    if (!result) throw new NotFoundException('Grupo no encontrado');
    return result;
  }
}
