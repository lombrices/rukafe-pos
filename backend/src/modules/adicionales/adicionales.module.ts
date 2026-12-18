import { Module } from '@nestjs/common';
import { AdicionalesController } from './adicionales.controller.js';
import { AdicionalesRepository } from './adicionales.repository.js';
import { AdicionalesService } from './adicionales.service.js';

@Module({ controllers: [AdicionalesController], providers: [AdicionalesRepository, AdicionalesService] })
export class AdicionalesModule {}
