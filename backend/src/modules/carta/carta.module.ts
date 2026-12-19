import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { CartaCache, CartaCacheInterceptor } from './carta-cache.js';
import { CartaController } from './carta.controller.js';
import { CartaRepository } from './carta.repository.js';
import { CartaService } from './carta.service.js';
import { CartaWriteController } from './carta-write.controller.js';
import { CartaWriteRepository } from './carta-write.repository.js';
import { CartaWriteService } from './carta-write.service.js';

@Module({ controllers: [CartaController, CartaWriteController], providers: [CartaRepository, CartaService,
  CartaWriteRepository, CartaWriteService, CartaCache, { provide: APP_INTERCEPTOR, useClass: CartaCacheInterceptor }],
  exports: [CartaService, CartaCache] })
export class CartaModule {}
