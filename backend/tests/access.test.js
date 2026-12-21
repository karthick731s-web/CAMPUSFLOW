/**
 * Access-control test suite against the running API (http://localhost:5000/api).
 * Run with: node --test tests/access.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const API = process.env.API_URL || 'http://localhost:5000/api';
const PASSWORD = process.env.DEMO_PASSWORD;
if (!PASSWORD || PASSWORD.length < 12 || process.env.NODE_ENV === 'production') throw new Error('Set a development-only DEMO_PASSWORD (12+ characters)');

const results = [];
const leakedPasswordHashEndpoints = [];

async function call(method, path, token, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (text.includes('password_hash')) {
    leakedPasswordHashEndpoints.push(`${method} ${path} (${res.status})`);
  }
  let data = {};
  try { data = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, data, raw: text };
}

function record(name, actualStatus, expected) {
  const ok = Array.isArray(expected) ? expected.includes(actualStatus) : actualStatus === expected;
  results.push({ name, expected: Array.isArray(expected) ? expected.join(' or ') : expected, actual: actualStatus, result: ok ? 'PASS' : 'FAIL' });
  return ok;
}

const login = async (email, password = PASSWORD) => call('POST', '/auth/login', null, { email, password });

let tokens = {};
let karthickPendingReq = null;
let karthickDraftReq = null;
let hodPendingInstanceId = null;
let firstWorkflowId = null;

test('setup: login seeded CampusFlow accounts and inspect fixture IDs', async () => {
  for (const [key, email] of [
    ['admin', 'admin@campusflow.edu'],
    ['hod', 'hod.cse@campusflow.edu'],
    ['advisor', 'advisor.cse@campusflow.edu'],
    ['karthick', 'karthick@campusflow.edu'],
    ['student2', 'student2@campusflow.edu'],
  ]) {
    const r = await login(email);
    assert.equal(r.status, 200, `Login failed for ${email}: ${r.raw}`);
    tokens[key] = r.data.token;
  }

  const reqs = await call('GET', '/requests?limit=50', tokens.karthick);
  assert.equal(reqs.status, 200);
  karthickDraftReq = reqs.data.data.find((r) => r.status === 'DRAFT');
  assert.ok(karthickDraftReq, 'Expected a DRAFT request for karthick');

  const hodPending = await call('GET', '/approvals/pending', tokens.hod);
  assert.equal(hodPending.status, 200);
  const karthickPendingIds = new Set(reqs.data.data.filter((r) => r.status === 'PENDING').map((r) => r.id));
  const hodTask = hodPending.data.find((t) => karthickPendingIds.has(t.request_id));
  assert.ok(hodTask, 'Expected HOD to have a pending task on one of karthick requests');
  karthickPendingReq = reqs.data.data.find((r) => r.id === hodTask.request_id);
  hodPendingInstanceId = hodTask.instance_id;

  const wfs = await call('GET', '/workflows', tokens.admin);
  assert.equal(wfs.status, 200);
  firstWorkflowId = wfs.data[0]?.id;
  assert.ok(firstWorkflowId, 'Expected at least one seeded workflow');
});

test('1. Unauthenticated requests return 401', async () => {
  for (const path of ['/requests', '/users', '/workflows']) {
    const r = await call('GET', path);
    const ok = record(`No token on GET ${path}`, r.status, 401);
    assert.ok(ok, `GET ${path} expected 401, got ${r.status}`);
  }
});

test('2. Fake token returns 401', async () => {
  const fake = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MX0.invalidsignature';
  for (const path of ['/requests', '/auth/me']) {
    const r = await call('GET', path, fake);
    const ok = record(`Fake token on GET ${path}`, r.status, 401);
    assert.ok(ok, `GET ${path} with fake token expected 401, got ${r.status}`);
  }
});

test('3. Wrong password returns 401', async () => {
  const r = await login('admin@campusflow.edu', 'WrongPassword!123');
  const ok = record('Wrong password on POST /auth/login', r.status, 401);
  assert.ok(ok, `Expected 401, got ${r.status}`);
});

test('4. Student (karthick) gets 403 on admin and approval endpoints', async () => {
  const checks = [
    ['GET', '/users'],
    ['GET', '/workflows'],
    ['POST', '/request-types', { name: 'Hack Type', code: 'HACK', number_prefix: 'HK' }],
    ['PUT', '/request-types/1', { name: 'Hack Type', code: 'OD', number_prefix: 'OD' }],
    ['GET', '/reports/approval-history'],
    ['GET', '/reports/audit-logs'],
    ['POST', `/approvals/${hodPendingInstanceId}/action`, { action: 'APPROVED' }],
  ];
  for (const [method, path, body] of checks) {
    const r = await call(method, path, tokens.karthick, body);
    const ok = record(`Student (karthick) ${method} ${path}`, r.status, 403);
    assert.ok(ok, `${method} ${path} expected 403, got ${r.status}`);
  }
});

test('5. Advisor and HOD get 403 on /users and workflow edit', async () => {
  for (const [label, tok] of [['Advisor', tokens.advisor], ['HOD', tokens.hod]]) {
    const rUsersGet = await call('GET', '/users', tok);
    assert.ok(record(`${label} GET /users`, rUsersGet.status, 403), `${label} GET /users expected 403, got ${rUsersGet.status}`);

    const rUsersPost = await call('POST', '/users', tok, { name: 'Test', email: 'test@campusflow.edu', password: PASSWORD, role_id: 1 });
    assert.ok(record(`${label} POST /users`, rUsersPost.status, 403), `${label} POST /users expected 403, got ${rUsersPost.status}`);

    const rWfPut = await call('PUT', `/workflows/${firstWorkflowId}`, tok, {
      request_type_id: 1, name: 'Tampered', steps: [{ name: 'Step', approver_type: 'HOD' }],
    });
    assert.ok(record(`${label} PUT /workflows/${firstWorkflowId}`, rWfPut.status, 403), `${label} PUT /workflows expected 403, got ${rWfPut.status}`);
  }
});

test('6. Admin gets 200 on /users and /workflows', async () => {
  const rUsers = await call('GET', '/users', tokens.admin);
  assert.ok(record('Admin GET /users', rUsers.status, 200), `Expected 200, got ${rUsers.status}`);

  const rWfs = await call('GET', '/workflows', tokens.admin);
  assert.ok(record('Admin GET /workflows', rWfs.status, 200), `Expected 200, got ${rWfs.status}`);
});

test('7. student2 cannot read, edit, or cancel karthick requests (403 or 404)', async () => {
  const rRead = await call('GET', `/requests/${karthickPendingReq.id}`, tokens.student2);
  assert.ok(record(`student2 GET /requests/${karthickPendingReq.id} (karthick)`, rRead.status, [403, 404]), `Expected 403/404, got ${rRead.status}`);

  const rEdit = await call('PUT', `/requests/${karthickDraftReq.id}`, tokens.student2, {
    request_type_id: karthickDraftReq.request_type_id || 3,
    title: 'Tampered title',
  });
  assert.ok(record(`student2 PUT /requests/${karthickDraftReq.id} (karthick)`, rEdit.status, [403, 404]), `Expected 403/404, got ${rEdit.status}`);

  const rCancel = await call('POST', `/requests/${karthickPendingReq.id}/cancel`, tokens.student2);
  assert.ok(record(`student2 POST /requests/${karthickPendingReq.id}/cancel (karthick)`, rCancel.status, [403, 404]), `Expected 403/404, got ${rCancel.status}`);
});

test('8. karthick cannot approve his own request (403)', async () => {
  const r = await call('POST', `/approvals/${hodPendingInstanceId}/action`, tokens.karthick, { action: 'APPROVED' });
  const ok = record(`karthick POST /approvals/${hodPendingInstanceId}/action (own request)`, r.status, 403);
  assert.ok(ok, `Expected 403, got ${r.status}`);
});

test('9. Advisor cannot act on a task assigned to the HOD (403)', async () => {
  const r = await call('POST', `/approvals/${hodPendingInstanceId}/action`, tokens.advisor, { action: 'APPROVED' });
  const ok = record(`Advisor POST /approvals/${hodPendingInstanceId}/action (HOD task)`, r.status, 403);
  assert.ok(ok, `Expected 403, got ${r.status}`);
});

test('10. No API response contains password_hash', async () => {
  // Sweep remaining read endpoints across roles to verify none leak password_hash
  const extraCalls = [
    ['GET', '/auth/me', tokens.admin],
    ['GET', '/dashboard', tokens.admin],
    ['GET', '/dashboard', tokens.karthick],
    ['GET', '/users/roles', tokens.admin],
    ['GET', '/request-types', tokens.karthick],
    ['GET', '/requests', tokens.admin],
    ['GET', `/requests/${karthickPendingReq.id}`, tokens.karthick],
    ['GET', '/approvals/history', tokens.advisor],
    ['GET', '/reports/approval-history', tokens.admin],
    ['GET', '/reports/audit-logs', tokens.admin],
    ['GET', '/notifications', tokens.karthick],
  ];
  for (const [method, path, tok] of extraCalls) {
    await call(method, path, tok);
  }
  const ok = leakedPasswordHashEndpoints.length === 0;
  results.push({
    name: 'No API response contains password_hash',
    expected: '0 occurrences',
    actual: ok ? '0 occurrences' : leakedPasswordHashEndpoints.join(', '),
    result: ok ? 'PASS' : 'FAIL',
  });
  assert.equal(leakedPasswordHashEndpoints.length, 0, `Leaked password_hash in: ${leakedPasswordHashEndpoints.join(', ')}`);
});

test('11. Department scoping: hod.cse sees only CSE; blocked from ECE; Admin sees all', async () => {
  const hodMe = (await call('GET', '/auth/me', tokens.hod)).data;
  assert.ok(hodMe.department_id, 'Expected hod.cse to have a department_id');
  const cseDeptId = hodMe.department_id;
  const eceDeptId = cseDeptId === 1 ? 2 : 1;

  // Ensure an ECE student exists (idempotent across test runs)
  const usersRes = await call('GET', '/users', tokens.admin);
  assert.equal(usersRes.status, 200);
  let eceStudent = usersRes.data.find((u) => u.email === 'ece.student@campusflow.edu');
  if (!eceStudent) {
    const rolesRes = await call('GET', '/users/roles', tokens.admin);
    const studentRole = rolesRes.data.find((r) => r.name === 'STUDENT');
    const createStu = await call('POST', '/users', tokens.admin, {
      name: 'ECE Student',
      email: 'ece.student@campusflow.edu',
      password: PASSWORD,
      role_id: studentRole.id,
      department_id: eceDeptId,
      register_no: `21EC${Date.now().toString().slice(-4)}`,
      year: 3,
      section: 'A',
    });
    assert.equal(createStu.status, 201, `Create ECE student failed: ${createStu.raw}`);
  }
  const eceToken = (await login('ece.student@campusflow.edu')).data.token;
  assert.ok(eceToken, 'Expected ece.student login token');

  const typesRes = await call('GET', '/request-types', eceToken);
  const generalType = typesRes.data.find((t) => t.code === 'GENERAL');
  assert.ok(generalType);

  const hodDashBefore = await call('GET', '/dashboard', tokens.hod);
  const adminDashBefore = await call('GET', '/dashboard', tokens.admin);

  const created = await call('POST', '/requests', eceToken, {
    request_type_id: generalType.id,
    title: `ECE Dept Scoping Test ${Date.now()}`,
    description: 'Should be invisible to CSE HOD',
    details: { sub_type: 'Other', description: 'Test' },
  });
  assert.equal(created.status, 201);
  const eceReqId = created.data.id;
  const sub = await call('POST', `/requests/${eceReqId}/submit`, eceToken);
  assert.equal(sub.status, 200);

  const eceDetailAdmin = await call('GET', `/requests/${eceReqId}`, tokens.admin);
  assert.equal(eceDetailAdmin.status, 200);
  assert.equal(eceDetailAdmin.data.department_id, eceDeptId);
  const ecePendingInst = eceDetailAdmin.data.instances.find((i) => i.status === 'PENDING');
  assert.ok(ecePendingInst, 'Expected a pending approval instance on ECE request');

  // 1) hod.cse GET /requests lists CSE requests only
  const hodReqs = await call('GET', '/requests?limit=100', tokens.hod);
  const hodHasAllCse = hodReqs.status === 200 && hodReqs.data.data.length > 0 && hodReqs.data.data.every((r) => r.department_id === cseDeptId);
  const hodHidesEce = !hodReqs.data.data.some((r) => r.id === eceReqId);
  const hodSeesKarthick = hodReqs.data.data.some((r) => r.id === karthickPendingReq.id);
  record('hod.cse GET /requests lists only CSE requests', hodHasAllCse && hodHidesEce && hodSeesKarthick ? 200 : 500, 200);
  assert.ok(hodHasAllCse && hodHidesEce && hodSeesKarthick, 'hod.cse GET /requests must return only CSE requests including Karthick');

  // 2) hod.cse GET /dashboard stats cover CSE only (not 0, and unchanged by ECE request)
  const hodDashAfter = await call('GET', '/dashboard', tokens.hod);
  const hodDashScoped = hodDashAfter.status === 200
    && hodDashAfter.data.stats.total > 0
    && hodDashAfter.data.stats.total === hodDashBefore.data.stats.total;
  record('hod.cse GET /dashboard scoped to CSE', hodDashScoped ? 200 : 500, 200);
  assert.ok(hodDashScoped, `hod.cse dashboard total before=${hodDashBefore.data.stats.total}, after=${hodDashAfter.data.stats.total}`);

  // 3) Admin GET /requests & GET /dashboard see all (CSE + new ECE)
  const adminReqs = await call('GET', '/requests?limit=100', tokens.admin);
  const adminDashAfter = await call('GET', '/dashboard', tokens.admin);
  const adminSeesAll = adminReqs.status === 200
    && adminReqs.data.data.some((r) => r.id === eceReqId)
    && adminReqs.data.data.some((r) => r.id === karthickPendingReq.id)
    && adminDashAfter.data.stats.total === adminDashBefore.data.stats.total + 1;
  record('Admin GET /requests and /dashboard see all departments', adminSeesAll ? 200 : 500, 200);
  assert.ok(adminSeesAll, 'Admin must see requests from all departments');

  // 4) hod.cse cannot open ECE request (403)
  const hodOpenEce = await call('GET', `/requests/${eceReqId}`, tokens.hod);
  assert.ok(record(`hod.cse GET /requests/${eceReqId} (ECE)`, hodOpenEce.status, 403), `Expected 403, got ${hodOpenEce.status}`);

  // 5) hod.cse cannot act on ECE request (403)
  const hodActEce = await call('POST', `/approvals/${ecePendingInst.id}/action`, tokens.hod, { action: 'APPROVED' });
  assert.ok(record(`hod.cse POST /approvals/${ecePendingInst.id}/action (ECE)`, hodActEce.status, 403), `Expected 403, got ${hodActEce.status}`);
});

test.after(() => {
  console.log('\n--- ACCESS CONTROL TEST SUMMARY ---');
  for (const r of results) {
    console.log(`[${r.result}] ${r.name} | expected=${r.expected} | actual=${r.actual}`);
  }
});
