'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AdjustmentRequest } from '@rukafe/domain/api';
import type { Unit } from '@rukafe/domain/types';
import { stockHealth, type Purchase } from '@rukafe/domain/rules/inventory';
import { adjustStock, createIngredient, deleteIngredient, getIngredients, registerPurchase, updateIngredient } from '../../infrastructure/api';
import { errorText, useIsOwner, useRefresh, useScreenState } from '../session';

export function useInventory() {
  const { today, lastChange } = useScreenState();
  const refresh = useRefresh();
  const isOwner = useIsOwner();
  const query = useQuery({ queryKey: ['inventario'], queryFn: getIngredients, refetchInterval: 10_000 });
  const [error, setError] = useState<string | null>(null);
  const write = (request: () => Promise<unknown>) => {
    setError(null);
    return request().then(() => { void refresh(['inventario']); return true; },
      (cause) => { setError(errorText(cause)); return false; });
  };

  const items = useMemo(
    () => (query.data ?? []).filter((ing) => ing.active).map((ing) => ({
      ...ing,
      ...stockHealth(ing, today),
      justChanged: lastChange.ingredientIds.includes(ing.id) && Date.now() - lastChange.at < 60_000,
    })),
    [query.data, today, lastChange],
  );

  /** Lo urgente arriba: primero stock bajo (el más cerca de agotarse primero), luego lo que vence antes. */
  const attention = items
    .filter((i) => i.attention)
    .sort((a, b) => Number(b.low) - Number(a.low) || a.stock / Math.max(a.minStock, 1) - b.stock / Math.max(b.minStock, 1) || (a.expiry?.days ?? 99) - (b.expiry?.days ?? 99));
  const ok = items.filter((i) => !i.attention);

  return {
    loading: query.isPending,
    loadError: query.error,
    error, dismissError: () => setError(null),
    isOwner,
    items,
    attention,
    ok,
    purchase: (p: Purchase) => write(() => registerPurchase({ items: [{ ingredientId: p.ingredientId, quantity: p.qty, unitCost: p.unitCost, expires: p.expires }] })),
    /** Merma (cantidad negativa) o ajuste de conteo (positiva), siempre con motivo. */
    adjust: (body: AdjustmentRequest) => write(() => adjustStock(body)),
    createIngredient: (body: { name: string; unit: Unit; minStock: number; perishable: boolean }) => write(() => createIngredient(body)),
    updateIngredient: (id: string, body: { name?: string; minStock?: number; perishable?: boolean }) => write(() => updateIngredient(id, body)),
    deleteIngredient: (id: string) => write(async () => {
      const result = await deleteIngredient(id);
      void refresh(['carta']);
      return result;
    }),
    today,
  };
}
