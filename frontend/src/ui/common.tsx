'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getMe } from '../infrastructure/api';

export const queryKeys = ['carta', 'mesas', 'comandas', 'inventario', 'ventas', 'dashboard', 'promociones', 'adicionales'] as const;

export function ErrorMessage({ error }: { error: unknown }) {
  return error ? <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error instanceof Error ? error.message : String(error)}</p> : null;
}

export function Notice({ text }: { text: string }) {
  return text ? <p role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-green-800">{text}</p> : null;
}

export function PageTitle({ title, detail }: { title: string; detail?: string }) {
  return <div className="mb-6"><h1 className="font-display text-3xl font-bold">{title}</h1>{detail && <p className="mt-1 text-sm text-muted">{detail}</p>}</div>;
}

/** Tras una escritura, vuelve a pedir todo lo que puede haber cambiado (stock, comandas, ventas). */
export function useRefresh() {
  const client = useQueryClient();
  return () => Promise.all(queryKeys.map((key) => client.invalidateQueries({ queryKey: [key] })));
}

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: getMe, staleTime: 60_000 });
}

export function useIsOwner() { return useMe().data?.rol === 'dueno'; }

export const inputClass = 'mt-1 w-full rounded-lg border border-line bg-page p-2';
export const primaryButton = 'w-full rounded-xl bg-forest p-3 font-bold text-white disabled:opacity-50';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={title}>
    <div className="mx-auto my-6 max-w-xl rounded-2xl bg-card p-6 shadow-xl">
      <div className="flex items-start justify-between gap-4"><h2 className="font-display text-xl font-bold">{title}</h2>
        <button onClick={onClose} aria-label="Cerrar" className="text-xl leading-none">×</button></div>
      {children}
    </div></div>;
}
