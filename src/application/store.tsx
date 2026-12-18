import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState } from '../domain/types';
import { createInitialState } from '../data/seed';
import { ymd } from '../domain/rules/dates';
import type { StateRepository } from '../infrastructure/stateRepository';

interface Store {
  state: AppState;
  /** Aplica un caso de uso (estado → estado). */
  apply: (fn: (s: AppState) => AppState) => void;
  reset: () => void;
  /** Día de hoy en hora local, YYYY-MM-DD. */
  today: string;
  /** Marca de cambios, para destacar lo que se actualizó tras una venta. */
  lastChange: { at: number; ingredientIds: string[] };
  markChanged: (ingredientIds: string[]) => void;
  /** Comanda que se está atendiendo en Vender (estado de pantalla, no se guarda). */
  activeOrderId: string | null;
  setActiveOrderId: (id: string | null) => void;
}

const Ctx = createContext<Store | null>(null);

declare global {
  interface Window {
    claude?: { hot?: { snapshot: (fn: () => unknown) => void } };
  }
}

export function StoreProvider({ repo, initial, children }: { repo: StateRepository; initial?: AppState; children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => initial ?? repo.load() ?? createInitialState());
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [lastChange, setLastChange] = useState({ at: 0, ingredientIds: [] as string[] });
  const ref = useRef(state);
  ref.current = state;

  useEffect(() => {
    repo.save(state);
  }, [repo, state]);

  useEffect(() => {
    window.claude?.hot?.snapshot(() => ref.current);
  }, []);

  const apply = useCallback((fn: (s: AppState) => AppState) => setState(fn), []);
  const reset = useCallback(() => {
    repo.clear();
    setState(createInitialState());
  }, [repo]);
  const markChanged = useCallback((ingredientIds: string[]) => setLastChange({ at: Date.now(), ingredientIds }), []);

  const value = useMemo<Store>(() => {
    const today = ymd(new Date());
    return { state, apply, reset, today, lastChange, markChanged, activeOrderId, setActiveOrderId };
  }, [state, apply, reset, lastChange, markChanged, activeOrderId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
};
