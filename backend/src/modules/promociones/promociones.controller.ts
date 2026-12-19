import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { Roles } from '../../common/auth.guard.js';
import { PromocionesService } from './promociones.service.js';
import { InvalidatesCarta } from '../carta/carta-cache.js';

class ItemDto { @IsUUID() presentationId!: string; @IsInt() @Min(1) qty!: number; }
class PromotionDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() name!: string;
  @IsInt() @Min(1) price!: number;
  @IsBoolean() active!: boolean;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ItemDto) items!: ItemDto[];
  @IsArray() @ArrayMinSize(1) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekdays!: number[];
}

@Roles('dueno')
@InvalidatesCarta()
@ApiTags('promociones')
@Controller('promociones')
export class PromocionesController {
  constructor(private readonly promos: PromocionesService) {}
  @Get() list() { return this.promos.list(); }
  @Post() create(@Body() body: PromotionDto) { return this.promos.save(body); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: PromotionDto) { return this.promos.save({ ...body, id }); }
  @Delete(':id') remove(@Param('id') id: string) { return this.promos.disable(id); }
}
