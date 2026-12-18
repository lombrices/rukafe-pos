import pg from 'pg';
const { Client } = pg;
import { hash } from 'argon2';
import { stdin, stdout } from 'node:process';

function secretPrompt(): Promise<string> {
  if (!stdin.isTTY || !stdin.setRawMode) throw new Error('Ejecuta este comando en una terminal interactiva');
  return new Promise((resolve, reject) => {
    let value = '';
    stdout.write('Contraseña del dueño: ');
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const finish = (error?: Error) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onData = (key: string) => {
      if (key === '\r' || key === '\n') finish();
      else if (key === '\u0003') finish(new Error('Cancelado'));
      else if (key === '\u007f') value = value.slice(0, -1);
      else if (key.length === 1 && key >= ' ') value += key;
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const [name, email] = process.argv.slice(2);
  if (!name || !email || !process.env.DATABASE_URL) {
    throw new Error('Uso: npm run db:owner -- "Nombre" correo@ejemplo.cl');
  }
  const password = await secretPrompt();
  if (password.length < 12) throw new Error('La contraseña debe tener al menos 12 caracteres');
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('INSERT INTO usuario (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4)', [name, email, await hash(password, { type: 2 }), 'dueno']);
    console.log('Usuario dueño creado');
  } finally { await db.end(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
