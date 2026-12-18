import { Module } from '@nestjs/common';
import { ComprasController } from './compras.controller.js';
import { ComprasRepository } from './compras.repository.js';
import { ComprasService } from './compras.service.js';

@Module({ controllers: [ComprasController], providers: [ComprasRepository, ComprasService], exports: [ComprasService] })
export class ComprasModule {}
