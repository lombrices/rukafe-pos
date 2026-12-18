import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsNumber, IsOptional, IsString, IsUUID, Matches, Min, ValidateNested } from 'class-validator';
import type { AuthenticatedRequest } from '../../common/auth.guard.js';
import { ComprasService } from './compras.service.js';

class PurchaseLineDto {
  @IsUUID() ingredientId!: string;
  @IsNumber() @Min(0.001) quantity!: number;
  @IsNumber() @Min(0) unitCost!: number;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expires?: string;
}
class PurchaseDto {
  @IsOptional() @IsString() supplier?: string;
  @IsOptional() @IsString() note?: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PurchaseLineDto) items!: PurchaseLineDto[];
}

@ApiTags('compras')
@Controller('compras')
export class ComprasController {
  constructor(private readonly purchases: ComprasService) {}
  @Get() list() { return this.purchases.list(); }
  @Post() register(@Body() body: PurchaseDto, @Req() request: AuthenticatedRequest) {
    return this.purchases.register(body, request.user.id);
  }
}
