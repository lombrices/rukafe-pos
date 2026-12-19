import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
const { Pool } = pg;
import type { Database } from './db.types.js';

export const DB = Symbol('DATABASE');

@Injectable()
class DatabaseConnection implements OnModuleDestroy {
  readonly db: Kysely<Database>;
  constructor() {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL requerido');
    this.db = new Kysely<Database>({ dialect: new PostgresDialect({ pool: new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DB_POOL_SIZE ?? 4),
    }) }) });
  }
  async onModuleDestroy() { await this.db.destroy(); }
}

@Global()
@Module({
  providers: [DatabaseConnection, { provide: DB, useFactory: (connection: DatabaseConnection) => connection.db, inject: [DatabaseConnection] }],
  exports: [DB],
})
export class DatabaseModule {}

export const InjectDb = () => Inject(DB);
