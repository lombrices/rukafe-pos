import { Module } from '@nestjs/common';
import { CartaModule } from '../carta/carta.module.js';
import { PromocionesController } from './promociones.controller.js';
import { PromocionesRepository } from './promociones.repository.js';
import { PromocionesService } from './promociones.service.js';

@Module({ imports: [CartaModule], controllers: [PromocionesController], providers: [PromocionesRepository, PromocionesService] })
export class PromocionesModule {}
