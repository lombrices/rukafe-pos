import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth.guard.js';
import { DashboardService } from './dashboard.service.js';

@Roles('dueno')
@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('resumen') summary(@Query('desde') from?: string, @Query('hasta') to?: string) {
    return this.dashboard.summary(from, to);
  }
  @Get('productos') products(@Query('desde') from?: string, @Query('hasta') to?: string) {
    return this.dashboard.products(from, to);
  }
}
