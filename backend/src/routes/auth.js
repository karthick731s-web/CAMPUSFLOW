const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { pool } = require('../config/db');
const { validate } = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { audit } = require('../utils/helpers');

const dummyHash = bcrypt.hashSync(require('crypto').randomUUID(), 10);
const loginSchema = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Password is required') });

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email').max(150),
  password: z.string().min(8).refine(v => Buffer.byteLength(v) <= 72, 'Password exceeds 72 bytes'),
  register_no: z.string().trim().min(2, 'Register number is required').max(30),
  department_id: z.coerce.number().int().positive('Department is required'),
  year: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().min(1, 'Year must be between 1 and 4').max(4, 'Year must be between 1 and 4').nullable().optional()
  ),
  section: z.string().trim().max(5, 'Section must be at most 5 characters').nullable().optional().transform((v) => (v ? v.toUpperCase() : null)),
});

router.get('/departments', async (req, res) => {
  const [rows] = await pool.query('SELECT id, name, code FROM departments WHERE is_active = 1 ORDER BY name');
  res.json(rows);
});

router.post('/register', validate(registerSchema), async (req, res) => {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_REGISTRATION !== 'true')
    throw new HttpError(403, 'Contact your college for an account');
  const b = req.body;
  const email = b.email.toLowerCase();
  const [[dept]] = await pool.query('SELECT id FROM departments WHERE id = ? AND is_active = 1', [b.department_id]);
  if (!dept) throw new HttpError(422, 'department_id: Please select a valid active department');

  const [[studentRole]] = await pool.query("SELECT id FROM roles WHERE name = 'STUDENT'");
  if (!studentRole) throw new HttpError(500, 'STUDENT role is not configured');

  const [existing] = await pool.query('SELECT id, email, register_no FROM users WHERE email = ? OR register_no = ?', [email, b.register_no]);
  if (existing.length) throw new HttpError(409, 'Unable to register with these details');

  const hash = await bcrypt.hash(b.password, 10);
  const [r] = await pool.query(
    'INSERT INTO users (name, email, password_hash, role_id, department_id, register_no, year, section) VALUES (?,?,?,?,?,?,?,?)',
    [b.name, email, hash, studentRole.id, b.department_id, b.register_no, b.year || null, b.section || null]
  );

  const token = jwt.sign({ id: r.insertId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1h' });
  await audit(pool, r.insertId, 'REGISTER', 'user', r.insertId, { department_id: b.department_id }, req.ip);
  res.status(201).json({
    token,
    user: { id: r.insertId, name: b.name, email, role: 'STUDENT', department_id: b.department_id },
  });
});

router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  const [rows] = await pool.query(
    'SELECT u.id, u.name, u.email, u.password_hash, u.department_id, u.is_active, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = ?',
    [email]
  );
  const u = rows[0];
  const valid = await bcrypt.compare(password, u?.password_hash || dummyHash);
  if (!valid || !u?.is_active) throw new HttpError(401, 'Invalid email or password');
  const token = jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1h' });
  await audit(pool, u.id, 'LOGIN', 'user', u.id, null, req.ip);
  res.json({ token, user: { id: u.id, name: u.name, email: u.email, role: u.role, department_id: u.department_id } });
});

router.get('/me', authenticate, (req, res) => {
  const { id, name, email, role, department_id } = req.user;
  res.json({ id, name, email, role, department_id });
});

module.exports = router;
