import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';

async function main() {
  const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL o DATABASE_URL requerido');
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const exists = await db.query("SELECT to_regclass('public.usuario') AS table_name");
    if (!exists.rows[0]?.table_name) {
      const sql = readFileSync(resolve(__dirname, '../src/database/migrations/001_create_database_completo.sql'), 'utf8');
      await db.query(sql);
      console.log('Esquema 001 aplicado');
    }
    const column = await db.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'presentacion' AND column_name = 'activa'");
    if (!column.rowCount) {
      const sql = readFileSync(resolve(__dirname, '../src/database/migrations/002_presentation_active.sql'), 'utf8');
      await db.query(sql);
      console.log('Esquema 002 aplicado');
    }
    const priceColumn = await db.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'precio' AND column_name = 'disponible'");
    if (!priceColumn.rowCount) {
      const sql = readFileSync(resolve(__dirname, '../src/database/migrations/003_price_availability.sql'), 'utf8');
      await db.query(sql);
      console.log('Esquema 003 aplicado');
    }
    const groupColumn = await db.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'grupo_opcion' AND column_name = 'activo'");
    if (!groupColumn.rowCount) {
      const sql = readFileSync(resolve(__dirname, '../src/database/migrations/004_option_group_active.sql'), 'utf8');
      await db.query(sql);
      console.log('Esquema 004 aplicado');
    }
  } finally { await db.end(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
