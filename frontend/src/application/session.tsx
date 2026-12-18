'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ymd } from '@rukafe/domain/rules/dates';
import { getMe } from '../infrastructure/api';

/**
 * Estado de pantalla que no vive en la base: la comanda que se está atendiendo y
 * los insumos que acaban de cambiar (para destacarlos en Inventario).
 */
interface ScreenState {
  today: string;
  activeOrderId: string | null;
  setActiveOrderId: (id: string | null) => void;
  lastChange: { at: number; ingredientIds: string[] };
  markChanged: (ingredientIds: string[]) => void;
}

const Ctx = createContext<ScreenState | null>(null);

export function ScreenStateProvider({ children }: { children: ReactNode }) {
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [lastChange, setLastChange] = useState({ at: 0, ingredientIds: [] as string[] });
  const markChanged = useCallback((ingredientIds: string[]) => setLastChange({ at: Date.now(), ingredientIds }), []);
  const value = useMemo(() => ({ today: ymd(new Date()), activeOrderId, setActiveOrderId, lastChange, markChanged }),
    [activeOrderId, lastChange, markChanged]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useScreenState = () => {
  const value = useContext(Ctx);
  if (!value) throw new Error('useScreenState fuera de ScreenStateProvider');
  return value;
};

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: getMe, staleTime: 60_000 });
export const useIsOwner = () => useMe().data?.rol === 'dueno';

/** Claves de TanStack Query que cambian tras vender, comprar o editar la carta. */
const KEYS = ['carta', 'mesas', 'comandas', 'inventario', 'ventas', 'dashboard', 'promociones', 'adicionales'];
export function useRefresh() {
  const client = useQueryClient();
  return useCallback(() => Promise.all(KEYS.map((key) => client.invalidateQueries({ queryKey: [key] }))), [client]);
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
