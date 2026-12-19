import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, Min, ValidateNested, isUUID } from 'class-validator';
import type { DocumentType } from '@rukafe/domain/types';
import { Roles, type AuthenticatedRequest } from '../../common/auth.guard.js';
import { CobrosService } from './cobros.service.js';

class PaymentDto {
  @IsIn(['efectivo', 'tarjeta', 'transferencia']) medio!: 'efectivo' | 'tarjeta' | 'transferencia';
  @IsInt() @Min(1) monto!: number;
}
class ChargeDto {
  @IsInt() @Min(0) tip!: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PaymentDto) payments!: PaymentDto[];
  @IsOptional() @IsIn(['boleta', 'factura']) document?: DocumentType;
}

@ApiTags('cobros')
@Controller()
export class CobrosController {
  constructor(private readonly sales: CobrosService) {}
  @Post('comandas/:id/cobrar') charge(@Param('id') id: string, @Headers('idempotency-key') key: string,
    @Body() body: ChargeDto, @Req() request: AuthenticatedRequest) {
    if (!isUUID(key)) throw new BadRequestException('Idempotency-Key debe ser UUID');
    return this.sales.charge(id, key, body, request.user.id);
  }
  @Get('ventas') list(@Query('desde') from?: string, @Query('hasta') to?: string) {
    if (from && Number.isNaN(Date.parse(from))) throw new BadRequestException('Fecha desde inválida');
    if (to && Number.isNaN(Date.parse(to))) throw new BadRequestException('Fecha hasta inválida');
    return this.sales.sales(from ? new Date(from) : undefined, to ? new Date(to) : undefined);
  }
  @Get('ventas/:id') sale(@Param('id') id: string) { return this.sales.sale(id); }
  @Roles('dueno') @Post('ventas/:id/anular') cancel(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.sales.cancel(id, request.user.id);
  }
}
