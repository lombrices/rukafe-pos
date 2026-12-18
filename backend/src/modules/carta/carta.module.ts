import { Module } from '@nestjs/common';
import { CartaController } from './carta.controller';
import { CartaRepository } from './carta.repository';
import { CartaService } from './carta.service';
import { CartaWriteController } from './carta-write.controller';
import { CartaWriteRepository } from './carta-write.repository';
import { CartaWriteService } from './carta-write.service';

@Module({ controllers: [CartaController, CartaWriteController], providers: [CartaRepository, CartaService,
  CartaWriteRepository, CartaWriteService], exports: [CartaService] })
export class CartaModule {}
