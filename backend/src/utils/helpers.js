// Small shared helpers: audit trail + in-app notifications
async function audit(conn, userId, action, entityType, entityId, details = null, ip = null) {
  await conn.query(
    'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?,?,?,?,?,?)',
    [userId || null, action, entityType, entityId || null, details ? JSON.stringify(details) : null, ip]
  );
}

async function notify(conn, userId, requestId, message) {
  if (!userId) return;
  await conn.query('INSERT INTO notifications (user_id, request_id, message) VALUES (?,?,?)', [userId, requestId || null, message]);
}

async function notifyRole(conn, roleId, requestId, message, excludeUserId = null) {
  const [users] = await conn.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id JOIN requests q ON q.id=?
     WHERE u.role_id=? AND u.is_active=1 AND u.id<>?
       AND (r.name='ADMIN' OR (r.name IN ('FACULTY','HOD') AND u.department_id=q.department_id))`,
    [requestId, roleId, excludeUserId || 0]);
  for (const u of users) await notify(conn, u.id, requestId, message);
}

module.exports = { audit, notify, notifyRole };
