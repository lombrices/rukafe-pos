import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { Public } from '../../common/auth.guard.js';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  @Get() async check() {
    try { await sql`select 1`.execute(this.db); return { status: 'ok' }; }
    catch { throw new ServiceUnavailableException('Base de datos no disponible'); }
  }
}
