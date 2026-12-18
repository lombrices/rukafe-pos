import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { InjectDb } from '../../database/database.module.js';
import type { Database } from '../../database/db.types.js';

@Injectable()
export class AuthRepository {
  constructor(@InjectDb() private readonly db: Kysely<Database>) {}
  findByEmail(email: string) {
    return this.db.selectFrom('usuario').select(['id', 'nombre', 'email', 'rol', 'activo', 'session_version', 'password_hash'])
      .where('email', '=', email).executeTakeFirst();
  }
  findById(id: string) {
    return this.db.selectFrom('usuario').select(['id', 'nombre', 'email', 'rol', 'activo', 'session_version'])
      .where('id', '=', id).executeTakeFirst();
  }
  async revokeSessions(id: string) {
    await this.db.updateTable('usuario').set((eb) => ({ session_version: eb('session_version', '+', 1) })).where('id', '=', id).execute();
  }
}
