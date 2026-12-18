import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { MesasRepository } from './mesas.repository';

@ApiTags('mesas')
@Controller('mesas')
export class MesasController {
  constructor(private readonly tables: MesasRepository) {}
  @Get() list() { return this.tables.list(); }
}
