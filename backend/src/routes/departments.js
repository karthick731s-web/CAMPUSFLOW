const router = require('express').Router();
const { z } = require('zod');
const { pool } = require('../config/db');
const { authenticate, authorize, ROLES } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { HttpError } = require('../utils/errors');
const { audit } = require('../utils/helpers');

router.use(authenticate);

const schema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,10}$/, 'Code: 2-10 letters, digits or underscore'),
  is_active: z.boolean().default(true),
});

router.get('/', async (req, res) => {
  const all = req.user.role === ROLES.ADMIN;
  const [rows] = await pool.query(`SELECT * FROM departments ${all ? '' : 'WHERE is_active = 1'} ORDER BY id`);
  res.json(rows);
});

router.post('/', authorize(ROLES.ADMIN), validate(schema), async (req, res) => {
  const b = req.body;
  const [r] = await pool.query(
    'INSERT INTO departments (name, code, is_active) VALUES (?,?,?)',
    [b.name, b.code, b.is_active]
  );
  await audit(pool, req.user.id, 'DEPARTMENT_CREATED', 'department', r.insertId, { code: b.code }, req.ip);
  res.status(201).json({ id: r.insertId });
});

router.put('/:id', authorize(ROLES.ADMIN), validate(schema), async (req, res) => {
  const b = req.body;
  const [r] = await pool.query(
    'UPDATE departments SET name=?, code=?, is_active=? WHERE id=?',
    [b.name, b.code, b.is_active, req.params.id]
  );
  if (!r.affectedRows) throw new HttpError(404, 'Department not found');
  await audit(pool, req.user.id, 'DEPARTMENT_UPDATED', 'department', Number(req.params.id), { code: b.code, is_active: b.is_active }, req.ip);
  res.json({ message: 'Department updated' });
});

module.exports = router;
