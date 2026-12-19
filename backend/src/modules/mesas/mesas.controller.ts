import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { ApiTable } from '@rukafe/domain/api';
import { Roles } from '../../common/auth.guard.js';
import { MesasRepository } from './mesas.repository.js';

@ApiTags('mesas')
@Controller('mesas')
export class MesasController {
  constructor(private readonly tables: MesasRepository) {}
  @Get() list(): Promise<ApiTable[]> { return this.tables.list(); }
  @Roles('dueno') @Post() add(): Promise<ApiTable> { return this.tables.add(); }
  @Roles('dueno') @Delete(':id') @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> { return this.tables.deactivate(id); }
}
