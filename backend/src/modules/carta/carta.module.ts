import { Module } from '@nestjs/common';
import { CartaController } from './carta.controller.js';
import { CartaRepository } from './carta.repository.js';
import { CartaService } from './carta.service.js';
import { CartaWriteController } from './carta-write.controller.js';
import { CartaWriteRepository } from './carta-write.repository.js';
import { CartaWriteService } from './carta-write.service.js';

@Module({ controllers: [CartaController, CartaWriteController], providers: [CartaRepository, CartaService,
  CartaWriteRepository, CartaWriteService], exports: [CartaService] })
export class CartaModule {}
