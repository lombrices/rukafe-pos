import { Module } from '@nestjs/common';
import { CartaModule } from '../carta/carta.module';
import { PromocionesController } from './promociones.controller';
import { PromocionesRepository } from './promociones.repository';
import { PromocionesService } from './promociones.service';

@Module({ imports: [CartaModule], controllers: [PromocionesController], providers: [PromocionesRepository, PromocionesService] })
export class PromocionesModule {}
