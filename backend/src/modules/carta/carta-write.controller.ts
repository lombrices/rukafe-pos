import { Body, Controller, Delete, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsDefined, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { Roles } from '../../common/auth.guard.js';
import { CartaWriteService } from './carta-write.service.js';
import { InvalidatesCarta } from './carta-cache.js';

class CategoryDto { @IsString() @IsNotEmpty() name!: string; }
class CategoryPatchDto {
  @IsOptional() @IsString() @IsNotEmpty() name?: string;
  @IsOptional() @IsBoolean() hidden?: boolean;
}
class ActiveDto { @IsBoolean() active!: boolean; }
class RecipeLineDto { @IsUUID() ingredientId!: string; @IsNumber() @Min(0.001) qty!: number; }
class RecipeDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => RecipeLineDto) servir!: RecipeLineDto[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => RecipeLineDto) llevar?: RecipeLineDto[];
}
class PricesDto {
  @IsOptional() @IsInt() @Min(0) servir?: number;
  @IsOptional() @IsInt() @Min(0) llevar?: number;
}
class PresentationDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() name!: string;
  @IsDefined() @ValidateNested() @Type(() => PricesDto) prices!: PricesDto;
  @IsDefined() @ValidateNested() @Type(() => RecipeDto) recipe!: RecipeDto;
}
class ProductDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() name!: string;
  @IsUUID() categoryId!: string;
  @IsOptional() @IsUUID() lineId?: string;
  @IsBoolean() seasonal!: boolean;
  @IsBoolean() active!: boolean;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PresentationDto) presentations!: PresentationDto[];
  @IsArray() @IsUUID(undefined, { each: true }) optionGroupIds!: string[];
}

@Roles('dueno')
@InvalidatesCarta()
@ApiTags('carta')
@Controller('carta')
export class CartaWriteController {
  constructor(private readonly write: CartaWriteService) {}
  @Post('categorias') createCategory(@Body() body: CategoryDto) { return this.write.createCategory(body.name); }
  @Patch('categorias/:id') updateCategory(@Param('id') id: string, @Body() body: CategoryPatchDto) {
    return this.write.updateCategory(id, body);
  }
  @Delete('categorias/:id') deleteCategory(@Param('id') id: string) { return this.write.deleteCategory(id); }
  @Post('productos') createProduct(@Body() body: ProductDto) { return this.write.saveProduct(body); }
  @Patch('productos/:id') updateProduct(@Param('id') id: string, @Body() body: ProductDto) {
    return this.write.saveProduct({ ...body, id });
  }
  @Patch('productos/:id/activo') setActive(@Param('id') id: string, @Body() body: ActiveDto) {
    return this.write.setActive(id, body.active);
  }
  @Delete('productos/:id') removeProduct(@Param('id') id: string) { return this.write.archiveProduct(id); }
}
