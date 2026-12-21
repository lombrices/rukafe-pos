// Impresión simple en impresora térmica (80 mm) desde el navegador.
// Se arma un documento aparte en un iframe oculto y se usa el diálogo de impresión del sistema:
// la térmica se instala como cualquier impresora. Con Chrome en modo kiosco (--kiosk-printing) sale sin diálogo.

export interface TicketLine { qty: number; name: string; detail?: string; amount?: number }
export interface Ticket {
  /** "COMANDA" (preparación) o "PRECUENTA" (para cobrar en la mesa). */
  title: string;
  label: string;
  people?: number;
  lines: TicketLine[];
  totals?: { label: string; amount: number; strong?: boolean }[];
  footer?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const money = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;

export function ticketHtml(t: Ticket, now = new Date()): string {
  const when = now.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const lines = t.lines.map((l) => `
    <tr><td class="q">${l.qty}</td><td>${esc(l.name)}${l.detail ? `<div class="d">${esc(l.detail)}</div>` : ''}</td>
    ${l.amount != null ? `<td class="r">${money(l.amount)}</td>` : ''}</tr>`).join('');
  const totals = (t.totals ?? []).map((x) =>
    `<tr class="${x.strong ? 'big' : ''}"><td>${esc(x.label)}</td><td class="r">${money(x.amount)}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(t.title)} ${esc(t.label)}</title>
<style>
  @page { size: 80mm auto; margin: 3mm; }
  * { box-sizing: border-box; }
  body { margin: 0; width: 74mm; font: 13px/1.35 ui-monospace, Menlo, Consolas, monospace; color: #000; }
  h1 { font-size: 15px; text-align: center; margin: 0 0 2px; }
  .brand { text-align: center; font-weight: 700; font-size: 16px; }
  .meta { text-align: center; margin-bottom: 6px; }
  .label { font-size: 18px; font-weight: 700; text-align: center; margin: 4px 0; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { vertical-align: top; padding: 2px 0; }
  td.q { width: 2.2em; font-weight: 700; }
  td.r { text-align: right; white-space: nowrap; padding-left: 6px; }
  .d { font-size: 12px; }
  tr.big td { font-size: 17px; font-weight: 700; padding-top: 4px; }
  .foot { text-align: center; margin-top: 8px; font-size: 12px; }
</style></head><body>
  <div class="brand">Ruka.fe</div>
  <h1>${esc(t.title)}</h1>
  <div class="label">${esc(t.label)}</div>
  <div class="meta">${when}${t.people ? ` · ${t.people} ${t.people === 1 ? 'persona' : 'personas'}` : ''}</div>
  <hr><table>${lines}</table>
  ${totals ? `<hr><table>${totals}</table>` : ''}
  ${t.footer ? `<div class="foot">${esc(t.footer)}</div>` : ''}
</body></html>`;
}

/** Imprime el ticket con el diálogo del navegador, sin abrir ventanas nuevas. */
export function printTicket(t: Ticket) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(ticketHtml(t));
  doc.close();
  const win = frame.contentWindow!;
  const cleanup = () => setTimeout(() => frame.remove(), 1000);
  win.addEventListener('afterprint', cleanup);
  // Da un instante para que el documento termine de dibujarse antes de imprimir.
  setTimeout(() => { win.focus(); win.print(); }, 50);
  setTimeout(() => frame.isConnected && frame.remove(), 60_000);
}
