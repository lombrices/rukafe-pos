import { describe, expect, it } from 'vitest';
import { paymentsFor } from '../application/hooks/usePOS';

describe('pago dividido', () => {
  it('sin dividir, el medio principal paga el total', () => {
    expect(paymentsFor(5000, 'tarjeta', null)).toEqual({ payments: [{ medio: 'tarjeta', monto: 5000 }], valid: true });
  });
  it('el medio dividido paga su parte y el principal lo que falta', () => {
    expect(paymentsFor(5500, 'tarjeta', { medio: 'efectivo', amount: 2000 })).toEqual({
      payments: [{ medio: 'efectivo', monto: 2000 }, { medio: 'tarjeta', monto: 3500 }], valid: true });
  });
  it('rechaza montos vacíos, que cubren todo el total o el mismo medio dos veces', () => {
    expect(paymentsFor(5000, 'tarjeta', { medio: 'efectivo', amount: 0 }).valid).toBe(false);
    expect(paymentsFor(5000, 'tarjeta', { medio: 'efectivo', amount: 5000 }).valid).toBe(false);
    expect(paymentsFor(5000, 'tarjeta', { medio: 'tarjeta', amount: 1000 }).valid).toBe(false);
  });
});
