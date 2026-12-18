import { Module } from '@nestjs/common';
import { InventarioController } from './inventario.controller.js';
import { InventarioRepository } from './inventario.repository.js';
import { InventarioService } from './inventario.service.js';
import { CartaModule } from '../carta/carta.module.js';
import { ComandasModule } from '../comandas/comandas.module.js';

@Module({ imports: [CartaModule, ComandasModule], controllers: [InventarioController],
  providers: [InventarioRepository, InventarioService], exports: [InventarioService] })
export class InventarioModule {}
