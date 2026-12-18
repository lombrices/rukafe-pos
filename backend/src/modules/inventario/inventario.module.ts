import { Module } from '@nestjs/common';
import { InventarioController } from './inventario.controller';
import { InventarioRepository } from './inventario.repository';
import { InventarioService } from './inventario.service';
import { CartaModule } from '../carta/carta.module';
import { ComandasModule } from '../comandas/comandas.module';

@Module({ imports: [CartaModule, ComandasModule], controllers: [InventarioController],
  providers: [InventarioRepository, InventarioService], exports: [InventarioService] })
export class InventarioModule {}
