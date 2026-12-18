import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import type { AppState } from './domain/types';
import { STATE_VERSION } from './data/seed';
import { StoreProvider } from './application/store';
import { localStateRepository } from './infrastructure/stateRepository';
import { App } from './ui/App';

// Composición: aquí se elige la implementación del repositorio (hoy local, mañana una API).
const start = (data?: unknown) => {
  const initial = (data as AppState | undefined)?.version === STATE_VERSION ? (data as AppState) : undefined;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <StoreProvider repo={localStateRepository} initial={initial}>
        <App />
      </StoreProvider>
    </StrictMode>,
  );
};

const hot = (window as unknown as { claude?: { hot?: { ready?: (fn: (d: unknown) => void) => void; data?: unknown } } }).claude?.hot;
if (hot?.ready) hot.ready(start);
else start(hot?.data);
