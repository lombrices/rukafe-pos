// Repositorio simulado. En el MVP real esto sería una API (NestJS + PostgreSQL);
// aquí guarda el estado en el navegador para que la demo sobreviva a una recarga.

import type { AppState } from '../domain/types';
import { STATE_VERSION } from '../data/seed';

export interface StateRepository {
  load(): AppState | undefined;
  save(state: AppState): void;
  clear(): void;
}

const KEY = 'rukafe-prototipo-v1';

export const localStateRepository: StateRepository = {
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return undefined;
      const parsed = JSON.parse(raw) as AppState;
      return parsed.version === STATE_VERSION ? parsed : undefined;
    } catch {
      return undefined;
    }
  },
  save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* sin almacenamiento disponible: la demo sigue en memoria */
    }
  },
  clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nada que limpiar */
    }
  },
};
