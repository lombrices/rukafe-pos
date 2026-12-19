import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { Roles } from '../../common/auth.guard.js';
import { DashboardService } from './dashboard.service.js';

/** Fechas locales de Chile (AAAA-MM-DD), inclusivas. Sin fechas: hoy. */
class PeriodQueryDto {
  @IsOptional() @IsString() desde?: string;
  @IsOptional() @IsString() hasta?: string;
  /** Período de comparación; si falta, los mismos días justo antes. */
  @IsOptional() @IsString() compararDesde?: string;
  @IsOptional() @IsString() compararHasta?: string;
}

@Roles('dueno')
@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('resumen') overview(@Query() query: PeriodQueryDto) { return this.dashboard.overview(query); }
  @Get('carta') menu(@Query() query: PeriodQueryDto) { return this.dashboard.menu(query); }
  @Get('inventario') inventory(@Query() query: PeriodQueryDto) { return this.dashboard.inventory(query); }
}
