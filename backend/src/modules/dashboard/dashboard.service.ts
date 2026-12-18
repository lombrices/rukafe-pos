import { BadRequestException, Injectable } from '@nestjs/common';
import { DashboardRepository } from './dashboard.repository';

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
  async summary(from?: string, to?: string) {
    const { start, end } = this.dates(from, to);
    const { sales, costs, payments } = await this.repo.summary(start, end);
    const revenue = Number(sales.revenue ?? 0);
    const tickets = Number(sales.tickets);
    const cost = Number(costs.cost);
    return { from: start.toISOString(), to: end.toISOString(), revenue,
      tips: Number(sales.tips ?? 0), tickets, avgTicket: tickets ? revenue / tickets : 0,
      margin: revenue - cost, marginPct: revenue ? (revenue - cost) / revenue : 0,
      llevarShare: tickets ? Number(sales.takeaway) / tickets : 0,
      payments: Object.fromEntries(payments.map((payment) => [payment.medio, Number(payment.amount)])) };
  }
  async products(from?: string, to?: string) {
    const { start, end } = this.dates(from, to);
    const rows = await this.repo.products(start, end);
    return rows.map((row) => ({ productId: row.producto_id, name: row.nombre.split(' · ')[0],
      units: Number(row.units), revenue: Number(row.revenue) }));
  }
}
