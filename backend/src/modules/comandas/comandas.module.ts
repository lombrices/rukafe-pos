import { Module } from '@nestjs/common';
import { CartaModule } from '../carta/carta.module';
import { ComandasController } from './comandas.controller';
import { ComandasRepository } from './comandas.repository';
import { ComandasService } from './comandas.service';

@Module({ imports: [CartaModule], controllers: [ComandasController],
  providers: [ComandasRepository, ComandasService], exports: [ComandasService, ComandasRepository] })
export class ComandasModule {}
