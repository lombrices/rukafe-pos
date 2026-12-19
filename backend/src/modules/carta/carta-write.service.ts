import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { productProblems } from '@rukafe/domain/rules/catalog';
import { CartaWriteRepository, type ProductInput } from './carta-write.repository.js';

@Injectable()
export class CartaWriteService {
  constructor(private readonly repo: CartaWriteRepository) {}
  createCategory(name: string) {
    if (!name.trim()) throw new BadRequestException('Nombre requerido');
    return this.repo.createCategory(name.trim());
  }
  async updateCategory(id: string, patch: { name?: string; hidden?: boolean }) {
    const result = await this.repo.updateCategory(id, { ...patch, name: patch.name?.trim() });
    if (!result) throw new NotFoundException('Categoría no encontrada');
    return result;
  }
  async deleteCategory(id: string) {
    const result = await this.repo.deleteCategory(id);
    if (!result) throw new NotFoundException('Categoría no encontrada');
    return result;
  }
  async setActive(id: string, active: boolean) {
    const result = await this.repo.setActive(id, active);
    if (!result) throw new NotFoundException('Producto no encontrado');
    return result;
  }
  async archiveProduct(id: string) {
    const result = await this.repo.archiveProduct(id);
    if (!result) throw new NotFoundException('Producto no encontrado');
    return result;
  }
  async saveProduct(input: ProductInput) {
    const issues = productProblems({ ...input, presentations: input.presentations.map((item) => ({ ...item, id: item.id ?? '' })) });
    if (issues.length) throw new BadRequestException(issues);
    if (input.presentations.some((presentation) =>
      [...presentation.recipe.servir, ...(presentation.recipe.llevar ?? [])].some((line) =>
        !Number.isFinite(line.qty) || line.qty <= 0))) throw new BadRequestException('Receta inválida');
    const result = await this.repo.saveProduct(input);
    if (!result) throw new NotFoundException('Producto no encontrado');
    return result;
  }
}
