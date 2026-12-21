const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { pool } = require('../config/db');
const { authenticate, authorize, ROLES } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { HttpError } = require('../utils/errors');
const { audit } = require('../utils/helpers');

router.use(authenticate, authorize(ROLES.ADMIN));

const base = {
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email'),
  role_id: z.number().int(),
  department_id: z.number().int().nullable().optional(),
  class_advisor_id: z.number().int().nullable().optional(),
  register_no: z.string().trim().max(30).nullable().optional(),
  year: z.number().int().min(1).max(4).nullable().optional(),
  section: z.string().trim().max(5).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  designation: z.string().max(100).nullable().optional(),
};
const createSchema = z.object({ ...base, password: z.string().min(8).refine(v => Buffer.byteLength(v) <= 72, 'Password exceeds 72 bytes') });
const updateSchema = z.object({ ...base, is_active: z.boolean().optional(), password: z.string().min(8).refine(v => Buffer.byteLength(v) <= 72, 'Password exceeds 72 bytes').optional().or(z.literal('')) });

router.get('/roles', async (req, res) => {
  const [rows] = await pool.query('SELECT id, name FROM roles ORDER BY id');
  res.json(rows);
});

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.designation, u.is_active, u.role_id, r.name AS role,
            u.department_id, d.name AS department_name, d.code AS department_code,
            u.class_advisor_id, ca.name AS class_advisor_name,
            u.register_no, u.year, u.section, u.phone, u.created_at
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN departments d ON d.id = u.department_id
     LEFT JOIN users ca ON ca.id = u.class_advisor_id
     ORDER BY u.id`
  );
  res.json(rows);
});

router.post('/', validate(createSchema), async (req, res) => {
  const b = req.body;
  const hash = await bcrypt.hash(b.password, 10);
  const [r] = await pool.query(
    'INSERT INTO users (name, email, password_hash, role_id, department_id, class_advisor_id, register_no, year, section, phone, designation) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [
      b.name, b.email.toLowerCase(), hash, b.role_id,
      b.department_id || null, b.class_advisor_id || null,
      b.register_no || null, b.year || null, b.section || null, b.phone || null, b.designation || null,
    ]
  );
  await audit(pool, req.user.id, 'USER_CREATED', 'user', r.insertId, { email: b.email, role_id: b.role_id }, req.ip);
  res.status(201).json({ id: r.insertId });
});

router.put('/:id', validate(updateSchema), async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body;
  if (b.class_advisor_id === id) throw new HttpError(422, 'A user cannot be their own class advisor');
  if (id === req.user.id && b.is_active === false) throw new HttpError(422, 'You cannot deactivate your own account');
  const [r] = await pool.query(
    'UPDATE users SET name=?, email=?, role_id=?, department_id=?, class_advisor_id=?, register_no=?, year=?, section=?, phone=?, designation=?, is_active=COALESCE(?, is_active) WHERE id=?',
    [
      b.name, b.email.toLowerCase(), b.role_id,
      b.department_id || null, b.class_advisor_id || null,
      b.register_no || null, b.year || null, b.section || null, b.phone || null, b.designation || null,
      b.is_active === undefined ? null : b.is_active ? 1 : 0, id,
    ]
  );
  if (!r.affectedRows) throw new HttpError(404, 'User not found');
  if (b.password) await pool.query('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(b.password, 10), id]);
  await audit(pool, req.user.id, 'USER_UPDATED', 'user', id, { role_id: b.role_id, is_active: b.is_active }, req.ip);
  res.json({ message: 'User updated' });
});

module.exports = router;
