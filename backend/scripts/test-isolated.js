// Only use a newly created local schema. Preserve it for inspection.
require('dotenv').config();
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');
const { spawn } = require('node:child_process');
const env = process.env;
if (env.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(env.DB_HOST)) throw Error('Local development only');
Object.assign(env, {
  NODE_ENV: 'test', CLIENT_URL: 'https://campusflow-git-main-repo3.vercel.app', DB_NAME: 'campus_test_' + crypto.randomBytes(8).toString('hex'),
  JWT_SECRET: crypto.randomBytes(48).toString('hex'), DEMO_PASSWORD: crypto.randomUUID(),
  JWT_EXPIRES_IN: '1h', UPLOAD_DIR: require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'campus-')),
});
function run(...args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(Error('Test step failed')));
  });
}
(async () => {
  const db = await mysql.createConnection({ host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASSWORD, ssl: require('../src/config/tls') });
  try {
    await db.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [env.DB_NAME]);
    console.log('Test schema', env.DB_NAME);
  } finally { await db.end(); }
  await run('scripts/migrate.js');
  const { pool } = require('../src/config/db');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await require('./bootstrap')(conn, { INITIAL_ADMIN_EMAIL: 'admin@example.org', INITIAL_ADMIN_PASSWORD: crypto.randomUUID() });
    const [[{ count }]] = await conn.query("SELECT COUNT(*) AS count FROM users JOIN roles ON roles.id=users.role_id WHERE roles.name='ADMIN'");
    require('node:assert/strict').equal(count, 1);
  } finally {
    await conn.rollback();
    conn.release();
  }
  await run('scripts/seed.js');
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');
  await require('events').once(server, 'listening');
  env.API_URL = 'http://127.0.0.1:' + server.address().port + '/api';
  try {
    await run('--test', 'tests/e2e/workflow.e2e.test.js');
  } finally {
    server.close();
    await pool.end();
  }
})().catch(e => { console.error(e.code || e.name); process.exitCode = 1; require('../src/config/db').pool.end().catch(() => {}); });
