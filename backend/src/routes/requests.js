const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const { pool, withTx } = require('../config/db');
const { authenticate, ROLES } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { upload, uploadDir, verifyFile } = require('../middleware/upload');
const { HttpError } = require('../utils/errors');
const { audit } = require('../utils/helpers');
const engine = require('../services/workflowEngine');

router.use(authenticate);

const calendarDate = z.string().regex(/^[1-9]\d{3}-\d{2}-\d{2}$/).refine(v => {
  const time = Date.parse(v);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === v;
}, 'Use a valid calendar date');
const dateStr = calendarDate.nullable().optional();
const reqStr = (label) => z.string({ required_error: `${label} is required`, invalid_type_error: `${label} must be a string` }).trim().min(1, `${label} is required`);
const reqNum = (label) => z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : typeof v === 'string' ? Number(v) : v),
  z.number({ required_error: `${label} is required`, invalid_type_error: `${label} must be a number` }).finite(`${label} must be a number`).positive(`${label} must be greater than 0`)
);

const DETAILS_SCHEMAS = {
  OD: z.object({
    event_name: reqStr('event_name'),
    event_date: calendarDate,
    location: reqStr('location'),
    purpose: reqStr('purpose'),
    duration: reqStr('duration'),
  }),
  LEAVE: z.object({
    leave_type: z.enum(['Medical', 'Personal', 'Emergency', 'Other'], {
      errorMap: () => ({ message: 'leave_type must be Medical, Personal, Emergency, or Other' }),
    }),
    reason: reqStr('reason'),
  }),
  EVENT: z.object({
    event_name: reqStr('event_name'),
    event_date: calendarDate,
    venue: reqStr('venue'),
    organizing_department: reqStr('organizing_department'),
    expected_participants: reqNum('expected_participants').refine(Number.isSafeInteger, 'Use a whole number'),
    description: reqStr('description'),
    facilities_required: z.string().trim().nullable().optional(),
  }),
  FEE: z.object({
    fee_category: reqStr('fee_category'),
    consultation_reason: reqStr('consultation_reason'),
    description: reqStr('description'),
  }),
  GENERAL: z.object({
    sub_type: z.enum(['Bonafide', 'Course assistance', 'Academic permission', 'Other'], {
      errorMap: () => ({ message: 'sub_type must be Bonafide, Course assistance, Academic permission, or Other' }),
    }),
    description: reqStr('description'),
  }),
};

const bodySchema = z.object({
  request_type_id: z.number().int().positive(),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  description: z.string().max(2000).nullable().optional(),
  details: z.record(z.string(), z.any()).nullable().optional(),
  start_date: dateStr,
  end_date: dateStr,
}).strict();

const EDITABLE = ['DRAFT', 'RETURNED'];

/** Applies the request type's rules (dates & details required) and derives the number of days. */
async function normalise(b, conn = pool) {
  const [[type]] = await conn.query('SELECT * FROM request_types WHERE id = ?', [b.request_type_id]);
  if (!type) throw new HttpError(422, 'Unknown request type');
  if (!type.is_active) throw new HttpError(422, 'This request type is disabled');
  const out = { start_date: null, end_date: null, days: null, details: b.details || null, type };
  const detailsSchema = DETAILS_SCHEMAS[type.code];
  if (detailsSchema) {
    const parsed = detailsSchema.safeParse(b.details && typeof b.details === 'object' && !Array.isArray(b.details) ? b.details : {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({ field: `details.${i.path.join('.')}`, message: i.message }));
      throw new HttpError(422, issues[0] ? `${issues[0].field}: ${issues[0].message}` : 'Missing or invalid request details', issues);
    }
    out.details = parsed.data;
  }
  if (type.requires_dates) {
    if (!b.start_date || !b.end_date) throw new HttpError(422, 'start_date: Start and end dates are required for this request type');
    const s = new Date(b.start_date), e = new Date(b.end_date);
    if (e < s) throw new HttpError(422, 'end_date: End date cannot be before start date');
    out.start_date = b.start_date;
    out.end_date = b.end_date;
    out.days = Math.round((e - s) / 86400000) + 1;
  }
  return out;
}

async function getRequestOr404(id, conn = pool) {
  const [[r]] = await conn.query('SELECT * FROM requests WHERE id = ?' + (conn === pool ? '' : ' FOR UPDATE'), [id]);
  if (!r) throw new HttpError(404, 'Request not found');
  return r;
}

async function canView(user, r) {
  if (user.role === ROLES.ADMIN || r.requester_id === user.id) return true;
  if (user.role === ROLES.HOD) return user.department_id != null && r.department_id === user.department_id;
  if (user.role !== ROLES.FACULTY) return false;
  const [rows] = await pool.query(
    `(SELECT 1 FROM approval_instances WHERE request_id = ? AND status = 'PENDING' AND (assigned_user_id = ? OR (assigned_user_id IS NULL AND assigned_role_id = ? AND ? = ?)))
     UNION (SELECT 1 FROM approval_actions WHERE request_id = ? AND actor_id = ?) LIMIT 1`,
    [r.id, user.id, user.role_id, r.department_id, user.department_id, r.id, user.id]
  );
  return rows.length > 0;
}

