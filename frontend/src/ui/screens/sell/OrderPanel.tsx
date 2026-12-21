// Vender: comanda, propina, pago y documento antes de cobrar.

import { useState, type ReactNode } from 'react';
import { ArrowLeft, ChefHat, Printer, Receipt, X } from 'lucide-react';
import type { DocumentType, PaymentMethod } from '@rukafe/domain/types';
import { clp, findOptions, findPresentation, itemName } from '@rukafe/domain/rules/pricing';
import { TIP_PRESETS } from '@rukafe/domain/rules/tips';
import { cx, GhostButton, Sheet, Spinner } from '../../components/ui';
import { Stepper, PAY, peopleOf, type POS } from './shared';
import { printTicket, type TicketLine } from '../../../infrastructure/print';

const DOCUMENTS: { value: DocumentType; label: string }[] = [
  { value: 'boleta', label: 'Boleta' },
  { value: 'factura', label: 'Factura' },
];

function DarkChoice({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'min-h-[44px] rounded-xl px-2 text-[13px] font-semibold flex items-center justify-center gap-1.5 transition',
        active ? 'bg-white text-forest' : 'bg-white/[.08] text-white/90 hover:bg-white/[.14]',
      )}
    >
      {children}
    </button>
  );
}

/** Panel oscuro de la comanda: desglose, propina, medio de pago, documento y cobro. */
export function OrderPanel({ pos, embedded, onDone }: { pos: POS; embedded?: boolean; onDone?: () => void }) {
  const o = pos.active!;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [custom, setCustom] = useState('');
  const tc = pos.tipChoice;
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitAmount, setSplitAmount] = useState('');
  const others = PAY.filter((p) => p.value !== pos.payment);
  const splitMethod = pos.split?.medio ?? others[0].value;
  const updateSplit = (medio: PaymentMethod, amount: string) => {
    setSplitAmount(amount);
    pos.setSplit({ medio, amount: Number(amount) || 0 });
  };
  /** Líneas de la comanda para imprimir: nombre, adicionales y monto. */
  const ticketLines = (): TicketLine[] => o.items.map((item) => {
    const { product, presentation } = findPresentation(pos.productsAll, item.productId, item.presentationId);
    const pr = pos.priceOf(item.productId, item.presentationId, item.optionIds)!;
    const detail = product && presentation ? itemName(product, presentation, findOptions(pos, item.optionIds)).slice(product.name.length).replace(/^ · /, '') : '';
    return { qty: item.qty, name: product?.name ?? 'Producto', detail: detail || undefined, amount: pr.price * item.qty };
  });
  const people = o.guests ? peopleOf(o.guests) : undefined;
  /** Ticket de preparación: sin precios, para barra o cocina. */
  const printKitchen = () => printTicket({ title: 'COMANDA', label: pos.label(o), people,
    lines: ticketLines().map((line) => ({ ...line, amount: undefined })) });
  /** Precuenta para llevar a la mesa: no es boleta. */
  const printBill = () => printTicket({ title: 'PRECUENTA', label: pos.label(o), people, lines: ticketLines(),
    totals: [
      { label: 'Consumo', amount: pos.subtotal },
      ...(pos.tip > 0 ? [{ label: 'Propina sugerida', amount: pos.tip }] : []),
      { label: 'Total', amount: pos.total, strong: true },
    ],
    footer: 'No válido como boleta. ¡Gracias por visitarnos!' });
  const charge = async () => {
    const r = await pos.pay();
    if (r?.ok) { setSplitOpen(false); setSplitAmount(''); onDone?.(); }
  };
  return (
    <div className={cx('flex flex-col min-h-0 bg-forest text-white', embedded ? 'rounded-b-3xl' : 'h-full')}>
      {!embedded && (
        <div className="px-5 pt-5 pb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Comanda · {pos.label(o)}</h2>
          <span className="text-[13px] text-forest-300 tnum">{pos.units} prod.</span>
        </div>
      )}
      {/* Productos y opciones de pago comparten un solo scroll: la lista va primero y nunca queda tapada.
          Solo el total y los botones quedan fijos abajo. En tablet y celular la hoja completa ya hace scroll. */}
      <div className={cx('overflow-x-hidden', !embedded && 'flex-1 min-h-0 overflow-y-auto overscroll-contain')}>
      <div className={cx('px-5', embedded && 'pt-4')}>
        {o.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/20 p-6 text-center text-forest-300 text-sm">
            Agrega productos con + y −. La comanda queda abierta hasta que el cliente pague.
          </div>
        ) : (
          <ul className="divide-y divide-white/10">
            {o.items.map((item) => {
              const { product, presentation } = findPresentation(pos.productsAll, item.productId, item.presentationId);
              const pr = pos.priceOf(item.productId, item.presentationId, item.optionIds)!;
              const detail = product && presentation ? itemName(product, presentation, findOptions(pos, item.optionIds)).slice(product.name.length).replace(/^ · /, '') : '';
              return (
                <li key={`${item.key}#${pos.flashed?.[item.key] ?? 0}`}
                  className={cx('py-3 px-2 -mx-2 flex items-center gap-2', pos.leaving?.includes(item.key) ? 'slide-out-left-dark pointer-events-none' : (pos.flashed?.[item.key] ?? 0) > 0 && 'minus-flash-dark')}>
                  <div className="flex-1">
                    <div className="font-semibold leading-tight">{product?.name}</div>
                    <div className="text-[13px] text-forest-300 tnum">
                      {detail && `${detail} · `}{clp(pr.price * item.qty)}
                    </div>
                  </div>
                  <Stepper dark qty={item.qty} label={product?.name ?? ''}
                    onMinus={() => pos.change(item.productId, item.presentationId, -1, item.optionIds)} onPlus={() => pos.change(item.productId, item.presentationId, 1, item.optionIds)} />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-2 border-t border-white/10 px-5 pt-4 pb-4 space-y-4">
        <div>
          <div className="text-[13px] font-semibold text-forest-300 mb-2">Propina</div>
          <div className="grid grid-cols-4 gap-1.5">
            <DarkChoice active={tc.kind === 'none'} onClick={() => pos.setTipChoice({ kind: 'none' })}>Sin propina</DarkChoice>
            {TIP_PRESETS.map((p) => (
              <DarkChoice key={p} active={tc.kind === 'pct' && tc.pct === p} onClick={() => pos.setTipChoice({ kind: 'pct', pct: p })}>{p}%</DarkChoice>
            ))}
            <DarkChoice active={tc.kind === 'amount'} onClick={() => pos.setTipChoice({ kind: 'amount', amount: Number(custom) || 0 })}>Otro monto</DarkChoice>
          </div>
          {tc.kind === 'amount' && (
            <input id="propina-monto" inputMode="numeric" placeholder="Monto de propina" value={custom}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setCustom(v); pos.setTipChoice({ kind: 'amount', amount: Number(v) || 0 }); }}
              className="mt-2 w-full min-h-[44px] rounded-xl border border-white/20 bg-white/[.06] px-3 text-white placeholder:text-forest-300 tnum" />
          )}
        </div>
        <div>
          <div className="text-[13px] font-semibold text-forest-300 mb-2">Medio de pago</div>
          <div className="grid grid-cols-3 gap-1.5">
            {PAY.map(({ value, label, icon: Icon }) => (
              <DarkChoice key={value} active={pos.payment === value} onClick={() => {
                pos.setPayment(value);
                if (pos.split?.medio === value) updateSplit(PAY.find((p) => p.value !== value)!.value, splitAmount);
              }}><Icon size={16} /> {label}</DarkChoice>
            ))}
          </div>
          {!splitOpen ? (
            <button onClick={() => { setSplitOpen(true); updateSplit(splitMethod, ''); }} className="mt-2 text-[13px] font-semibold text-forest-300 hover:text-white">
              + Dividir el pago en dos medios
            </button>
          ) : (
            <div className="mt-2 rounded-xl bg-white/[.06] p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-forest-300 shrink-0">Una parte en</span>
                <div className="grid flex-1 grid-cols-2 gap-1.5">
                  {others.map(({ value, label }) => (
                    <DarkChoice key={value} active={splitMethod === value} onClick={() => updateSplit(value, splitAmount)}>{label}</DarkChoice>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input aria-label="Monto de la otra parte" inputMode="numeric" placeholder="Monto" value={splitAmount}
                  onChange={(e) => updateSplit(splitMethod, e.target.value.replace(/\D/g, ''))}
                  className="min-h-[44px] w-32 rounded-xl bg-white/10 px-3 text-white placeholder:text-white/50 tnum" />
                <span className="text-[13px] text-forest-300 tnum">
                  {pos.paymentsValid ? `y ${clp(pos.total - (Number(splitAmount) || 0))} con ${PAY.find((p) => p.value === pos.payment)!.label.toLowerCase()}` : 'Debe ser menor al total'}
                </span>
                <button onClick={() => { setSplitOpen(false); setSplitAmount(''); pos.setSplit(null); }} className="ml-auto h-9 w-9 grid place-items-center rounded-lg text-white/70 hover:bg-white/10" aria-label="No dividir">
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
        <div>
          <div className="text-[13px] font-semibold text-forest-300 mb-2">Documento</div>
          <div className="grid grid-cols-2 gap-1.5">
            {DOCUMENTS.map(({ value, label }) => (
              <DarkChoice key={value} active={pos.documentType === value} onClick={() => pos.setDocumentType(value)}>{label}</DarkChoice>
            ))}
          </div>
        </div>
      </div>
      </div>

      <div className="border-t border-white/10 px-5 pt-3 pb-5 space-y-3 shadow-[0_-8px_16px_-8px_rgba(0,0,0,.35)]">
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between text-forest-300"><dt>Consumo</dt><dd className="tnum">{clp(pos.subtotal)}</dd></div>
          <div className="flex justify-between text-forest-300"><dt>Propina</dt><dd className="tnum">{clp(pos.tip)}</dd></div>
          <div className="flex justify-between items-baseline pt-1"><dt className="font-semibold">Total</dt><dd className="text-[34px] leading-none font-extrabold tnum">{clp(pos.total)}</dd></div>
        </dl>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={printKitchen} disabled={pos.units === 0}
            className="min-h-[44px] rounded-xl bg-white/[.08] text-sm font-semibold text-white/90 hover:bg-white/[.14] flex items-center justify-center gap-1.5 disabled:opacity-40">
            <ChefHat size={16} /> Imprimir comanda
          </button>
          <button onClick={printBill} disabled={pos.units === 0}
            className="min-h-[44px] rounded-xl bg-white/[.08] text-sm font-semibold text-white/90 hover:bg-white/[.14] flex items-center justify-center gap-1.5 disabled:opacity-40">
            <Printer size={16} /> Imprimir precuenta
          </button>
        </div>
        <button
          disabled={pos.units === 0 || pos.paying || !pos.paymentsValid}
          aria-busy={pos.paying || undefined}
          onClick={charge}
          className="w-full min-h-[60px] rounded-2xl bg-copper hover:bg-copper-600 text-white text-lg font-bold flex items-center justify-center gap-2 disabled:opacity-40 tnum"
        >
          {pos.paying ? <><Spinner size={22} /> Cobrando…</> : <><Receipt size={22} /> Cobrar {clp(pos.total)}</>}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => pos.select(null)} className="min-h-[44px] rounded-xl text-sm font-semibold text-white/85 hover:bg-white/10 flex items-center justify-center gap-1.5">
            <ArrowLeft size={16} /> Volver a mesas
          </button>
          <button onClick={() => (o.items.length ? setConfirmCancel(true) : pos.cancel())} className="min-h-[44px] rounded-xl text-sm font-semibold text-white/85 hover:bg-white/10 flex items-center justify-center gap-1.5">
            <X size={16} /> Cancelar comanda
          </button>
        </div>
      </div>
      <Sheet
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="¿Cancelar la comanda?"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <GhostButton className="min-h-[52px]" onClick={() => setConfirmCancel(false)}>No, seguir</GhostButton>
            <button className="min-h-[52px] rounded-2xl bg-tomato text-white font-bold flex items-center justify-center gap-2" onClick={() => { setConfirmCancel(false); pos.cancel(); onDone?.(); }}>
              <X size={20} /> Sí, cancelar
            </button>
          </div>
        }
      >
        <p className="pb-2 text-muted">
          Se borrarán los {pos.units} productos de {pos.label(o)} sin cobrarlos y {o.table != null ? 'la mesa quedará libre' : 'el pedido se eliminará'}.
        </p>
      </Sheet>
    </div>
  );
}
