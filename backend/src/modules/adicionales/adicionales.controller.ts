import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { Roles } from '../../common/auth.guard.js';
import { AdicionalesService } from './adicionales.service.js';
import { InvalidatesCarta } from '../carta/carta-cache.js';

class LineDto { @IsUUID() ingredientId!: string; @IsNumber() @Min(0.001) qty!: number; }
class OptionDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() name!: string;
  @IsInt() @Min(0) price!: number;
  @IsArray() @ValidateNested({ each: true }) @Type(() => LineDto) recipe!: LineDto[];
}
class GroupDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() name!: string;
  @IsInt() @Min(0) min!: number;
  @IsInt() @Min(0) max!: number;
  @IsArray() @ValidateNested({ each: true }) @Type(() => OptionDto) options!: OptionDto[];
}

@Roles('dueno')
@InvalidatesCarta()
@ApiTags('adicionales')
@Controller('adicionales/grupos')
export class AdicionalesController {
  constructor(private readonly groups: AdicionalesService) {}
  @Get() list() { return this.groups.list(); }
  @Post() create(@Body() body: GroupDto) { return this.groups.save(body); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: GroupDto) { return this.groups.save({ ...body, id }); }
  @Delete(':id') remove(@Param('id') id: string) { return this.groups.disable(id); }
}
