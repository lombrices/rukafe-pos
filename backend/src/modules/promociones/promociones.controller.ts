import { Body, Controller, Delete, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { Roles } from '../../common/auth.guard';
import { PromocionesService } from './promociones.service';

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
@ApiTags('promociones')
@Controller('promociones')
export class PromocionesController {
  constructor(private readonly promos: PromocionesService) {}
  @Post() create(@Body() body: PromotionDto) { return this.promos.save(body); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: PromotionDto) { return this.promos.save({ ...body, id }); }
  @Delete(':id') remove(@Param('id') id: string) { return this.promos.disable(id); }
}
