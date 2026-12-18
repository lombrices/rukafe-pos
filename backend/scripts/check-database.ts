import pg from 'pg';
const { Client } = pg;

async function main() {
  const migration = process.argv.includes('--migration');
  const connectionString = migration
    ? process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL
    : process.env.DATABASE_URL;
  if (!connectionString) throw new Error(migration ? 'MIGRATION_DATABASE_URL o DATABASE_URL requerido' : 'DATABASE_URL requerido');
  const client = new Client({ connectionString, connectionTimeoutMillis: 10000 });
  await client.connect();
  try {
    const result = await client.query<{
      database: string; server_version: string; schema_installed: boolean;
    }>(`SELECT current_database() AS database,
      current_setting('server_version') AS server_version,
      to_regclass('public.usuario') IS NOT NULL AS schema_installed`);
    console.log(result.rows[0]);
  } finally { await client.end(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
