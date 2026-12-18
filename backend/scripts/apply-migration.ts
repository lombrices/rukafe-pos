import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
const { Client } = pg;

async function main() {
  const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL o DATABASE_URL requerido');
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const exists = await db.query("SELECT to_regclass('public.usuario') AS table_name");
    if (!exists.rows[0]?.table_name) {
      const sql = readFileSync(resolve(import.meta.dirname, '../src/database/migrations/001_create_database_completo.sql'), 'utf8');
      await db.query(sql);
      console.log('Esquema 001 aplicado');
    } else console.log('El esquema 001 ya existe; no se aplicó nada');
  } finally { await db.end(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
