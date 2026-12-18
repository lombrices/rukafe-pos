import { Module } from '@nestjs/common';
import { AdicionalesController } from './adicionales.controller';
import { AdicionalesRepository } from './adicionales.repository';
import { AdicionalesService } from './adicionales.service';

@Module({ controllers: [AdicionalesController], providers: [AdicionalesRepository, AdicionalesService] })
export class AdicionalesModule {}
