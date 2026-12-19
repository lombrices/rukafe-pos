// Piezas visuales reutilizables. Sin lógica de negocio.

import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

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

export function PrimaryButton({ children, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className={cx(
        'min-h-[52px] rounded-2xl bg-copper px-5 font-bold text-white text-base shadow-sm hover:bg-copper-600 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function GhostButton({ children, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className={cx('min-h-[44px] rounded-2xl border border-line px-4 font-semibold text-sm hover:bg-sunk flex items-center justify-center gap-2 disabled:opacity-40', className)}
    >
      {children}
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

/** Mientras carga o si la API no responde, en lugar de la pantalla. */
export function LoadState({ loading, error }: { loading: boolean; error?: unknown }) {
  if (error) return <div className="p-6"><ErrorBanner message={error instanceof Error ? error.message : String(error)} /></div>;
  if (loading) return <div className="p-6 text-muted">Cargando…</div>;
  return null;
}
