import { Module } from '@nestjs/common';
import { CartaModule } from '../carta/carta.module.js';
import { ComandasController } from './comandas.controller.js';
import { ComandasRepository } from './comandas.repository.js';
import { ComandasService } from './comandas.service.js';

@Module({ imports: [CartaModule], controllers: [ComandasController],
  providers: [ComandasRepository, ComandasService], exports: [ComandasService, ComandasRepository] })
export class ComandasModule {}
