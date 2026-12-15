import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const directory = resolve('.raceup-local');
const databaseDir = resolve(directory, 'db');
const secretsPath = resolve(directory, 'credentials.json');
const appPort = 3090;
const origin = `http://127.0.0.1:${appPort}`;

async function exists(path) {
  try { await access(path); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function freePort(port) {
  const server = createServer().listen(port, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  await new Promise((done, reject) => server.close((error) => error ? reject(error) : done()));
  return address.port;
}

await freePort(appPort);
await mkdir(directory, { recursive: true, mode: 0o700 });
if (!(await exists(secretsPath))) {
  await writeFile(secretsPath, JSON.stringify({
    password: randomBytes(24).toString('hex'),
    secret: randomBytes(32).toString('hex'),
  }), { mode: 0o600, flag: 'wx' });
}
const { password, secret } = JSON.parse(await readFile(secretsPath, 'utf8'));
const port = await freePort(0);
const postgres = new EmbeddedPostgres({ databaseDir, password, port, persistent: true });
const env = {
  ...process.env,
  DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`,
  DATABASE_URL_UNPOOLED: '',
  BETTER_AUTH_URL: origin,
  BETTER_AUTH_SECRET: secret,
  RESEND_API_KEY: '',
  RACEUP_FROM_EMAIL: '',
};
let app;
let started = false;

function stop() {
  if (app) app.kill('SIGTERM');
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

try {
  if (!(await exists(resolve(databaseDir, 'PG_VERSION')))) await postgres.initialise();
  await postgres.start();
  started = true;
  const migrate = spawn(process.execPath, ['--import', 'tsx', 'scripts/migrate.ts'], { env, stdio: 'inherit' });
  const [migrated] = await once(migrate, 'exit');
  if (migrated !== 0) throw new Error('RaceUp database migration failed.');
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(appPort)], { env, stdio: 'inherit' });
  const [exitCode] = await once(app, 'exit');
  process.exitCode = exitCode ?? 0;
} finally {
  if (started) await postgres.stop();
}
