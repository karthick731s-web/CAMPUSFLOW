const env = process.env;
if (env.NODE_ENV === 'production' && env.DB_SSL !== 'true') throw new Error('Production requires DB_SSL=true');
module.exports = env.DB_SSL === 'true' ? {
  rejectUnauthorized: true,
  verifyIdentity: true,
  ...(env.DB_CA_FILE ? { ca: require('fs').readFileSync(env.DB_CA_FILE) } : {}),
} : undefined;
