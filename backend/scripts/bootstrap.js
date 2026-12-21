// One-time setup of an empty migrated schema. Never runs on server startup.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { pool, withTx } = require('../src/config/db');
const { audit } = require('../src/utils/helpers');

async function bootstrap(conn, env) {
  const email = z.string().trim().email().max(150).parse(env.INITIAL_ADMIN_EMAIL).toLowerCase();
  const password = z.string().min(16).refine(v => Buffer.byteLength(v) <= 72).parse(env.INITIAL_ADMIN_PASSWORD);
  const [existing] = await conn.query('SELECT id FROM roles UNION ALL SELECT id FROM users LIMIT 1');
  if (existing.length) throw Error('Schema already initialized');
  await conn.query("INSERT INTO roles(name) VALUES ('STUDENT'),('FACULTY'),('HOD'),('ADMIN')");
  const [result] = await conn.query(
    "INSERT INTO users(name,email,password_hash,role_id) SELECT 'College Administrator',?,?,id FROM roles WHERE name='ADMIN'",
    [email, await bcrypt.hash(password, 12)]
  );
  await audit(conn, null, 'ADMIN_INITIALIZED', 'user', result.insertId);
}

module.exports = bootstrap;
if (require.main === module) {
  withTx(conn => bootstrap(conn, process.env))
    .then(() => console.log('Administrator initialized'))
    .catch(() => { console.error('Initialization failed. Check empty schema, credentials and permissions.'); process.exitCode = 1; })
    .finally(() => pool.end());
}
