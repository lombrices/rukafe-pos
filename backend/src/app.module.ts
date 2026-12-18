import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './common/auth.guard';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { CartaModule } from './modules/carta/carta.module';
import { InventarioModule } from './modules/inventario/inventario.module';
import { ComprasModule } from './modules/compras/compras.module';
import { ComandasModule } from './modules/comandas/comandas.module';
import { MesasModule } from './modules/mesas/mesas.module';
import { CobrosModule } from './modules/cobros/cobros.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AdicionalesModule } from './modules/adicionales/adicionales.module';
import { PromocionesModule } from './modules/promociones/promociones.module';
import { HealthModule } from './modules/health/health.module';

@Module({ imports: [DatabaseModule, HealthModule, AuthModule, CartaModule, AdicionalesModule, PromocionesModule, InventarioModule, ComprasModule, ComandasModule, MesasModule, CobrosModule, DashboardModule], providers: [{ provide: APP_GUARD, useClass: AuthGuard }] })
export class AppModule {}
