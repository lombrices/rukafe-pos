// Reglas de contenido para Instagram. Sin IA: reglas fijas sobre los datos del
// sistema y textos de plantilla que el dueño puede editar.

import type { AppState, Ingredient, Pause, Photo, PhotoTag, Product, ScheduledSlot, Sale } from '../types';
import { addDays, holidayOn, parseYmd, WEEKDAYS, weekdayMon0, ymd, daysBetween } from './dates';
import { EXPIRY_WARNING_DAYS, nextExpiry, requirementsFor } from './inventory';
import { slowestWeekday, topProducts } from './metrics';
import type { Catalog } from './pricing';

export type IdeaKind = 'vencimiento' | 'estrella' | 'temporada' | 'dia-flojo' | 'clima' | 'feriado' | 'cercania';

export interface Idea {
  id: string;
  kind: IdeaKind;
  title: string;
  reason: string;
  text: string;
  tag: PhotoTag;
  /** Si la idea es una promo, a qué productos y día aplica. */
  promo?: { productIds: string[]; discountPct: number; date: string };
}

/** Consumo diario promedio de cada insumo en los últimos 7 días. */
export const dailyUsage = (sales: Sale[], catalog: Catalog, today: string) => {
  const from = ymd(addDays(parseYmd(today), -7));
  const usage = new Map<string, number>();
  for (const s of sales) {
    const day = s.at.slice(0, 10);
    if (day < from || day >= today) continue;
    const req = requirementsFor(
      s.lines.map((l, i) => ({
        key: String(i), productId: l.productId, presentationId: l.presentationId, optionIds: l.options?.map((o) => o.id), qty: l.qty,
      })),
      catalog,
      s.mode,
    );
    for (const [id, q] of req) usage.set(id, (usage.get(id) ?? 0) + q / 7);
  }
  return usage;
};

const productsUsing = (products: Product[], ingredientId: string) =>
  products.filter(
    (p) =>
      p.active &&
      p.presentations.some((v) => [...v.recipe.servir, ...(v.recipe.llevar ?? [])].some((l) => l.ingredientId === ingredientId)),
  );

const list = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;

/** Insumo perecible que vence pronto y del que sobrará stock al ritmo de venta actual. */
const surplusAtExpiry = (ing: Ingredient, usage: number, today: string) => {
  const e = nextExpiry(ing, today);
  if (!e || e.days > EXPIRY_WARNING_DAYS) return undefined;
  const expected = usage * Math.max(e.days, 0.5);
  return e.qty > expected ? { ...e, surplus: e.qty - expected } : undefined;
};

export const generateIdeas = (state: AppState, today: string): Idea[] => {
  const ideas: Idea[] = [];
  const t = parseYmd(today);
  const active = state.products.filter((p) => p.active);
  const usage = dailyUsage(state.sales, state, today);

  // 1. Insumo por vencer con sobrante → promo con los productos que lo usan.
  // Un producto aparece en una sola promo aunque use varios insumos por vencer.
  const promoted = new Set<string>();
  for (const ing of state.ingredients) {
    const s = surplusAtExpiry(ing, usage.get(ing.id) ?? 0, today);
    if (!s) continue;
    const users = productsUsing(state.products, ing.id).filter((p) => !promoted.has(p.id));
    const prods = users.filter((p) => p.categoryId !== 'calientes').slice(0, 2);
    const target = prods.length ? prods : users.slice(0, 2);
    if (!target.length) continue;
    target.forEach((p) => promoted.add(p.id));
    const pct = target.every((p) => p.categoryId === 'panes') ? 30 : 20;
    ideas.push({
      id: `venc-${ing.id}`,
      kind: 'vencimiento',
      title: `Promo ${list(target.map((p) => p.name.toLowerCase()))} -${pct}%`,
      reason: `${ing.name} vence ${s.days <= 0 ? 'hoy' : s.days === 1 ? 'mañana' : `en ${s.days} días`} y al ritmo actual sobraría.`,
      text: `Solo por hoy: ${list(target.map((p) => p.name.toLowerCase()))} con ${pct}% de descuento ☕ Te esperamos en Ruka.fe.`,
      tag: 'promo',
      promo: { productIds: target.map((p) => p.id), discountPct: pct, date: today },
    });
  }

  // 2. Producto estrella de la semana.
  const weekAgo = ymd(addDays(t, -7));
  const star = topProducts(state.sales.filter((s) => s.at.slice(0, 10) >= weekAgo))[0];
  if (star)
    ideas.push({
      id: 'estrella',
      kind: 'estrella',
      title: `El favorito de la semana: ${star.name}`,
      reason: `Fue lo más vendido en los últimos 7 días (${star.units} unidades).`,
      text: `Esta semana el más pedido fue el ${star.name.toLowerCase()}. ¿Ya lo probaste? 🤎`,
      tag: 'producto',
    });

  // 3. Temporada: lo que hay hoy en la vitrina.
  const seasonal = active.filter((p) => p.seasonal).map((p) => p.name.toLowerCase());
  if (seasonal.length)
    ideas.push({
      id: 'temporada',
      kind: 'temporada',
      title: 'Hoy en la vitrina',
      reason: `Hay ${seasonal.length} productos de temporada activos.`,
      text: `Hoy en la vitrina: ${list(seasonal)}. Hechos aquí, para acompañar tu café.`,
      tag: 'producto',
    });

  // 4. Día flojo: si mañana es el día más bajo del historial, se propone una promo.
  const tomorrow = addDays(t, 1);
  const slow = slowestWeekday(state.sales, today);
  if (weekdayMon0(tomorrow) === slow) {
    const coffee = active.find((p) => p.id === 'capuchino') ?? active.find((p) => p.categoryId === 'calientes');
    const cake = active.find((p) => p.categoryId === 'pasteleria');
    const ids = [coffee, cake].filter(Boolean).map((p) => p!.id);
    ideas.push({
      id: 'dia-flojo',
      kind: 'dia-flojo',
      title: `Dúo para el ${WEEKDAYS[slow].toLowerCase()}`,
      reason: `El ${WEEKDAYS[slow].toLowerCase()} es el día con menos venta de las últimas 4 semanas.`,
      text: `Mañana ${WEEKDAYS[slow].toLowerCase()}: ${list([coffee, cake].filter(Boolean).map((p) => p!.name.toLowerCase()))} con 15% de descuento. Pasa a conversar un rato.`,
      tag: 'promo',
      promo: { productIds: ids, discountPct: 15, date: ymd(tomorrow) },
    });
  }

  // 5. Clima frío: destacar el chocolate caliente.
  if (state.weatherC <= 10)
    ideas.push({
      id: 'clima',
      kind: 'clima',
      title: 'Día frío, chocolate caliente',
      reason: `Hoy hace ${state.weatherC} °C en Neltume.`,
      text: `${state.weatherC} °C afuera y la estufa prendida adentro. El chocolate caliente te está esperando.`,
      tag: 'producto',
    });

  // 6. Feriado en los próximos 7 días.
  for (let i = 0; i <= 7; i++) {
    const d = addDays(t, i);
    const h = holidayOn(d);
    if (!h) continue;
    ideas.push({
      id: `feriado-${ymd(d)}`,
      kind: 'feriado',
      title: `Horario para ${h}`,
      reason: `${h} es ${i === 0 ? 'hoy' : i === 1 ? 'mañana' : `en ${i} días`}.`,
      text: `Para ${h} abrimos de 11:00 a 18:00. Ven a pasar el día con nosotros en Neltume.`,
      tag: 'ambiente',
    });
    break;
  }

  // 7. La atención cercana como contenido (rota según el día).
  const close = [
    'Detrás de cada café hay una conversación. Pasa a conversar con Gary y cuéntanos de dónde vienes.',
    '¿Sabías que tostamos y molemos cada día? Pregúntanos por el origen del café de hoy.',
    'Aquí nadie tiene apuro. Siéntate, conversa y quédate un rato más.',
  ];
  ideas.push({
    id: 'cercania',
    kind: 'cercania',
    title: 'La conversación con el dueño',
    reason: 'Lo que más valoran los clientes es conversar con el dueño. No necesita reel.',
    text: close[t.getDate() % close.length],
    tag: 'ambiente',
  });

  return ideas;
};