const requireOwnerEditable = (user, r) => {
  if (r.requester_id !== user.id) throw new HttpError(403, 'Only the requester can modify this request');
  if (!EDITABLE.includes(r.status)) throw new HttpError(409, `A ${r.status.toLowerCase()} request can no longer be edited`);
};

router.get('/', async (req, res) => {
  const { status, type, q, mine } = req.query;
  for (const key of ['page', 'limit', 'type']) {
    if (req.query[key] !== undefined && !/^[1-9]\d{0,8}$/.test(req.query[key])) throw new HttpError(400, 'Invalid pagination or type');
  }
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Number(req.query.limit) || 10);
  const where = [];
  const params = [];
  if (mine === '1') { where.push('r.requester_id = ?'); params.push(req.user.id); }
  else if (req.user.role === ROLES.HOD && req.user.department_id != null) { where.push('r.department_id = ?'); params.push(req.user.department_id); }
  else if (req.user.role !== ROLES.ADMIN) { where.push('r.requester_id = ?'); params.push(req.user.id); }
  if (status) { where.push('r.status = ?'); params.push(status); }
  if (type) { where.push('r.request_type_id = ?'); params.push(Number(type)); }
  if (q) { where.push('(r.title LIKE ? OR r.request_no LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM requests r ${w}`, params);
  const [rows] = await pool.query(
    `SELECT r.id, r.request_no, r.title, r.days, r.status, r.current_step_order, r.created_at, r.submitted_at,
            r.department_id, rt.name AS type_name, rt.code AS type_code, rt.number_prefix, u.name AS requester_name
     FROM requests r JOIN request_types rt ON rt.id = r.request_type_id JOIN users u ON u.id = r.requester_id
     ${w} ORDER BY r.updated_at DESC, r.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );
  res.json({ data: rows, total, page, limit });
});

router.post('/', validate(bodySchema), async (req, res) => {
  const b = req.body;
  const n = await normalise(b);
  const id = await withTx(async (conn) => {
    // Serialize double submissions from the same account, including concurrent clicks.
    await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
    const [duplicates] = await conn.query(
      `SELECT id FROM requests WHERE requester_id = ? AND request_type_id = ?
       AND title = ? AND description <=> ? AND start_date <=> ? AND end_date <=> ?
       AND details <=> CAST(? AS JSON) AND status IN ('DRAFT','PENDING','RETURNED')
       AND created_at >= NOW() - INTERVAL 1 MINUTE LIMIT 1`,
      [req.user.id, b.request_type_id, b.title, b.description || null, n.start_date, n.end_date,
        n.details ? JSON.stringify(n.details) : null]
    );
    if (duplicates.length) throw new HttpError(409, 'This request was just created. Check your requests.');
    const [r] = await conn.query(
      'INSERT INTO requests (request_type_id, requester_id, department_id, title, description, details, start_date, end_date, days) VALUES (?,?,?,?,?,?,?,?,?)',
      [
        b.request_type_id, req.user.id, req.user.department_id || null,
        b.title, b.description || null, n.details ? JSON.stringify(n.details) : null,
        n.start_date, n.end_date, n.days,
      ]
    );
    const requestNo = `${n.type.number_prefix}${1000 + r.insertId}`;
    await conn.query('UPDATE requests SET request_no = ? WHERE id = ?', [requestNo, r.insertId]);
    await audit(conn, req.user.id, 'REQUEST_CREATED', 'request', r.insertId, { request_no: requestNo }, req.ip);
    return r.insertId;
  });
  res.status(201).json({ id });
});

router.get('/:id', async (req, res) => {
  const r = await getRequestOr404(req.params.id);
  if (!(await canView(req.user, r))) throw new HttpError(403, 'You do not have access to this request');
  const [[detail]] = await pool.query(
    `SELECT r.*, rt.name AS type_name, rt.code AS type_code, rt.requires_attachment, rt.number_prefix, rt.requires_dates,
            u.name AS requester_name, u.email AS requester_email, w.name AS workflow_name, v.version_no AS workflow_version
     FROM requests r JOIN request_types rt ON rt.id = r.request_type_id JOIN users u ON u.id = r.requester_id
     LEFT JOIN workflows w ON w.id = r.workflow_id LEFT JOIN workflow_versions v ON v.id = r.workflow_version_id WHERE r.id = ?`,
    [r.id]
  );
  const [instances] = await pool.query(
    `SELECT ai.*, au.name AS assigned_user_name, ro.name AS assigned_role_name, ab.name AS acted_by_name
     FROM approval_instances ai LEFT JOIN users au ON au.id = ai.assigned_user_id LEFT JOIN roles ro ON ro.id = ai.assigned_role_id
     LEFT JOIN users ab ON ab.id = ai.acted_by WHERE ai.request_id = ? ORDER BY ai.cycle_no, ai.step_order`,
    [r.id]
  );
  const [history] = await pool.query(
    `SELECT a.*, u.name AS actor_name, ai.step_name FROM approval_actions a LEFT JOIN users u ON u.id = a.actor_id
     LEFT JOIN approval_instances ai ON ai.id = a.approval_instance_id WHERE a.request_id = ? ORDER BY a.id`,
    [r.id]
  );
  const [attachments] = await pool.query('SELECT id, original_name, mime_type, size, created_at FROM request_attachments WHERE request_id = ?', [r.id]);
  const mine = r.requester_id === req.user.id;
  const actionable = instances.find((i) => i.status === 'PENDING' && i.cycle_no === r.current_cycle && engine.canAct(i, req.user) && !mine);
  res.json({
    ...detail, instances, history, attachments,
    permissions: {
      canEdit: mine && EDITABLE.includes(r.status),
      canSubmit: mine && EDITABLE.includes(r.status),
      canCancel: mine && ['DRAFT', 'PENDING', 'RETURNED'].includes(r.status),
      pendingInstanceId: actionable ? actionable.id : null,
    },
  });
});

router.put('/:id', validate(bodySchema), async (req, res) => {
  await withTx(async (conn) => {
    const r = await getRequestOr404(req.params.id, conn);
    requireOwnerEditable(req.user, r);
    const b = req.body;
    const n = await normalise(b, conn);
    await conn.query('UPDATE requests SET request_type_id=?, title=?, description=?, details=?, start_date=?, end_date=?, days=? WHERE id=?', [
      b.request_type_id, b.title, b.description || null, n.details ? JSON.stringify(n.details) : null, n.start_date, n.end_date, n.days, r.id,
    ]);
    await audit(conn, req.user.id, 'REQUEST_UPDATED', 'request', r.id, null, req.ip);
  });
  res.json({ message: 'Request updated' });
});

router.post('/:id/submit', async (req, res) => {
  const out = await withTx(async (conn) => {
    const r = await getRequestOr404(req.params.id, conn);
    if (r.requester_id !== req.user.id) throw new HttpError(403, 'Only the requester can submit this request');
    if (EDITABLE.includes(r.status)) {
      const [[type]] = await conn.query('SELECT code, requires_attachment FROM request_types WHERE id = ?', [r.request_type_id]);
      let details = r.details;
      if (typeof details === 'string') {
        try { details = JSON.parse(details); } catch { details = null; }
      }
      if (type?.requires_attachment || (type?.code === 'LEAVE' && details?.leave_type === 'Medical')) {
        const [[{ count }]] = await conn.query('SELECT COUNT(*) AS count FROM request_attachments WHERE request_id = ?', [r.id]);
        if (!count) throw new HttpError(422, 'This request needs a supporting document');
      }
    }
    return engine.submitRequest(conn, r.id, req.user, req.ip);
  });
  res.json(out);
});

router.post('/:id/cancel', async (req, res) => {
  const out = await withTx((conn) => engine.cancelRequest(conn, Number(req.params.id), req.user, req.ip));
  res.json(out);
});

router.post('/:id/attachments', upload.array('files', 5), async (req, res) => {
  const files = req.files || [];
  const cleanup = () => files.forEach((f) => fs.unlink(f.path, () => {}));
  try {
    for (const file of files) await verifyFile(file);
    await withTx(async (conn) => {
      const r = await getRequestOr404(req.params.id, conn);
      requireOwnerEditable(req.user, r);
      if (!files.length) throw new HttpError(422, 'Choose at least one file');
      for (const f of files) {
        await conn.query('INSERT INTO request_attachments (request_id, original_name, stored_name, mime_type, size, uploaded_by) VALUES (?,?,?,?,?,?)', [
          r.id, f.originalname, f.filename, f.mimetype, f.size, req.user.id,
        ]);
      }
      await audit(conn, req.user.id, 'ATTACHMENT_ADDED', 'request', r.id, { count: files.length }, req.ip);
    });
    res.status(201).json({ message: `${files.length} file(s) uploaded` });
  } catch (e) {
    cleanup();
    throw e;
  }
});

router.delete('/:id/attachments/:attId', async (req, res) => {
  const a = await withTx(async (conn) => {
    const r = await getRequestOr404(req.params.id, conn);
    requireOwnerEditable(req.user, r);
    const [[a]] = await conn.query('SELECT * FROM request_attachments WHERE id = ? AND request_id = ?', [req.params.attId, r.id]);
    if (!a) throw new HttpError(404, 'Attachment not found');
    await conn.query('DELETE FROM request_attachments WHERE id = ?', [a.id]);
    return a;
  });
  fs.unlink(path.join(uploadDir, a.stored_name), () => {});
  res.json({ message: 'Attachment removed' });
});

router.get('/:id/attachments/:attId/download', async (req, res) => {
  const r = await getRequestOr404(req.params.id);
  if (!(await canView(req.user, r))) throw new HttpError(403, 'You do not have access to this request');
  const [[a]] = await pool.query('SELECT * FROM request_attachments WHERE id = ? AND request_id = ?', [req.params.attId, r.id]);
  if (!a) throw new HttpError(404, 'Attachment not found');
  res.type('application/octet-stream');
  res.download(path.join(uploadDir, a.stored_name), a.original_name);
});

module.exports = router;
