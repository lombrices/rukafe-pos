import { describe, expect, it } from 'vitest';
import { splitPayments } from '../ui/screens/SellScreen';
import { periodRange } from '../ui/screens/DashboardScreen';

describe('pago con varios medios', () => {
  it('con un solo medio paga el total', () => {
    expect(splitPayments([{ medio: 'tarjeta', amount: '' }], 5000)).toEqual({ payments: [{ medio: 'tarjeta', monto: 5000 }], remainder: 5000, valid: true });
  });
  it('el último medio recibe lo que falta', () => {
    const result = splitPayments([{ medio: 'efectivo', amount: '2000' }, { medio: 'tarjeta', amount: '' }], 5500);
    expect(result.payments).toEqual([{ medio: 'efectivo', monto: 2000 }, { medio: 'tarjeta', monto: 3500 }]);
    expect(result.valid).toBe(true);
  });
  it('rechaza montos vacíos o que cubren todo el total', () => {
    expect(splitPayments([{ medio: 'efectivo', amount: '' }, { medio: 'tarjeta', amount: '' }], 5000).valid).toBe(false);
    expect(splitPayments([{ medio: 'efectivo', amount: '5000' }, { medio: 'tarjeta', amount: '' }], 5000).valid).toBe(false);
  });
});

describe('período del Dashboard', () => {
  it('Hoy va de la medianoche local a la siguiente', () => {
    const { from, to } = periodRange(1, new Date(2026, 11, 18, 15, 30));
    expect(from).toEqual(new Date(2026, 11, 18));
    expect(to).toEqual(new Date(2026, 11, 19));
  });
  it('7 días incluye hoy y los 6 anteriores', () => {
    expect(periodRange(7, new Date(2026, 11, 18, 9)).from).toEqual(new Date(2026, 11, 12));
  });
});
