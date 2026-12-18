import { Module } from '@nestjs/common';
import { CartaModule } from '../carta/carta.module.js';
import { ComandasModule } from '../comandas/comandas.module.js';
import { InventarioModule } from '../inventario/inventario.module.js';
import { CobrosController } from './cobros.controller.js';
import { CobrosRepository } from './cobros.repository.js';
import { CobrosService } from './cobros.service.js';

@Module({ imports: [CartaModule, ComandasModule, InventarioModule], controllers: [CobrosController],
  providers: [CobrosRepository, CobrosService], exports: [CobrosService] })
export class CobrosModule {}
