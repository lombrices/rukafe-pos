import { Module } from '@nestjs/common';
import { CartaModule } from '../carta/carta.module';
import { ComandasModule } from '../comandas/comandas.module';
import { InventarioModule } from '../inventario/inventario.module';
import { CobrosController } from './cobros.controller';
import { CobrosRepository } from './cobros.repository';
import { CobrosService } from './cobros.service';

@Module({ imports: [CartaModule, ComandasModule, InventarioModule], controllers: [CobrosController],
  providers: [CobrosRepository, CobrosService], exports: [CobrosService] })
export class CobrosModule {}
