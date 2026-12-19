// Entidades del dominio. No dependen de React ni de la persistencia.

export type Mode = 'servir' | 'llevar';

/** Categoría de la carta. El orden de la lista es el orden en que se muestra en Vender. */
export interface Category {
  id: string;
  name: string;
  /** Oculta en Vender sin borrarla (por ejemplo, Helados en invierno). */
  hidden?: boolean;
}

/** Línea de café: Especialidad o Marley. Es opcional; aplica sobre todo a Calientes. */
export interface Line {
  id: string;
  name: string;
}

/** Cantidad de un insumo que consume una unidad vendida. */
export interface RecipeLine {
  ingredientId: string;
  qty: number;
}

/** Receta base y, opcionalmente, una receta distinta para llevar (vaso, más leche). */
export interface Recipe {
  servir: RecipeLine[];
  llevar?: RecipeLine[];
}

/**
 * Presentación: tamaño o formato de un producto (Taza, Chico, Mediano, Grande, Simple…).
 * El precio vive aquí, por modalidad. Sin precio para una modalidad, no se ofrece en ella.
 */
export interface Presentation {
  id: string;
  name: string;
  prices: Partial<Record<Mode, number>>;
  recipe: Recipe;
}

/** Adicional o elección (syrup de vainilla, baño de chocolate). Puede tener receta propia. */
export interface Option {
  id: string;
  name: string;
  price: number;
  recipe: RecipeLine[];
}

/** Grupo de opciones con mínimo y máximo por producto (Syrup: 0 a 2). */
export interface OptionGroup {
  id: string;
  name: string;
  min: number;
  max: number;
  options: Option[];
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  lineId?: string;
  /** Producto de temporada: se activa o desactiva sin borrarlo. Los demás están siempre en la carta. */
  seasonal: boolean;
  active: boolean;
  /** Retirado definitivamente de Carta; se conserva para el historial. */
  archived?: boolean;
  presentations: Presentation[];
  /** Grupos de adicionales que se pueden sumar al producto. */
  optionGroupIds: string[];
  /** Solo en la categoría Promociones: qué incluye y qué días se vende. */
  promo?: PromoDeal;
}

/** Producto en edición: sin id mientras no se guarda. */
export type ProductDraft = Omit<Product, 'id'> & { id?: string };

/** Un producto de la carta dentro de una promoción. */
export interface PromoItem {
  productId: string;
  presentationId: string;
  qty: number;
}

export interface PromoDeal {
  items: PromoItem[];
  /** Días en que se vende: 0 = lunes … 6 = domingo. */
  weekdays: number[];
}

export type Unit = 'g' | 'ml' | 'u';

/** Lote con vencimiento, solo para perecibles. */
export interface Lot {
  /** id del lote en la base de datos (las reglas locales pueden crear lotes sin id). */
  id?: string;
  qty: number;
  expires: string; // YYYY-MM-DD
  /** Fecha y hora en que se recibió el lote (ISO); la API la entrega para mostrar la fecha de compra. */
  receivedAt?: string;
}

export interface Ingredient {
  id: string;
  name: string;
  /** Grupo para ordenar el inventario (Café y chocolatería, Lácteos…). */
  group: string;
  unit: Unit;
  stock: number;
  /** Cantidad reservada por comandas abiertas y stock libre para nuevos pedidos. */
  committed?: number;
  free?: number;
  /** Bajo este nivel se muestra alerta de stock bajo. */
  minStock: number;
  /** Costo por unidad de medida (CLP por g, ml o u). */
  unitCost: number;
  perishable: boolean;
  lots: Lot[];
  lastPurchase: { qty: number; unitCost: number };
}

export interface CartItem {
  key: string;
  productId: string;
  presentationId: string;
  /** Adicionales elegidos (ids de Option). */
  optionIds?: string[];
  qty: number;
}

/**
 * Comanda abierta: una mesa o un pedido para llevar que se va completando
 * hasta que el cliente paga. Puede haber varias abiertas a la vez.
 */
/** Personas sentadas en una mesa, registradas al abrirla para estadísticas. */
export interface Guests { adults: number; children: number }

export interface OpenOrder {
  id: string;
  /** Mesa (1, 2, …) o null si es para llevar. */
  table: number | null;
  /** Nombre del cliente para pedidos para llevar. */
  name?: string;
  /** Adultos y niños en la mesa al abrirla (no aplica para llevar). */
  guests?: Guests;
  mode: Mode;
  items: CartItem[];
  openedAt: string; // ISO local
}

export type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia';

/** Documento tributario que pidió el cliente. Solo se registra; la emisión al SII es una fase posterior. */
export type DocumentType = 'boleta' | 'factura';

export interface SaleLine {
  productId: string;
  presentationId: string;
  /** Copia de los adicionales al momento de vender: si la carta cambia, el historial no. */
  options?: { id: string; name: string; price: number }[];
  name: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface Sale {
  id: string;
  at: string; // ISO con zona local
  mode: Mode;
  lines: SaleLine[];
  subtotal: number;
  tip: number;
  total: number;
  payment: PaymentMethod;
  promoId?: string;
  /** Mesa o pedido para llevar de donde vino la venta. */
  label?: string;
}

export type PhotoTag = 'apertura' | 'producto' | 'ambiente' | 'promo';

export interface Photo {
  id: string;
  title: string;
  tag: PhotoTag;
  src: string;
  lastUsed?: string; // YYYY-MM-DD
}

export type SlotKind = 'historia' | 'post';

export interface ScheduledSlot {
  id: string;
  kind: SlotKind;
  /** 0 = lunes … 6 = domingo. */
  weekdays: number[];
  /** Si existe, la publicación es de un solo día (por ejemplo, una idea agendada). */
  date?: string;
  time: string; // HH:MM
  tag: PhotoTag;
  text: string;
  /** Fechas (YYYY-MM-DD) en que se salta solo ese día. */
  skipDates: string[];
  /** Foto elegida a mano para un día puntual. */
  pinned?: Record<string, string>;
}

export interface Pause {
  active: boolean;
  until?: string; // YYYY-MM-DD
}

export interface Promo {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  productIds: string[];
  discountPct: number;
}

export interface AppState {
  version: number;
  categories: Category[];
  lines: Line[];
  optionGroups: OptionGroup[];
  products: Product[];
  ingredients: Ingredient[];
  sales: Sale[];
  orders: OpenOrder[];
  photos: Photo[];
  slots: ScheduledSlot[];
  pause: Pause;
  promos: Promo[];
  /** Temperatura simulada de hoy, para la regla de clima. */
  weatherC: number;
}