// ——— Rotación de fotos y calendario ———

/** Foto de la etiqueta que hace más tiempo no se usa (las nunca usadas van primero). */
export const pickPhoto = (photos: Photo[], tag: PhotoTag, used: Map<string, string>, before = '9999-12-31') => {
  // El último uso guardado solo cuenta si es anterior al periodo que se está armando.
  const last = (p: Photo) => used.get(p.id) ?? (p.lastUsed && p.lastUsed < before ? p.lastUsed : '');
  return photos
    .filter((p) => p.tag === tag)
    .sort((a, b) => last(a).localeCompare(last(b)) || a.id.localeCompare(b.id))[0];
};

export type SlotStatus = 'publicada' | 'programada' | 'saltada' | 'pausada';

export interface PlannedEntry {
  date: string;
  slot: ScheduledSlot;
  photo?: Photo;
  status: SlotStatus;
}

const isPaused = (pause: Pause, date: string) => pause.active && (!pause.until || date < pause.until);

/** Arma la semana que empieza en weekStart, simulando la rotación de la galería día a día. */
export const planWeek = (slots: ScheduledSlot[], photos: Photo[], pause: Pause, weekStart: string, now: Date) => {
  const used = new Map<string, string>();
  const nowDay = ymd(now);
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const days: PlannedEntry[][] = [];
  for (let i = 0; i < 7; i++) {
    const date = ymd(addDays(parseYmd(weekStart), i));
    const entries = slots
      .filter((s) => (s.date ? s.date === date : s.weekdays.includes(i)))
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((slot): PlannedEntry => {
        const past = date < nowDay || (date === nowDay && slot.time <= nowTime);
        let status: SlotStatus = past ? 'publicada' : 'programada';
        if (slot.skipDates.includes(date)) status = 'saltada';
        else if (!past && isPaused(pause, date)) status = 'pausada';
        const pinnedId = slot.pinned?.[date];
        const photo = pinnedId ? photos.find((p) => p.id === pinnedId) : pickPhoto(photos, slot.tag, used, weekStart);
        if (photo && (status === 'publicada' || status === 'programada')) used.set(photo.id, date);
        return { date, slot, photo, status };
      });
    days.push(entries);
  }
  return days;
};

/** Recordatorios: pocas fotos de una etiqueta o varios días sin publicar. */
export const reminders = (state: AppState, today: string) => {
  const out: string[] = [];
  const needed = new Set(state.slots.map((s) => s.tag));
  for (const tag of needed) {
    const n = state.photos.filter((p) => p.tag === tag).length;
    if (n < 3) out.push(`${n === 1 ? 'Queda' : 'Quedan'} solo ${n} foto${n === 1 ? '' : 's'} con la etiqueta "${tag}". Sube unas cuantas para que no se repitan.`);
  }
  if (state.pause.active) {
    const back = state.pause.until;
    out.push(
      back
        ? `Las publicaciones están en pausa hasta el ${parseYmd(back).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}.`
        : 'Las publicaciones están en pausa sin fecha de regreso.',
    );
    if (back && daysBetween(today, back) > 3) out.push(`Llevarás ${daysBetween(today, back)} días sin publicar. Considera dejar al menos la historia de apertura.`);
  }
  return out;
};
