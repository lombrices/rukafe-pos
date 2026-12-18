import { BadRequestException, Injectable } from '@nestjs/common';
import type { DashboardProducts, DashboardSummary } from '@rukafe/domain/api';
import { DashboardRepository } from './dashboard.repository.js';

@Injectable()
export class DashboardService {
  constructor(private readonly repo: DashboardRepository) {}
  dates(from?: string, to?: string) {
    const start = from ? new Date(from) : new Date(new Date().toISOString().slice(0, 10));
    const end = to ? new Date(to) : new Date(start.getTime() + 86_400_000);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestException('Rango de fechas inválido');
    }
    return { start, end };
  }
  async summary(from?: string, to?: string): Promise<DashboardSummary> {
    const { start, end } = this.dates(from, to);
    const { sales, costs, payments } = await this.repo.summary(start, end);
    const revenue = Number(sales.revenue ?? 0);
    const tickets = Number(sales.tickets);
    const cost = Number(costs.cost);
    return { from: start.toISOString(), to: end.toISOString(), revenue,
      tips: Number(sales.tips ?? 0), tickets, avgTicket: tickets ? Math.round(revenue / tickets) : 0,
      margin: Math.round(revenue - cost), marginPct: revenue ? (revenue - cost) / revenue : 0,
      llevarShare: tickets ? Number(sales.takeaway) / tickets : 0,
      payments: Object.fromEntries(payments.map((payment) => [payment.medio, Number(payment.amount)])) };
  }
  async products(from?: string, to?: string): Promise<DashboardProducts> {
    const { start, end } = this.dates(from, to);
    const [products, lines] = await Promise.all([this.repo.products(start, end), this.repo.lines(start, end)]);
    return {
      products: products.map((row) => ({ productId: row.producto_id, name: row.nombre,
        units: Number(row.units), revenue: Number(row.revenue) })),
      lines: lines.map((row) => ({ lineId: row.linea_id, name: row.linea_nombre ?? 'Sin línea',
        units: Number(row.units), revenue: Number(row.revenue), margin: Math.round(Number(row.margin)) })),
    };
  }
}
