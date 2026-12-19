// Contrato de la API REST (/api/v1). Lo usan los services de NestJS como tipo de retorno
// y el cliente del frontend como tipo de respuesta: un cambio de contrato rompe el typecheck
// de ambos lados en vez de fallar en producción.
import type { Category, DocumentType, Ingredient, Line, Mode, OpenOrder, OptionGroup, PaymentMethod, Product, Sale } from './types';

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
export interface ApiOrder extends Omit<OpenOrder, 'items'> {
  state: OrderState;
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

export interface DashboardSummary {
  from: string; to: string; revenue: number; tips: number; tickets: number; avgTicket: number;
  margin: number; marginPct: number; llevarShare: number; payments: Partial<Record<PaymentMethod, number>>;
}
export interface ProductMetric { productId: string; name: string; units: number; revenue: number }
export interface LineMetric { lineId: string | null; name: string; units: number; revenue: number; margin: number }
export interface DashboardProducts { products: ProductMetric[]; lines: LineMetric[] }

export type { Mode };
