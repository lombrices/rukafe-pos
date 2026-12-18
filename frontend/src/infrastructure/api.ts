import type { Category, Ingredient, Line, OpenOrder, OptionGroup, Product, Sale } from '@rukafe/domain/types';

export type CatalogResponse = { categories: Category[]; lines: Line[]; products: Product[];
  optionGroups: OptionGroup[]; promosToday: Product[] };
export type ApiOrder = Omit<OpenOrder, 'items'> & { subtotal: number; items: Array<OpenOrder['items'][number] & { id: string }> };
export type ApiTable = { id: string; numero: number; activa: boolean; comandaId: string | null };
export type DashboardSummary = { revenue: number; tips: number; tickets: number; avgTicket: number;
  margin: number; marginPct: number; llevarShare: number; payments: Record<string, number> };

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, { credentials: 'include', cache: 'no-store',
    ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  if (!response.ok) {
    let message = `Error ${response.status}`;
    try { const body = await response.json(); message = Array.isArray(body.message) ? body.message.join(', ') : body.message ?? message; }
    catch { /* Respuesta sin JSON. */ }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const getCatalog = () => api<CatalogResponse>('/carta');
export const getOrders = () => api<ApiOrder[]>('/comandas');
export const getTables = () => api<ApiTable[]>('/mesas');
export const getIngredients = () => api<Ingredient[]>('/inventario/insumos');
export const getSales = () => api<Sale[]>('/ventas');

export const post = <T>(path: string, body: unknown, headers?: HeadersInit) => api<T>(path,
  { method: 'POST', body: JSON.stringify(body), headers });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export const remove = <T>(path: string) => api<T>(path, { method: 'DELETE' });
