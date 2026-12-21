/**
 * End-to-end tests against a RUNNING API with the seeded database.
 *   1) npm run setup   2) npm start   3) npm run test:e2e
 * Set API_URL to test a deployed instance (default http://localhost:5000/api).
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const API = process.env.API_URL || 'http://localhost:5000/api';
const PASSWORD = process.env.DEMO_PASSWORD;
if (!PASSWORD || PASSWORD.length < 12 || process.env.NODE_ENV === 'production') throw new Error('Set a development-only DEMO_PASSWORD (12+ characters)');

async function call(method, path, token, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: PASSWORD })).data.token;
const typeId = async (t, code) => (await call('GET', '/request-types', t)).data.find((x) => x.code === code).id;
const pendingFor = async (t, requestId) => (await call('GET', '/approvals/pending', t)).data.find((p) => p.request_id === requestId);

test('trusted browser preflight, registration, login and student dashboard', async () => {
  const origin = 'https://campusflow-git-main-repo3.vercel.app';
  for (const site of [origin, 'https://untrusted.invalid']) {
    const response = await fetch(API + '/auth/login', { method: 'OPTIONS', headers: {
      Origin: site, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type',
    } });
    assert.equal(response.headers.get('access-control-allow-origin'), site === origin ? origin : null);
  }
  const departments = await call('GET', '/auth/departments');
  assert.equal(departments.status, 200);
  const id = Date.now();
  const form = { name: 'Test Student', email: 'student' + id + '@example.org',
    register_no: 'TEST' + id, department_id: departments.data[0].id, password: PASSWORD };
  assert.equal((await call('POST', '/auth/register', null, {})).status, 422);
  const created = await call('POST', '/auth/register', null, form);
  assert.equal(created.status, 201);
  assert.equal(created.data.user.role, 'STUDENT');
  assert.equal((await call('POST', '/auth/register', null, form)).status, 409);
  const result = await call('POST', '/auth/login', null, { email: form.email, password: PASSWORD });
  assert.equal(result.status, 200);
  assert.equal(result.data.user.password_hash, undefined);
  assert.equal((await call('GET', '/auth/me', result.data.token)).data.id, created.data.user.id);
  assert.equal((await call('GET', '/dashboard', result.data.token)).status, 200);
  assert.equal((await call('GET', '/missing-route')).status, 404);
});

async function newRequest(t, code, extra) {
  const details = {
    LEAVE: { leave_type: 'Personal', reason: 'Family event' },
    OD: { event_date: '2026-12-01', location: 'Hall', purpose: 'Contest', duration: '2 days' },
    GENERAL: { sub_type: 'Other', description: 'Sample request' },
    FEE: { fee_category: 'Merit', consultation_reason: 'Eligibility', description: 'Fee enquiry' },
  };
  extra = { ...extra, details: { ...details[code], ...extra?.details } };
  const r = await call('POST', '/requests', t, { request_type_id: await typeId(t, code), title: `E2E ${code} ${Date.now()}`, ...extra });
  assert.equal(r.status, 201);
  if (['OD','FEE'].includes(code)) {
    const url = '/requests/' + r.data.id;
    assert.equal((await call('POST', url + '/submit', t)).status, 422);
    const form = new FormData();
    form.append('files', new Blob(['Supporting document']), 'support.txt');
    const response = await fetch(API + url + '/attachments', { method: 'POST', body: form, headers: { Authorization: 'Bearer ' + t } });
    assert.equal(response.status, 201);
  }
  return r.data.id;
}

test('rejects invalid credentials and unauthenticated access', async () => {
  assert.equal((await call('GET', '/ready')).status, 200);
  assert.equal((await call('POST', '/auth/login', null, { email: 'admin@campusflow.edu', password: 'wrong' })).status, 401);
  assert.equal((await call('GET', '/requests')).status, 401);
});

test('role-based access: student cannot reach admin or approval APIs', async () => {
  const stu = await login('karthick@campusflow.edu');
  assert.equal((await call('GET', '/workflows', stu)).status, 403);
  assert.equal((await call('GET', '/users', stu)).status, 403);
  assert.equal((await call('GET', '/approvals/pending', stu)).status, 403);
});

test('fee workflow walks Class Advisor -> Accounts, in order', async () => {
  const stu = await login('karthick@campusflow.edu');
  const adv = await login('advisor.cse@campusflow.edu');
  const acc = await login('accounts@campusflow.edu');
  const id = await newRequest(stu, 'FEE', { details: { category: 'Merit' } });
  assert.equal((await call('POST', `/requests/${id}/submit`, stu)).status, 200);
  assert.equal(await pendingFor(acc, id), undefined, 'accounts must not see it before the class advisor approves');
  assert.equal((await call('POST', `/approvals/${(await pendingFor(adv, id)).instance_id}/action`, adv, { action: 'APPROVED' })).data.status, 'PENDING');
  assert.equal((await call('POST', `/approvals/${(await pendingFor(acc, id)).instance_id}/action`, acc, { action: 'APPROVED' })).data.status, 'APPROVED');
});

test('OD workflow walks Class Advisor -> HOD -> Admin, in order', async () => {
  const stu = await login('karthick@campusflow.edu');
  const adv = await login('advisor.cse@campusflow.edu');
  const hod = await login('hod.cse@campusflow.edu');
  const adm = await login('admin@campusflow.edu');
  const id = await newRequest(stu, 'OD', { start_date: '2026-12-01', end_date: '2026-12-02', details: { event_name: 'Hackathon' } });
  await call('POST', `/requests/${id}/submit`, stu);
  assert.equal(await pendingFor(hod, id), undefined, 'HOD must not see it before the class advisor approves');
  assert.equal((await call('POST', `/approvals/${(await pendingFor(adv, id)).instance_id}/action`, adv, { action: 'APPROVED' })).data.status, 'PENDING');
  assert.equal(await pendingFor(adm, id), undefined, 'Admin must not see it before the HOD approves');
  assert.equal((await call('POST', `/approvals/${(await pendingFor(hod, id)).instance_id}/action`, hod, { action: 'APPROVED' })).data.status, 'PENDING');
  assert.equal((await call('POST', `/approvals/${(await pendingFor(adm, id)).instance_id}/action`, adm, { action: 'APPROVED' })).data.status, 'APPROVED');
});

test('rejection stops the workflow; RETURNED restarts a new cycle', async () => {
  const stu = await login('karthick@campusflow.edu'), adv = await login('advisor.cse@campusflow.edu');
  const rej = await newRequest(stu, 'GENERAL', { details: { purpose: 'Test rejection' } });
  await call('POST', `/requests/${rej}/submit`, stu);
  const t1 = await pendingFor(adv, rej);
  assert.equal((await call('POST', `/approvals/${t1.instance_id}/action`, adv, { action: 'REJECTED' })).status, 422, 'comments are mandatory');
  assert.equal((await call('POST', `/approvals/${t1.instance_id}/action`, adv, { action: 'REJECTED', comments: 'Not permitted' })).data.status, 'REJECTED');

  const ret = await newRequest(stu, 'GENERAL', { details: { purpose: 'Test return' } });
  await call('POST', `/requests/${ret}/submit`, stu);
  const t2 = await pendingFor(adv, ret);
  await call('POST', `/approvals/${t2.instance_id}/action`, adv, { action: 'RETURNED', comments: 'Add supporting details' });
  assert.equal((await call('GET', `/requests/${ret}`, stu)).data.status, 'RETURNED');
  assert.equal((await call('POST', `/requests/${ret}/submit`, stu)).data.cycle, 2);
});

test('duplicate / concurrent approvals: exactly one succeeds', async () => {
  const stu = await login('karthick@campusflow.edu'), adv = await login('advisor.cse@campusflow.edu');
  const id = await newRequest(stu, 'LEAVE', { start_date: '2026-12-05', end_date: '2026-12-05' });
  await call('POST', `/requests/${id}/submit`, stu);
  const task = await pendingFor(adv, id);
  const results = await Promise.all(Array.from({ length: 5 }, () => call('POST', `/approvals/${task.instance_id}/action`, adv, { action: 'APPROVED' })));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 4);
});

test('approvers cannot act on tasks not assigned to them', async () => {
  const stu = await login('karthick@campusflow.edu'), adv = await login('advisor.cse@campusflow.edu'), acc = await login('accounts@campusflow.edu');
  const id = await newRequest(stu, 'LEAVE', { start_date: '2026-12-06', end_date: '2026-12-06' });
  await call('POST', `/requests/${id}/submit`, stu);
  const task = await pendingFor(adv, id);
  assert.equal((await call('POST', `/approvals/${task.instance_id}/action`, acc, { action: 'APPROVED' })).status, 403);
});

test('editing a workflow creates a new version and does not alter in-flight requests', async () => {
  const adm = await login('admin@campusflow.edu'), stu = await login('karthick@campusflow.edu');
  const id = await newRequest(stu, 'GENERAL');
  await call('POST', `/requests/${id}/submit`, stu);
  const before = (await call('GET', `/requests/${id}`, stu)).data;
  const wf = (await call('GET', '/workflows', adm)).data.find((w) => w.id === before.workflow_id);
  const adminRole = (await call('GET', '/users/roles', adm)).data.find((r) => r.name === 'ADMIN');
  const edit = await call('PUT', `/workflows/${wf.id}`, adm, {
    request_type_id: wf.request_type_id, name: wf.name, priority: wf.priority, is_active: true,
    conditions: [], steps: [{ name: 'Class Advisor', approver_type: 'CLASS_ADVISOR' }, { name: 'HOD', approver_type: 'HOD' }, { name: 'Admin', approver_type: 'ROLE', approver_role_id: adminRole.id }],
  });
  assert.equal(edit.status, 200);
  const after = (await call('GET', `/requests/${id}`, stu)).data;
  assert.equal(after.workflow_version, before.workflow_version, 'in-flight request keeps its pinned version');
  assert.equal(after.instances.length, before.instances.length);
  // restore the original two-step workflow so demo data stays tidy (creates one more version)
  await call('PUT', `/workflows/${wf.id}`, adm, {
    request_type_id: wf.request_type_id, name: wf.name, priority: wf.priority, is_active: true,
    conditions: [], steps: [
      { name: 'Class Advisor', approver_type: 'CLASS_ADVISOR', escalation_hours: 48 },
      { name: 'HOD', approver_type: 'HOD', escalation_hours: 48 },
    ],
  });
});

test('event validation, duplicate draft, private attachments and cancellation', async () => {
  const student = await login('karthick@campusflow.edu');
  const other = await login('student2@campusflow.edu');
  const accounts = await login('accounts@campusflow.edu');
  const body = {
    request_type_id: await typeId(student, 'EVENT'), title: 'Campus workshop',
    details: { event_name: 'Workshop', event_date: '2028-02-29', venue: 'Hall',
      organizing_department: 'CSE', expected_participants: 10, description: 'Workshop details' },
  };
  const create = data => call('POST', '/requests', student, data);
  assert.equal((await create({ ...body, details: { ...body.details, event_date: '2027-02-29' } })).status, 422);
  assert.equal((await create({ ...body, status: 'APPROVED' })).status, 422);
  const results = await Promise.all([create(body), create(body)]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const path = '/requests/' + results.find(r => r.status === 201).data.id;
  for (const token of [other, accounts]) assert.equal((await call('GET', path, token)).status, 403);
  assert.equal((await call('PUT', path, student, body)).status, 200);
  const upload = name => {
    const form = new FormData();
    form.append('files', new Blob(['Sample text']), name);
    return fetch(API + path + '/attachments', { method: 'POST', body: form, headers: { Authorization: 'Bearer ' + student } });
  };
  assert.equal((await upload('sample.pdf')).status, 422);
  assert.equal((await upload('sample.txt')).status, 201);
  const file = (await call('GET', path, student)).data.attachments[0];
  const url = path + '/attachments/' + file.id;
  assert.equal((await call('GET', url + '/download', other)).status, 403);
  assert.equal((await call('DELETE', url, student)).status, 200);
  assert.equal((await call('POST', path + '/submit', student)).status, 200);
  assert.equal((await call('POST', path + '/cancel', student)).status, 200);
  assert.equal((await call('POST', path + '/submit', student)).status, 409);
});

test('expired and invalid sessions and login throttling', async () => {
  const jwt = require('jsonwebtoken');
  const expired = jwt.sign({ id: 1 }, process.env.JWT_SECRET, { expiresIn: -10 });
  for (const token of [expired, 'invalid']) assert.equal((await call('GET', '/auth/me', token)).status, 401);
  let result;
  for (let i = 0; i < 11; i++) {
    result = await call('POST', '/auth/login', null, { email: 'test@example.org', password: 'invalid' });
    if (result.status === 429) break;
  }
  assert.equal(result.status, 429);
});
