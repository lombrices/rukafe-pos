import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { ApiTable } from '@rukafe/domain/api';
import { MesasRepository } from './mesas.repository.js';

@ApiTags('mesas')
@Controller('mesas')
export class MesasController {
  constructor(private readonly tables: MesasRepository) {}
  @Get() list(): Promise<ApiTable[]> { return this.tables.list(); }
}
