// Piezas visuales reutilizables. Sin lógica de negocio.

import { LoaderCircle, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { getApiActivity, getServerApiActivity, subscribeApiActivity } from '../../infrastructure/api';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Segmented<T extends string>({
  value, onChange, options, size = 'md', id,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  size?: 'md' | 'lg';
  id?: string;
}) {
  return (
    <div id={id} role="radiogroup" className="inline-flex rounded-2xl bg-sunk p-1 gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-xl font-semibold transition-colors flex items-center gap-2 justify-center',
            size === 'lg' ? 'min-h-[52px] px-5 text-base' : 'min-h-[44px] px-4 text-sm',
            value === o.value ? 'bg-forest text-white shadow dark:bg-forest-100 dark:text-forest' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, id, disabled = false }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; id?: string; disabled?: boolean;
}) {
  return (
    <button
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:cursor-wait', checked ? 'bg-moss' : 'bg-line')}
    >
      <span className={cx('absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'left-7' : 'left-1')} />
    </button>
  );
}

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 bg-black/40" aria-label="Cerrar" onClick={onClose} />
      <div className="rise relative w-full sm:max-w-lg max-h-[90%] flex flex-col rounded-t-3xl sm:rounded-3xl bg-card text-ink shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <button onClick={onClose} className="h-11 w-11 grid place-items-center rounded-full hover:bg-sunk" aria-label="Cerrar">
            <X size={22} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-line p-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('rounded-2xl bg-card border border-line/70 shadow-[0_1px_2px_rgba(16,24,20,.04)] p-4 sm:p-5', className)}>{children}</section>;
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'warn' | 'bad' | 'good'; children: ReactNode }) {
  const tones = {
    neutral: 'bg-sunk text-muted',
    warn: 'bg-honey-soft text-honey',
    bad: 'bg-tomato-soft text-tomato-600',
    good: 'bg-moss-soft text-moss',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold', tones[tone])}>{children}</span>;
}

/** Rueda que gira; hereda el color del texto. */
export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <LoaderCircle size={size} aria-hidden className={cx('shrink-0 animate-spin motion-reduce:animate-[spin_1.5s_linear_infinite]', className)} />;
}

/** `true` solo si `on` lleva al menos `ms` encendido: evita parpadeos en lo que responde rápido. */
export function useDelayed(on: boolean, ms: number) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!on) { setShown(false); return; }
    const t = setTimeout(() => setShown(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return shown;
}

/** Corre una acción async una vez a la vez; `busy` sirve para la rueda del botón y evita el doble toque. */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
    if (busy) return undefined;
    setBusy(true);
    try { return await action(); } finally { setBusy(false); }
  };
  return [busy, run] as const;
}

/**
 * Aviso global de actividad: barra fina arriba mientras se guarda algo o una carga tarda,
 * y un aviso «Guardando…» si una escritura se demora. Pide confirmar antes de cerrar la
 * pestaña con cambios aún en camino.
 */
export function ActivityIndicator() {
  const { reads, writes } = useSyncExternalStore(subscribeApiActivity, getApiActivity, getServerApiActivity);
  const writing = useDelayed(writes > 0, 150);
  const slowRead = useDelayed(reads > 0, 1000);
  const slowWrite = useDelayed(writes > 0, 600);
  useEffect(() => {
    if (writes === 0) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [writes]);
  return (
    <>
      <div aria-hidden className={cx('pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px] overflow-hidden transition-opacity duration-300',
        writing || slowRead ? 'opacity-100' : 'opacity-0')}>
        <div className="activity-bar h-full w-1/3 rounded-full bg-copper" />
      </div>
      <div role="status" aria-live="polite" className="pointer-events-none fixed left-1/2 top-3 z-[70] -translate-x-1/2">
        {slowWrite && (
          <span className="rise inline-flex items-center gap-2 rounded-full bg-forest px-4 py-2 text-sm font-semibold text-white shadow-lg">
            <Spinner size={16} /> Guardando…
          </span>
        )}
      </div>
    </>
  );
}

type ActionButton = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Muestra la rueda y bloquea el botón mientras la acción está en curso. */
  loading?: boolean;
  /** Texto en lugar de los hijos mientras carga, p. ej. «Cobrando…». */
  loadingText?: ReactNode;
};

const buttonBody = (loading: boolean | undefined, loadingText: ReactNode, children: ReactNode, size = 20) =>
  loading ? <><Spinner size={size} />{loadingText ?? children}</> : children;

export function PrimaryButton({ children, className, loading, loadingText, disabled, ...rest }: ActionButton) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'min-h-[52px] rounded-2xl bg-copper px-5 font-bold text-white text-base shadow-sm hover:bg-copper-600 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2',
        loading && 'disabled:opacity-80 disabled:cursor-wait',
        className,
      )}
    >
      {buttonBody(loading, loadingText, children)}
    </button>
  );
}

export function GhostButton({ children, className, loading, loadingText, disabled, ...rest }: ActionButton) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx('min-h-[44px] rounded-2xl border border-line px-4 font-semibold text-sm hover:bg-sunk flex items-center justify-center gap-2 disabled:opacity-40',
        loading && 'disabled:opacity-80 disabled:cursor-wait', className)}
    >
      {buttonBody(loading, loadingText, children, 18)}
    </button>
  );
}

export function ScreenHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div>
        <h1 className="font-display text-[28px] sm:text-[34px] leading-[1.1] font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Aviso de error de la API (sin permiso, conflicto con una comanda abierta…), con botón para cerrarlo. */
export function ErrorBanner({ message, onClose }: { message?: string | null; onClose?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-4 rounded-2xl bg-tomato-soft text-tomato px-4 py-3 font-semibold flex items-start justify-between gap-3">
      <span>{message}</span>
      {onClose && <button onClick={onClose} className="shrink-0 text-sm underline" aria-label="Cerrar aviso">Cerrar</button>}
    </div>
  );
}

/** Bloque gris que late, con la forma de lo que va a aparecer. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-2xl bg-sunk motion-reduce:animate-none', className)} />;
}

/** Mientras carga o si la API no responde, en lugar de la pantalla. */
export function LoadState({ loading, error, compact }: { loading: boolean; error?: unknown; compact?: boolean }) {
  if (error) return <div className={compact ? '' : 'p-6'}><ErrorBanner message={error instanceof Error ? error.message : String(error)} /></div>;
  if (!loading) return null;
  if (compact) {
    return (
      <div role="status" className="space-y-3">
        <span className="flex items-center gap-2 text-sm text-muted"><Spinner size={16} /> Cargando…</span>
        <Skeleton className="h-24" />
      </div>
    );
  }
  return (
    <div role="status" className="h-full overflow-hidden px-4 sm:px-6 pt-4">
      <span className="sr-only">Cargando…</span>
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-4 w-64 max-w-[60vw]" />
        </div>
        <span className="flex items-center gap-2 text-sm text-muted"><Spinner size={16} /> Cargando…</span>
      </div>
      <div className="mb-4 flex gap-2 overflow-hidden">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16 w-28 shrink-0" />)}
      </div>
      <div className="grid gap-3 grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
    </div>
  );
}
