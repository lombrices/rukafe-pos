import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CartaService } from './carta.service.js';

@ApiTags('carta')
@Controller('carta')
export class CartaController {
  constructor(private readonly carta: CartaService) {}
  @Get() getCarta() { return this.carta.getCarta(); }
}
