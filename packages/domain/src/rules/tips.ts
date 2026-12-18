// Cálculo de propinas. La propina se registra aparte del subtotal para poder
// verla por día y, más adelante, repartirla entre quienes trabajan.

export type TipChoice = { kind: 'none' } | { kind: 'pct'; pct: number } | { kind: 'amount'; amount: number };

export const TIP_PRESETS = [10, 15];

/** Redondea a la centena más cercana, como se cobra en caja. */
const round100 = (n: number) => Math.round(n / 100) * 100;

export const calcTip = (subtotal: number, choice: TipChoice) => {
  if (subtotal <= 0) return 0;
  switch (choice.kind) {
    case 'none':
      return 0;
    case 'pct':
      return round100((subtotal * choice.pct) / 100);
    case 'amount':
      return Math.max(0, Math.round(choice.amount));
  }
};

export const tipsTotal = (sales: { tip: number }[]) => sales.reduce((s, x) => s + x.tip, 0);
