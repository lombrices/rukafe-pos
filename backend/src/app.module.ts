import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './common/auth.guard.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CartaModule } from './modules/carta/carta.module.js';
import { InventarioModule } from './modules/inventario/inventario.module.js';
import { ComprasModule } from './modules/compras/compras.module.js';
import { ComandasModule } from './modules/comandas/comandas.module.js';
import { MesasModule } from './modules/mesas/mesas.module.js';
import { CobrosModule } from './modules/cobros/cobros.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { AdicionalesModule } from './modules/adicionales/adicionales.module.js';
import { PromocionesModule } from './modules/promociones/promociones.module.js';
import { HealthModule } from './modules/health/health.module.js';

@Module({ imports: [DatabaseModule, HealthModule, AuthModule, CartaModule, AdicionalesModule, PromocionesModule, InventarioModule, ComprasModule, ComandasModule, MesasModule, CobrosModule, DashboardModule], providers: [{ provide: APP_GUARD, useClass: AuthGuard }] })
export class AppModule {}
