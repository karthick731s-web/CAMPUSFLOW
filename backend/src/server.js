const app = require('./app');
const { pool, withTx } = require('./config/db');
const { escalateOverdue } = require('./services/workflowEngine');

const port = process.env.PORT || 5000;
const server = app.listen(port, process.env.BIND_HOST || '127.0.0.1', () => {
  console.log('API listening', port);
});

// SLA escalation job: moves overdue approvals to the configured escalation approver
const every = Number(process.env.ESCALATION_INTERVAL_SEC || 60) * 1000;
const timer = setInterval(async () => {
  try {
    const n = await escalateOverdue(pool, withTx);
    if (n) console.log(`[escalation] escalated ${n} overdue approval(s)`);
  } catch (e) {
    console.error('[escalation] failed:', e.name);
  }
}, every);

server.requestTimeout = 60000;
server.headersTimeout = 15000;
server.setTimeout(90000);
function shutdown() {
  clearInterval(timer);
  setTimeout(() => process.exit(1), 30000).unref();
  server.close(async () => { await pool.end(); });
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
