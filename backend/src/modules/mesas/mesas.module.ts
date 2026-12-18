import { Module } from '@nestjs/common';
import { MesasController } from './mesas.controller';
import { MesasRepository } from './mesas.repository';

@Module({ controllers: [MesasController], providers: [MesasRepository], exports: [MesasRepository] })
export class MesasModule {}
