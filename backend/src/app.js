require('dotenv').config();
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
const { buildSpec } = require('./config/swagger');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();
const prod = process.env.NODE_ENV === 'production';
const origins = (process.env.CLIENT_URL || (prod ? '' : 'http://localhost:5173'))
  .split(',').map(value => value.trim().replace(/\/$/, ''));
if (prod) {
  const env = process.env;
  if (['DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','UPLOAD_DIR','CLIENT_URL','JWT_SECRET'].some(k => !env[k]?.trim())
    || env.JWT_SECRET.length < 32 || new Set(env.JWT_SECRET).size < 12 || env.DB_USER.toLowerCase() === 'root'
    || origins.some(o => !o.startsWith('https://') || new URL(o).origin !== o)
    || !/^(?:[1-9]|[1-5][0-9]|60)m$|^1h$/.test(env.JWT_EXPIRES_IN || '1h'))
    throw new Error('Invalid production configuration');
}
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
app.set('query parser', 'simple');
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (Object.values(req.query).some(v => typeof v !== 'string' || v.length > 512))
    return res.status(400).json({ message: 'Invalid query' });
  next();
});
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: origins, credentials: false }));
app.use('/api', rateLimit({ windowMs: 60000, max: 300 }));
app.use(express.json({ limit: '128kb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan(':method :status :response-time ms'));

app.get('/api/ready', async (req, res) => {
  try {
    await require('./config/db').pool.query({ sql: 'SELECT 1 FROM roles LIMIT 1', timeout: 3000 });
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});
app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 10, skipSuccessfulRequests: true, message: { message: 'Too many login attempts, try again later' } }));
app.use('/api/auth/register', rateLimit({ windowMs: 15 * 60 * 1000, max: 30, message: { message: 'Too many registration attempts, try again later' } }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/departments', require('./routes/departments'));
app.use('/api/users', require('./routes/users'));
app.use('/api/request-types', require('./routes/requestTypes'));
app.use('/api/workflows', require('./routes/workflows'));
app.use('/api/requests', require('./routes/requests'));
app.use('/api/approvals', require('./routes/approvals'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/reports', require('./routes/reports'));

if (!prod) {
const spec = buildSpec();
app.get('/api-docs.json', (req, res) => res.json(spec));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'Workflow Approval API' }));

}
app.use(notFound);
app.use(errorHandler);

module.exports = app;
