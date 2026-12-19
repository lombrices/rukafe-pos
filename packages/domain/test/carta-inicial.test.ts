import { describe, expect, it } from 'vitest';
import { initialCategories, initialLines, initialOptionGroups, initialProducts } from '../fixtures/carta-inicial';
import { productProblems } from '../src/rules/catalog';
import { presentationsFor } from '../src/rules/pricing';

const products = initialProducts();

describe('carta inicial de producción', () => {
  it('cada producto pasa las mismas validaciones que al guardarlo desde Carta', () => {
    for (const product of products) expect(productProblems(product), product.name).toEqual([]);
  });
  it('no trae insumos ni recetas', () => {
    expect(products.flatMap((p) => p.presentations).every((pr) => pr.recipe.servir.length === 0 && !pr.recipe.llevar?.length)).toBe(true);
    expect(initialOptionGroups().flatMap((g) => g.options).every((o) => o.recipe.length === 0)).toBe(true);
  });
  it('categorías, líneas y adicionales que usan los productos existen', () => {
    const categories = new Set(initialCategories().map((c) => c.id));
    const lines = new Set(initialLines().map((l) => l.id));
    const groups = new Set(initialOptionGroups().map((g) => g.id));
    for (const p of products) {
      expect(categories.has(p.categoryId), p.name).toBe(true);
      if (p.lineId) expect(lines.has(p.lineId), p.name).toBe(true);
      for (const g of p.optionGroupIds) expect(groups.has(g), p.name).toBe(true);
    }
  });
  it('nombres sin repetir y todo se puede vender para servir o para llevar', () => {
    expect(new Set(products.map((p) => p.name)).size).toBe(products.length);
    for (const p of products) {
      expect(new Set(p.presentations.map((pr) => pr.name)).size, p.name).toBe(p.presentations.length);
      expect(presentationsFor(p, 'servir').length + presentationsFor(p, 'llevar').length, p.name).toBeGreaterThan(0);
    }
  });
  it('respeta los precios de la carta impresa', () => {
    const price = (name: string, pres: string) => products.find((p) => p.name === name)!.presentations.find((pr) => pr.name === pres)!.prices;
    expect(price('Americano', 'Taza')).toEqual({ servir: 3000 });
    expect(price('Americano Marley', 'Mediano')).toEqual({ llevar: 2700 });
    expect(price('Mocaccino', 'Grande')).toEqual({ llevar: 4300 });
    expect(price('Infusión', 'Tetera 500 cc')).toEqual({ servir: 5000 });
    expect(price('Kombucha', 'Unidad')).toEqual({ servir: 3500, llevar: 3500 });
  });
});
