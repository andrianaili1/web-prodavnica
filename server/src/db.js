import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool;
let embedded;

async function startEmbedded() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const databaseDir = path.join(__dirname, '..', 'data', 'pg');
  const connectionString = 'postgresql://postgres:postgres@127.0.0.1:5433/vela';

  // Ако вградениот PostgreSQL веќе работи (на пр. по рестарт на серверот), се поврзуваме на него.
  const probe = new pg.Client({ connectionString });
  try {
    await probe.connect();
    await probe.end();
    return connectionString;
  } catch {
    await probe.end().catch(() => {});
  }

  fs.mkdirSync(path.dirname(databaseDir), { recursive: true });
  const logs = [];
  embedded = new EmbeddedPostgres({
    databaseDir,
    user: 'postgres',
    password: 'postgres',
    port: 5433,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'shared_buffers=16MB', '-c', 'max_connections=20', '-c', 'max_worker_processes=2'],
    onLog: (message) => {
      logs.push(String(message));
      if (logs.length > 20) logs.shift();
      if (/FATAL|PANIC|terminated|out of memory/i.test(String(message))) console.error(String(message).trim());
    },
    onError: (error) => logs.push(String(error?.message || error)),
  });
  try {
    if (!fs.existsSync(path.join(databaseDir, 'PG_VERSION'))) {
      await embedded.initialise();
    }
    await embedded.start();
  } catch (error) {
    throw new Error(error?.message || logs.join('') || 'PostgreSQL не се стартуваше.');
  }
  try {
    await embedded.createDatabase('vela');
  } catch {
    // Database already exists.
  }
  return connectionString;
}

async function waitForDb() {
  let last;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      last = error;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  throw last;
}

export async function initDb() {
  if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
    throw new Error('Во продукција е потребен DATABASE_URL.');
  }
  const connectionString = process.env.DATABASE_URL || await startEmbedded();
  const needsSsl = /sslmode=require|neon\.tech|render\.com|railway\.app|amazonaws\.com/i.test(connectionString);
  pool = new Pool({
    connectionString,
    max: 5,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });
  pool.on('error', (error) => console.error('PostgreSQL:', error.message));
  await waitForDb();
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schema);
  return pool;
}

export function getPool() {
  if (!pool) throw new Error('Базата не е иницијализирана.');
  return pool;
}

export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function stopDb() {
  if (pool) await pool.end();
  if (embedded) {
    try {
      await embedded.stop();
    } catch {
      // Process is already stopped.
    }
  }
}
