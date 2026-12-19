import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { Roles, type AuthenticatedRequest } from '../../common/auth.guard.js';
import { InventarioService } from './inventario.service.js';
import { InvalidatesCarta } from '../carta/carta-cache.js';

class CreateIngredientDto {
  @IsString() @IsNotEmpty() name!: string;
  @IsIn(['g', 'ml', 'u']) unit!: 'g' | 'ml' | 'u';
  @IsNumber() @Min(0) minStock!: number;
  @IsBoolean() perishable!: boolean;
}
class UpdateIngredientDto {
  @IsOptional() @IsString() @IsNotEmpty() name?: string;
  @IsOptional() @IsNumber() @Min(0) minStock?: number;
  @IsOptional() @IsBoolean() perishable?: boolean;
}
class MovementsQueryDto { @IsUUID() insumoId!: string; }
class AdjustmentDto {
  @IsUUID() ingredientId!: string;
  @IsNumber() quantity!: number;
  @IsString() @IsNotEmpty() reason!: string;
}

@ApiTags('inventario')
@Controller('inventario')
export class InventarioController {
  constructor(private readonly inventory: InventarioService) {}
  @Get('insumos') getAll() { return this.inventory.ingredients(); }
  @Roles('dueno') @Post('insumos') create(@Body() body: CreateIngredientDto) { return this.inventory.create(body); }
  @Roles('dueno') @Patch('insumos/:id') update(@Param('id') id: string, @Body() body: UpdateIngredientDto) { return this.inventory.update(id, body); }
  /** Eliminar = desactivar: conserva lotes, movimientos y ventas; lo saca de las recetas. */
  // Quitar un insumo lo saca de las recetas de la carta.
  @Roles('dueno') @InvalidatesCarta() @Delete('insumos/:id') remove(@Param('id', ParseUUIDPipe) id: string) { return this.inventory.deactivate(id); }
  @Post('ajustes') adjust(@Body() body: AdjustmentDto, @Req() request: AuthenticatedRequest) {
    return this.inventory.adjust(body.ingredientId, body.quantity, body.reason, request.user.id);
  }
  @Roles('dueno') @Get('movimientos') movements(@Query() query: MovementsQueryDto) { return this.inventory.movements(query.insumoId); }
}
