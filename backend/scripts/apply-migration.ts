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
    } else console.log('El esquema 001 ya existe');
    const archiveSql = readFileSync(resolve(import.meta.dirname, '../src/database/migrations/002_archive_catalog_items.sql'), 'utf8');
    await db.query(archiveSql);
    console.log('Esquema 002 comprobado');
    const guestsSql = readFileSync(resolve(import.meta.dirname, '../src/database/migrations/003_comanda_guests_and_sale_document.sql'), 'utf8');
    await db.query(guestsSql);
    console.log('Esquema 003 comprobado');
    const categoriesSql = readFileSync(resolve(import.meta.dirname, '../src/database/migrations/004_archive_categories.sql'), 'utf8');
    await db.query(categoriesSql);
    console.log('Esquema 004 comprobado');
    const notifySql = readFileSync(resolve(import.meta.dirname, '../src/database/migrations/005_notify_carta_changes.sql'), 'utf8');
    await db.query(notifySql);
    console.log('Esquema 005 comprobado');
  } finally { await db.end(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
