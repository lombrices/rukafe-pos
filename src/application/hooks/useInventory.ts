import { useMemo } from 'react';
import { stockHealth, type Purchase } from '../../domain/rules/inventory';
import { registerPurchase } from '../usecases';
import { useStore } from '../store';

export function useInventory() {
  const { state, apply, today, lastChange } = useStore();

  const items = useMemo(
    () =>
      state.ingredients.map((ing) => ({
        ...ing,
        ...stockHealth(ing, today),
        justChanged: lastChange.ingredientIds.includes(ing.id) && Date.now() - lastChange.at < 60_000,
      })),
    [state.ingredients, today, lastChange],
  );

  /** Lo urgente arriba: primero stock bajo (el más cerca de agotarse primero), luego lo que vence antes. */
  const attention = items
    .filter((i) => i.attention)
    .sort((a, b) => Number(b.low) - Number(a.low) || a.stock / Math.max(a.minStock, 1) - b.stock / Math.max(b.minStock, 1) || (a.expiry?.days ?? 99) - (b.expiry?.days ?? 99));
  const ok = items.filter((i) => !i.attention);

  return {
    items,
    attention,
    ok,
    purchase: (p: Purchase) => apply((s) => registerPurchase(s, p)),
    today,
  };
}
