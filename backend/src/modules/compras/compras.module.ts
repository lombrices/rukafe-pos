import { Module } from '@nestjs/common';
import { ComprasController } from './compras.controller';
import { ComprasRepository } from './compras.repository';
import { ComprasService } from './compras.service';

@Module({ controllers: [ComprasController], providers: [ComprasRepository, ComprasService], exports: [ComprasService] })
export class ComprasModule {}
