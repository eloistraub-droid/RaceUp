import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import assert from 'node:assert/strict';

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

const port = await availablePort();
const appPort = await availablePort();
const directory = await mkdtemp(join(tmpdir(), 'raceup-'));
const password = randomBytes(24).toString('hex');
const postgres = new EmbeddedPostgres({ databaseDir: join(directory, 'db'), password, port, persistent: true });
const env = {
  ...process.env,
  DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`,
  DATABASE_URL_UNPOOLED: '',
  BETTER_AUTH_URL: `http://127.0.0.1:${appPort}`,
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
};

function npm(script) {
  return new Promise((resolve, reject) => {
    const child = spawn('npm', ['run', script], { env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(script + ' exited with code ' + code)));
  });
}

async function savedData() {
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query(`
      SELECT (SELECT count(*)::int FROM "user") AS teachers,
             (SELECT count(*)::int FROM quizzes) AS quizzes,
             (SELECT count(*)::int FROM game_sessions WHERE phase = 'finished') AS games,
             (SELECT count(*)::int FROM responses) AS responses
    `);
    return rows[0];
  } finally { await client.end(); }
}

let started = false;
try {
  await postgres.initialise();
  await postgres.start();
  started = true;
  await npm('db:migrate');
  await npm('db:migrate');
  await npm('test:e2e');
  const beforeRestart = await savedData();
  for (const [table, count] of Object.entries(beforeRestart)) assert.ok(count > 0, `Expected stored ${table}.`);
  await postgres.stop();
  started = false;
  await postgres.start();
  started = true;
  assert.deepEqual(await savedData(), beforeRestart);
  console.log('Teacher accounts, quizzes, finished games and responses survived PostgreSQL restart.');
} finally {
  if (started) await postgres.stop();
  await rm(directory, { recursive: true, force: true });
}
