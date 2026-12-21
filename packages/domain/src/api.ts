// Contrato de la API REST (/api/v1). Lo usan los services de NestJS como tipo de retorno
// y el cliente del frontend como tipo de respuesta: un cambio de contrato rompe el typecheck
// de ambos lados en vez de fallar en producción.
import type { Category, DocumentType, Ingredient, Line, Mode, OpenOrder, OptionGroup, PaymentMethod, Product, Sale, Unit } from './types';

export type Role = 'dueno' | 'barista';
export interface CurrentUser { id: string; nombre: string; email: string; rol: Role }

export interface CatalogResponse {
  categories: Category[];
  lines: Line[];
  products: Product[];
  optionGroups: OptionGroup[];
  promosToday: Product[];
}

export type OrderState = 'abierta' | 'cobrada' | 'anulada';
export type ApiOrderItem = OpenOrder['items'][number] & { id: string; optionIds: string[] };
/** Días que una comanda cancelada se puede restaurar; después se borra sola. */
export const TRASH_DAYS = 15;

export interface ApiOrder extends Omit<OpenOrder, 'items'> {
  state: OrderState;
  /** Cuándo se cobró o canceló (solo comandas cerradas). */
  closedAt?: string;
  subtotal: number;
  items: ApiOrderItem[];
}

export interface ApiTable { id: string; numero: number; activa: boolean; comandaId: string | null }

export interface Payment { medio: PaymentMethod; monto: number }
/** `document` es opcional en el contrato: si no viene, la venta queda como boleta. */
export interface ChargeRequest { tip: number; payments: Payment[]; document?: DocumentType }
/** Insumo que no alcanza al agregar a una comanda: lo que pide la línea frente al stock libre. */
export interface StockShortage { ingredientId: string; name: string; unit: Ingredient['unit']; needed: number; free: number }
/** Código del 409 que devuelve la API cuando falta stock al agregar; se reintenta con allowShortage. */
export const STOCK_SHORTAGE = 'stock_insuficiente';
export interface StockShortageError { statusCode: 409; code: typeof STOCK_SHORTAGE; message: string; shortages: StockShortage[] }

export interface ChargeResult { saleId: string; numero: number; total: number; changedIngredients: string[]; missingIngredients: string[] }

export interface ApiSale extends Sale { numero: number; payments: Payment[]; document: DocumentType }
export interface SaleDetail extends ApiSale { state: 'valida' | 'anulada' }

export interface ApiIngredient extends Ingredient { active: boolean }
export type MovementType = 'compra' | 'venta' | 'ajuste' | 'merma' | 'anulacion';
export interface ApiMovement {
  id: string; type: MovementType; qty: number; lotId: string | null; reason: string | null;
  saleId: string | null; purchaseId: string | null; at: string;
}
export interface AdjustmentRequest { ingredientId: string; quantity: number; reason: string }

export interface ApiPurchase {
  id: string; supplier: string | null; note: string | null; date: string; total: number;
  items: Array<{ ingredientId: string; quantity: number; unitCost: number; expires: string | null }>;
}

export interface ApiPromotion {
  id: string; name: string; price: number; active: boolean;
  items: Array<{ presentationId: string; qty: number }>; weekdays: number[];
}

/** Cifras de venta de un rango. Solo ventas válidas (no anuladas). */
export interface DashboardKpis {
  revenue: number; tickets: number; avgTicket: number; tips: number;
  margin: number; marginPct: number;
  /** Venta de mesas dividida por adultos + niños; null si no hubo ventas para servir. */
  perPerson: number | null; people: number;
  modes: Record<Mode, { tickets: number; revenue: number }>;
}
/** Pestaña Resumen. Fechas locales de Chile (YYYY-MM-DD), inclusivas. */
export interface DashboardOverview {
  from: string; to: string; compareFrom: string; compareTo: string;
  current: DashboardKpis; previous: DashboardKpis;
  star: { name: string; units: number } | null;
  byHour: Array<{ hour: number; revenue: number }>;
  /** Promedio por día de la semana (0 = lunes) en las 4 semanas que terminan en `weekdayTo`. */
  byWeekday: Array<{ weekday: number; avg: number }>;
  weekdayFrom: string; weekdayTo: string;
  /** Día con menor promedio entre los que tuvieron ventas (null si no hubo). */
  slowWeekday: number | null;
  payments: Partial<Record<PaymentMethod, number>>;
  documents: Record<DocumentType, { tickets: number; total: number }>;
  /** Ventas del período en que faltó stock al cobrar: su costo quedó incompleto y el margen sale más alto. */
  incompleteCostSales: number;
}
export interface MenuMetric { id: string | null; name: string; units: number; revenue: number; margin: number }
/** Pestaña Carta. */
export interface DashboardMenu {
  products: Array<MenuMetric & { category: string }>;
  /** Productos activos de la carta que no se vendieron en el período. */
  unsold: Array<{ id: string; name: string; category: string }>;
  categories: MenuMetric[];
  /** Incluye "Promociones" para que la suma calce con la venta total. */
  lines: MenuMetric[];
  options: Array<{ name: string; units: number; revenue: number }>;
  sizes: Array<{ name: string; units: number; revenue: number }>;
  promotions: Array<MenuMetric & { tickets: number }>;
}
export interface InventoryLoss { ingredientId: string; name: string; unit: Unit; reason: string; qty: number; value: number }
/** Pestaña Inventario. Stock, por vencer y bajo mínimo son del momento; mermas, faltantes y compras siguen el período. */
export interface DashboardInventory {
  stockValue: number;
  expiring: Array<{ lotId: string; ingredientId: string; name: string; unit: Unit; qty: number; expires: string; value: number }>;
  low: Array<{ ingredientId: string; name: string; unit: Unit; stock: number; minStock: number }>;
  losses: InventoryLoss[];
  /** Insumos que faltaron al cobrar, valorizados al último costo conocido. */
  shortages: InventoryLoss[];
  purchases: number; revenue: number;
}

export type { Mode };
