import { useEffect, useRef, useState } from 'react';
import {
  Bell, CalendarPlus, ChevronLeft, ChevronRight, CircleDot, Image as ImageIcon, Lightbulb, PauseCircle,
  SquareStack, Thermometer, Trash2, Upload, Check,
} from 'lucide-react';
import { TAGS, usePublications } from '../../application/hooks/usePublications';
import { addDays, fmtDay, parseYmd, WEEKDAYS_SHORT, ymd } from '../../domain/rules/dates';
import type { Idea, PlannedEntry } from '../../domain/rules/suggestions';
import type { PhotoTag } from '../../domain/types';
import { Badge, Card, cx, GhostButton, PrimaryButton, ScreenHeader, Sheet, Switch } from '../components/ui';

type Pub = ReturnType<typeof usePublications>;

const STATUS: Record<PlannedEntry['status'], { label: string; tone: 'neutral' | 'warn' | 'bad' | 'good' }> = {
  publicada: { label: 'Publicada', tone: 'good' },
  programada: { label: 'Programada', tone: 'neutral' },
  saltada: { label: 'Saltada hoy', tone: 'warn' },
  pausada: { label: 'En pausa', tone: 'bad' },
};

export function PublicationsScreen() {
  const pub = usePublications();
  const [picker, setPicker] = useState<PlannedEntry | null>(null);
  const [pauseUntil, setPauseUntil] = useState(pub.pause.until ?? ymd(addDays(parseYmd(pub.today), 5)));
  const todayRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // Lleva el día de hoy a la vista dentro del calendario, sin mover la página.
    const el = todayRef.current;
    const row = el?.parentElement;
    if (el && row) row.scrollLeft = el.offsetLeft - row.offsetLeft - 16;
  }, [pub.weekOffset]);

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 pt-4 pb-28 sm:pb-8">
      <ScreenHeader title="Publicaciones" subtitle="Historias y posts que salen solos a su hora, con fotos de tu galería." />

      {/* Pausa general */}
      <Card className={cx('mb-4', pub.pause.active && 'bg-tomato-soft border-tomato/30')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PauseCircle className={pub.pause.active ? 'text-tomato' : 'text-muted'} size={28} />
            <div>
              <div className="font-semibold">Pausar todo</div>
              <div className="text-sm text-muted">Para un viaje o un cierre. Vuelve solo en la fecha que elijas.</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              Vuelve el
              <input id="pausa-hasta" type="date" min={pub.today} value={pauseUntil}
                onChange={(e) => { setPauseUntil(e.target.value); if (pub.pause.active) pub.setPause(true, e.target.value); }}
                className="min-h-[44px] rounded-xl border border-line bg-page px-2" />
            </label>
            <Switch id="pausa" label="Pausar todo" checked={pub.pause.active} onChange={(v) => pub.setPause(v, pauseUntil)} />
          </div>
        </div>
      </Card>

      {pub.notes.length > 0 && (
        <ul className="mb-4 space-y-2">
          {pub.notes.map((n) => (
            <li key={n} className="flex gap-2 items-start rounded-2xl bg-honey-soft px-4 py-3 text-sm">
              <Bell size={18} className="text-honey shrink-0 mt-0.5" /> {n}
            </li>
          ))}
        </ul>
      )}

      {/* Calendario semanal */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="font-display text-2xl font-semibold">Semana del {fmtDay(pub.weekStart)}</h2>
        <div className="flex gap-1">
          <button aria-label="Semana anterior" className="h-11 w-11 grid place-items-center rounded-xl border border-line hover:bg-sunk" onClick={() => pub.setWeekOffset(pub.weekOffset - 1)}><ChevronLeft /></button>
          <button className="min-h-[44px] px-3 rounded-xl border border-line hover:bg-sunk text-sm font-semibold" onClick={() => pub.setWeekOffset(0)}>Hoy</button>
          <button aria-label="Semana siguiente" className="h-11 w-11 grid place-items-center rounded-xl border border-line hover:bg-sunk" onClick={() => pub.setWeekOffset(pub.weekOffset + 1)}><ChevronRight /></button>
        </div>
      </div>
      <div className="no-scrollbar -mx-4 sm:-mx-6 px-4 sm:px-6 flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2">
        {pub.week.map((entries, i) => {
          const date = ymd(addDays(parseYmd(pub.weekStart), i));
          const isToday = date === pub.today;
          return (
            <section key={date} ref={isToday ? todayRef : undefined} className={cx('snap-start shrink-0 w-[260px] rounded-3xl border p-3 bg-card', isToday ? 'border-lila ring-1 ring-lila' : 'border-line')}>
              <div className="flex items-baseline justify-between mb-2 px-1">
                <span className="font-display text-lg font-semibold">{WEEKDAYS_SHORT[i]} {parseYmd(date).getDate()}</span>
                {isToday && <span className="rounded-full bg-lila px-2.5 py-1 text-[13px] font-semibold text-white">Hoy</span>}
              </div>
              <ul className="space-y-2">
                {entries.map((e) => (
                  <EntryCard key={e.slot.id} e={e} pub={pub} onPick={() => setPicker(e)} />
                ))}
                {entries.length === 0 && <li className="text-sm text-muted px-1">Sin publicaciones</li>}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Ideas pub={pub} />
        <Gallery pub={pub} />
      </div>

      <PhotoPicker entry={picker} pub={pub} onClose={() => setPicker(null)} />
    </div>
  );
}

function EntryCard({ e, pub, onPick }: { e: PlannedEntry; pub: Pub; onPick: () => void }) {
  const st = STATUS[e.status];
  const future = e.status !== 'publicada';
  const dim = e.status === 'saltada' || e.status === 'pausada';
  return (
    <li className={cx('rounded-2xl bg-sunk p-2', dim && 'opacity-70')}>
      <div className="flex gap-2">
        <button onClick={onPick} disabled={!future} className="relative shrink-0 h-[84px] w-[60px] rounded-xl overflow-hidden bg-line" aria-label="Cambiar foto">
          {e.photo ? <img src={e.photo.src} alt={e.photo.title} className={cx('h-full w-full object-cover', dim && 'grayscale')} /> : <ImageIcon className="m-auto text-muted" />}
          {e.slot.pinned?.[e.date] && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[11px] text-white">fija</span>}
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold">
            {e.slot.kind === 'historia' ? <CircleDot size={14} className="text-tomato" /> : <SquareStack size={14} />}
            {e.slot.time} · {e.slot.kind}
          </div>
          <p className="text-sm leading-snug line-clamp-3 mt-0.5">{e.slot.text}</p>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <Badge tone={st.tone}>{st.label}</Badge>
        {future && e.status !== 'pausada' && (
          <label className="flex items-center gap-2 text-[13px] text-muted">
            Saltar
            <Switch id={`saltar-${e.slot.id}-${e.date}`} label={`Saltar ${e.slot.text} el ${e.date}`} checked={e.status === 'saltada'} onChange={() => pub.toggleSkip(e.slot.id, e.date)} />
          </label>
        )}
      </div>
    </li>
  );
}

function PhotoPicker({ entry, pub, onClose }: { entry: PlannedEntry | null; pub: Pub; onClose: () => void }) {
  if (!entry) return null;
  const options = pub.photos.filter((p) => p.tag === entry.slot.tag);
  const pinned = entry.slot.pinned?.[entry.date];
  return (
    <Sheet open onClose={onClose} title={`Foto para el ${fmtDay(entry.date)}`}>
      <p className="text-sm text-muted mb-3">
        Por defecto se usa la foto de “{entry.slot.tag}” que hace más tiempo no sale. Elige una para fijarla solo este día.
      </p>
      <div className="grid grid-cols-3 gap-2 pb-2">
        <button onClick={() => { pub.pinPhoto(entry.slot.id, entry.date); onClose(); }}
          className={cx('aspect-[3/4] rounded-xl border-2 grid place-items-center text-sm font-semibold p-2 text-center', !pinned ? 'border-tomato' : 'border-line')}>
          Rotación automática
        </button>
        {options.map((p) => (
          <button key={p.id} onClick={() => { pub.pinPhoto(entry.slot.id, entry.date, p.id); onClose(); }}
            className={cx('relative aspect-[3/4] rounded-xl overflow-hidden border-2', pinned === p.id ? 'border-tomato' : 'border-transparent')}>
            <img src={p.src} alt={p.title} className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[12px] p-1 leading-tight">{p.title}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function Ideas({ pub }: { pub: Pub }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2">
          <Lightbulb className="text-honey" />
          <h2 className="font-display text-xl font-semibold">Ideas para publicar</h2>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <Thermometer size={18} /> Hoy
          <input id="clima" type="number" value={pub.weatherC} onChange={(e) => pub.setWeather(Number(e.target.value))}
            className="w-20 min-h-[44px] rounded-xl border border-line bg-page px-2 text-ink" /> °C
        </label>
      </div>
      <p className="text-sm text-muted">Según tus ventas, inventario, temporada, clima y feriados.</p>
      <ul className="divide-y divide-line">
        {pub.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} pub={pub} />)}
      </ul>
    </Card>
  );
}

function IdeaCard({ idea, pub }: { idea: Idea; pub: Pub }) {
  const [text, setText] = useState(idea.text);
  const [when, setWhen] = useState<'hoy' | 'manana'>(idea.promo && idea.promo.date !== pub.today ? 'manana' : 'hoy');
  const scheduled = pub.isScheduled(idea);
  const date = when === 'hoy' ? pub.today : ymd(addDays(parseYmd(pub.today), 1));
  return (
    <li className="py-4 first:pt-1">
      <div className="text-[13px] font-bold text-copper">{idea.reason}</div>
      <h3 className="mt-0.5 text-lg font-bold leading-snug">{idea.title}</h3>
      <textarea id={`idea-${idea.id}`} value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Texto de la historia"
        className="mt-2 w-full rounded-xl bg-sunk/70 border border-transparent focus:border-line p-3 text-[16px] leading-snug resize-none" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!idea.promo && (
          <div className="inline-flex rounded-xl bg-sunk p-1">
            {(['hoy', 'manana'] as const).map((w) => (
              <button key={w} onClick={() => setWhen(w)} className={cx('min-h-[40px] px-3 rounded-lg text-sm font-semibold', when === w ? 'bg-card shadow' : 'text-muted')}>
                {w === 'hoy' ? 'Hoy' : 'Mañana'}
              </button>
            ))}
          </div>
        )}
        <PrimaryButton
          className="min-h-[44px] text-sm"
          disabled={scheduled}
          onClick={() => pub.scheduleIdea(idea, text, idea.promo?.date ?? date, idea.promo ? '11:00' : '17:00', 'historia')}
        >
          {scheduled ? <><Check size={18} /> Programada</> : <><CalendarPlus size={18} /> Programar historia</>}
        </PrimaryButton>
        {idea.promo && !scheduled && <span className="text-[13px] text-muted">El descuento se aplica en Vender el {fmtDay(idea.promo.date)}.</span>}
      </div>
    </li>
  );
}

function Gallery({ pub }: { pub: Pub }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [tag, setTag] = useState<PhotoTag>('producto');
  const onFiles = (files: FileList | null) => {
    if (!files) return;
    [...files].forEach((f) => {
      const reader = new FileReader();
      reader.onload = () => pub.addPhoto(f.name.replace(/\.[^.]+$/, ''), tag, String(reader.result));
      reader.readAsDataURL(f);
    });
  };
  return (
    <Card>
      <div className="flex items-center gap-2 mb-1">
        <ImageIcon className="text-moss" />
        <h2 className="font-display text-xl font-semibold">Galería</h2>
      </div>
      <p className="text-sm text-muted mb-3">Cada historia usa una etiqueta y el sistema elige la foto que hace más tiempo no sale.</p>
      <div className="flex flex-wrap gap-2 mb-3">
        {TAGS.map((t) => (
          <Badge key={t.id} tone={pub.photos.filter((p) => p.tag === t.id).length < 3 ? 'warn' : 'neutral'}>
            {t.name}: {pub.photos.filter((p) => p.tag === t.id).length}
          </Badge>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-3">
        <select id="galeria-etiqueta" value={tag} onChange={(e) => setTag(e.target.value as PhotoTag)} className="min-h-[44px] rounded-xl border border-line bg-page px-3">
          {TAGS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <GhostButton onClick={() => fileRef.current?.click()}><Upload size={18} /> Subir fotos</GhostButton>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-3 gap-2">
        {pub.photos.map((p) => (
          <figure key={p.id} className="rounded-xl overflow-hidden border border-line bg-sunk">
            <img src={p.src} alt={p.title} className="aspect-[4/3] w-full object-cover" />
            <figcaption className="p-1.5 space-y-1">
              <div className="text-[13px] font-semibold leading-tight truncate" title={p.title}>{p.title}</div>
              <div className="flex gap-1">
                <select id={`tag-${p.id}`} aria-label="Etiqueta" value={p.tag} onChange={(e) => pub.retagPhoto(p.id, e.target.value as PhotoTag)}
                  className="flex-1 min-h-[36px] rounded-lg border border-line bg-page px-1 text-[13px]">
                  {TAGS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <button aria-label={`Quitar ${p.title}`} onClick={() => pub.removePhoto(p.id)} className="h-9 w-9 grid place-items-center rounded-lg hover:bg-line"><Trash2 size={16} /></button>
              </div>
            </figcaption>
          </figure>
        ))}
      </div>
    </Card>
  );
}
