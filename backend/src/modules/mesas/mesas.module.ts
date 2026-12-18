import { Module } from '@nestjs/common';
import { MesasController } from './mesas.controller.js';
import { MesasRepository } from './mesas.repository.js';

@Module({ controllers: [MesasController], providers: [MesasRepository], exports: [MesasRepository] })
export class MesasModule {}
