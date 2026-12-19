// Cliente de la API de NestJS. Los tipos de respuesta vienen de @rukafe/domain/api, el mismo
// contrato que usan los services del backend: si cambia, falla el typecheck de ambos lados.
import type {
  AdjustmentRequest, ApiIngredient, ApiMovement, ApiOrder, ApiPromotion, ApiPurchase, ApiSale, ApiTable,
  CatalogResponse, ChargeRequest, StockShortageError, ChargeResult, CurrentUser, DashboardInventory, DashboardMenu, DashboardOverview, OrderState,
} from '@rukafe/domain/api';
import { STOCK_SHORTAGE } from '@rukafe/domain/api';
import type { OptionGroup, Unit } from '@rukafe/domain/types';
import type { Period } from '@rukafe/domain/rules/periods';

export type { ApiIngredient, ApiOrder, CatalogResponse };

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body?: unknown) { super(message); }
}

/** El 409 de stock al agregar a una comanda, o null si el error es otro. */
export const stockShortageOf = (error: unknown): StockShortageError | null => {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = error.body as Partial<StockShortageError> | undefined;
  return body?.code === STOCK_SHORTAGE && Array.isArray(body.shortages) ? body as StockShortageError : null;
};

/**
 * Peticiones en curso, separadas en lecturas y escrituras, para mostrar en toda la app
 * que algo está cargando o guardándose (ver ActivityIndicator).
 */
export type ApiActivity = { reads: number; writes: number };
let activity: ApiActivity = { reads: 0, writes: 0 };
const activityListeners = new Set<() => void>();
const track = (kind: keyof ApiActivity, delta: number) => {
  activity = { ...activity, [kind]: activity[kind] + delta };
  activityListeners.forEach((listener) => listener());
};
export const subscribeApiActivity = (listener: () => void) => {
  activityListeners.add(listener);
  return () => { activityListeners.delete(listener); };
};
export const getApiActivity = () => activity;
const IDLE: ApiActivity = { reads: 0, writes: 0 };
/** En el servidor no hay peticiones del navegador. */
export const getServerApiActivity = () => IDLE;

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const kind: keyof ApiActivity = (init?.method ?? 'GET').toUpperCase() === 'GET' ? 'reads' : 'writes';
  track(kind, 1);
  try {
    return await request<T>(path, init);
  } finally {
    track(kind, -1);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, { credentials: 'include', cache: 'no-store',
    ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  if (!response.ok) {
    let message = `Error ${response.status}`;
    let body: unknown;
    try { body = await response.json(); message = Array.isArray((body as { message?: unknown }).message) ? (body as { message: string[] }).message.join(', ') : (body as { message?: string }).message ?? message; }
    catch { /* Respuesta sin JSON. */ }
    throw new ApiError(message, response.status, body);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const post = <T>(path: string, body: unknown, headers?: HeadersInit) => api<T>(path,
  { method: 'POST', body: JSON.stringify(body), headers });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export const remove = <T>(path: string) => api<T>(path, { method: 'DELETE' });
export const addTable = () => post<ApiTable>('/mesas', {});
export const removeTable = (id: string) => remove<void>(`/mesas/${id}`);

const range = (from: Date, to: Date) => `?desde=${encodeURIComponent(from.toISOString())}&hasta=${encodeURIComponent(to.toISOString())}`;

export const getMe = () => api<CurrentUser>('/auth/me');
export const logout = () => api<void>('/auth/logout', { method: 'POST' });
export const getCatalog = () => api<CatalogResponse>('/carta');
export const getOptionGroups = () => api<OptionGroup[]>('/adicionales/grupos');
export const getPromotions = () => api<ApiPromotion[]>('/promociones');
export const getOrders = (state: OrderState = 'abierta') => api<ApiOrder[]>(`/comandas?estado=${state}`);
export const getTables = () => api<ApiTable[]>('/mesas');
export const getIngredients = () => api<ApiIngredient[]>('/inventario/insumos');
export const getMovements = (ingredientId: string) => api<ApiMovement[]>(`/inventario/movimientos?insumoId=${ingredientId}`);
export const getPurchases = () => api<ApiPurchase[]>('/compras');
export const getSales = (from: Date, to: Date, limit?: number) =>
  api<ApiSale[]>(`/ventas${range(from, to)}${limit ? `&limite=${limit}` : ''}`);
/** Días locales del período (YYYY-MM-DD, inclusivos): el backend los cuenta en hora de Chile. */
const period = (p: Period, compare = false) => `?desde=${p.from}&hasta=${p.to}${compare ? `&compararDesde=${p.compareFrom}&compararHasta=${p.compareTo}` : ''}`;
export const getDashboardOverview = (p: Period) => api<DashboardOverview>(`/dashboard/resumen${period(p, true)}`);
export const getDashboardMenu = (p: Period) => api<DashboardMenu>(`/dashboard/carta${period(p)}`);
export const getDashboardInventory = (p: Period) => api<DashboardInventory>(`/dashboard/inventario${period(p)}`);

export const chargeOrder = (orderId: string, body: ChargeRequest, idempotencyKey: string) =>
  post<ChargeResult>(`/comandas/${orderId}/cobrar`, body, { 'Idempotency-Key': idempotencyKey });
export const cancelSale = (saleId: string) => post<{ id: string; state: 'anulada' }>(`/ventas/${saleId}/anular`, {});
export const adjustStock = (body: AdjustmentRequest) => post<{ ok: true }>('/inventario/ajustes', body);
export const createIngredient = (body: { name: string; unit: Unit; minStock: number; perishable: boolean }) =>
  post<{ id: string }>('/inventario/insumos', body);
export const updateIngredient = (id: string, body: { name?: string; minStock?: number; perishable?: boolean }) =>
  patch<{ id: string }>(`/inventario/insumos/${id}`, body);
/** Elimina = desactiva: conserva el historial y lo quita de las recetas. Solo el dueño. */
export const deleteIngredient = (id: string) => remove<{ ok: true; recipeLinesRemoved: number }>(`/inventario/insumos/${id}`);
export const registerPurchase = (body: { supplier?: string; note?: string;
  items: Array<{ ingredientId: string; quantity: number; unitCost: number; expires?: string }> }) => post<{ id: string }>('/compras', body);
