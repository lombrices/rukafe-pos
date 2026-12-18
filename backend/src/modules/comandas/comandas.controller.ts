import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import type { AuthenticatedRequest } from '../../common/auth.guard.js';
import { ComandasService } from './comandas.service.js';

class OpenOrderDto {
  @IsOptional() @IsInt() @Min(1) table?: number;
  @IsOptional() @IsString() name?: string;
}
class AddItemDto {
  @IsUUID() productId!: string;
  @IsUUID() presentationId!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID(undefined, { each: true }) optionIds?: string[];
  @IsInt() @Min(1) quantity!: number;
}
class ListQueryDto { @IsOptional() @IsIn(['abierta', 'cobrada', 'anulada']) estado?: 'abierta' | 'cobrada' | 'anulada'; }
class QuantityDto { @IsInt() @Min(0) quantity!: number; }

@ApiTags('comandas')
@Controller('comandas')
export class ComandasController {
  constructor(private readonly orders: ComandasService) {}
  @Get() list(@Query() query: ListQueryDto) { return this.orders.list(query.estado); }
  @Post() open(@Body() body: OpenOrderDto, @Req() request: AuthenticatedRequest) {
    return this.orders.open(body.table ?? null, body.name, request.user.id);
  }
  @Post(':id/items') addItem(@Param('id') id: string, @Body() body: AddItemDto) { return this.orders.addItem(id, body); }
  @Patch(':id/items/:itemId') quantity(@Param('id') id: string, @Param('itemId') itemId: string, @Body() body: QuantityDto) {
    return this.orders.setQuantity(id, itemId, body.quantity);
  }
  @Delete(':id') cancel(@Param('id') id: string) { return this.orders.cancel(id); }
}
