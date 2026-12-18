import { cx } from './ui';

export const inputCls = 'w-full min-h-[48px] rounded-xl border border-line bg-page px-3';

/** "3.500" o "$3.500" → 3500; vacío → undefined. */
export const parsePrice = (s: string) => {
  const d = s.replace(/\D/g, '');
  return d ? Number(d) : undefined;
};

/** Precio en pesos con separador de miles; vacío = no se vende. */
export function PriceInput({ label, value, onChange }: { label: string; value?: number; onChange: (v?: number) => void }) {
  return (
    <div className="relative mt-1 first:mt-0">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted">$</span>
      <input aria-label={label} inputMode="numeric" placeholder="No se vende" value={value == null ? '' : value.toLocaleString('es-CL')}
        onChange={(e) => onChange(parsePrice(e.target.value))} className={cx(inputCls, 'pl-7 tnum placeholder:text-[14px]')} />
    </div>
  );
}
