/**
 * Approval flow verification script against the running API (http://localhost:5000/api).
 * Run with: node --test tests/flow.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const API = process.env.API_URL || 'http://localhost:5000/api';
const PASSWORD = process.env.DEMO_PASSWORD;
if (!PASSWORD || PASSWORD.length < 12 || process.env.NODE_ENV === 'production') throw new Error('Set a development-only DEMO_PASSWORD (12+ characters)');

const report = [];

async function call(method, path, token, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const login = async (email) => {
  const r = await call('POST', '/auth/login', null, { email, password: PASSWORD });
  assert.equal(r.status, 200, `Login failed for ${email}`);
  return r.data.token;
};

const pendingTask = async (tok, reqId) => {
  const r = await call('GET', '/approvals/pending', tok);
  assert.equal(r.status, 200);
  return r.data.find((t) => t.request_id === reqId);
};

let tokens = {};
let typesByCode = {};

test('setup: login users and load request types', async () => {
  tokens = {
    karthick: await login('karthick@campusflow.edu'),
    advisor: await login('advisor.cse@campusflow.edu'),
    hod: await login('hod.cse@campusflow.edu'),
    accounts: await login('accounts@campusflow.edu'),
    admin: await login('admin@campusflow.edu'),
  };
  const r = await call('GET', '/request-types', tokens.karthick);
  assert.equal(r.status, 200);
  typesByCode = Object.fromEntries(r.data.map((t) => [t.code, t]));
});

async function runChain(code, extraBody, chain) {
  const t = typesByCode[code];
  assert.ok(t, `Missing request type ${code}`);
  const createRes = await call('POST', '/requests', tokens.karthick, {
    request_type_id: t.id,
    title: `Flow test ${code} ${Date.now()}`,
    description: `Testing ${code} approval chain`,
    ...extraBody,
  });
  assert.equal(createRes.status, 201, `Create ${code} failed`);
  const reqId = createRes.data.id;

  const subRes = await call('POST', `/requests/${reqId}/submit`, tokens.karthick);
  assert.equal(subRes.status, 200, `Submit ${code} failed`);
  assert.equal(subRes.data.status, 'PENDING');

  for (let i = 0; i < chain.length; i++) {
    const [roleKey, expectedStepLabel] = chain[i];
    // Confirm the expected approver sees the task
    const task = await pendingTask(tokens[roleKey], reqId);
    assert.ok(task, `${code} step ${i + 1}: expected ${roleKey} (${expectedStepLabel}) to see pending task`);

    // Confirm subsequent approvers do NOT see the task yet
    for (let j = i + 1; j < chain.length; j++) {
      const [laterKey] = chain[j];
      if (laterKey === roleKey) continue;
      const premature = await pendingTask(tokens[laterKey], reqId);
      assert.equal(premature, undefined, `${code} step ${i + 1}: ${laterKey} must NOT see task before ${roleKey} approves`);
    }

    const actRes = await call('POST', `/approvals/${task.instance_id}/action`, tokens[roleKey], {
      action: 'APPROVED',
      comments: `Approved by ${roleKey}`,
    });
    assert.equal(actRes.status, 200);
    const expectedAfter = i === chain.length - 1 ? 'APPROVED' : 'PENDING';
    assert.equal(actRes.data.status, expectedAfter, `${code} step ${i + 1}: expected ${expectedAfter}, got ${actRes.data.status}`);
  }

  const detail = await call('GET', `/requests/${reqId}`, tokens.karthick);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.status, 'APPROVED');
  report.push({ name: `${code} chain (${chain.map(([, l]) => l).join(' -> ')})`, detail: `req #${reqId} (${detail.data.request_no}) -> APPROVED`, result: 'PASS' });
}

test('LEAVE: Advisor -> HOD', async () => {
  await runChain('LEAVE', { start_date: '2026-12-20', end_date: '2026-12-21', details: { leave_type: 'Personal', reason: 'Family function' } }, [
    ['advisor', 'Advisor'],
    ['hod', 'HOD'],
  ]);
});

test('OD: Advisor -> HOD -> Admin', async () => {
  await runChain('OD', {
    start_date: '2026-12-22', end_date: '2026-12-23',
    details: { event_name: 'Symposium', event_date: '2026-12-22', location: 'Anna University', purpose: 'Paper presentation', duration: '2 days' },
  }, [
    ['advisor', 'Advisor'],
    ['hod', 'HOD'],
    ['admin', 'Admin'],
  ]);
});

test('EVENT: Advisor -> HOD -> Admin', async () => {
  await runChain('EVENT', {
    details: {
      event_name: 'Tech Expo', event_date: '2026-12-28', venue: 'Main Auditorium',
      organizing_department: 'CSE', expected_participants: 150, description: 'Annual technical project expo',
    },
  }, [
    ['advisor', 'Advisor'],
    ['hod', 'HOD'],
    ['admin', 'Admin'],
  ]);
});

test('FEE: Advisor -> Accounts', async () => {
  await runChain('FEE', {
    details: { fee_category: 'Merit Concession', consultation_reason: 'Top 5% semester rank', description: 'Tuition fee waiver request' },
  }, [
    ['advisor', 'Advisor'],
    ['accounts', 'Accounts'],
  ]);
});

test('GENERAL: Advisor -> HOD', async () => {
  await runChain('GENERAL', {
    details: { sub_type: 'Academic permission', description: 'Evening lab access for final year project' },
  }, [
    ['advisor', 'Advisor'],
    ['hod', 'HOD'],
  ]);
});

test('Details schema validation on create/update and Medical leave attachment check on submit', async () => {
  const badOd = await call('POST', '/requests', tokens.karthick, {
    request_type_id: typesByCode.OD.id,
    title: 'Missing OD details',
    start_date: '2026-12-24',
    end_date: '2026-12-24',
    details: { event_name: 'Only name' },
  });
  assert.equal(badOd.status, 422);
  assert.match(badOd.data.message, /details\./);

  const medRes = await call('POST', '/requests', tokens.karthick, {
    request_type_id: typesByCode.LEAVE.id,
    title: 'Medical leave check',
    start_date: '2026-12-24',
    end_date: '2026-12-25',
    details: { leave_type: 'Medical', reason: 'High fever' },
  });
  assert.equal(medRes.status, 201);
  const medId = medRes.data.id;

  const badUpdate = await call('PUT', `/requests/${medId}`, tokens.karthick, {
    request_type_id: typesByCode.LEAVE.id,
    title: 'Medical leave check',
    start_date: '2026-12-24',
    end_date: '2026-12-25',
    details: { leave_type: 'Medical' },
  });
  assert.equal(badUpdate.status, 422);
  assert.match(badUpdate.data.message, /reason/i);

  const subNoDoc = await call('POST', `/requests/${medId}/submit`, tokens.karthick);
  assert.equal(subNoDoc.status, 422);
  assert.equal(subNoDoc.data.message, 'Medical leave needs a supporting document');

  const fd = new FormData();
  fd.append('files', new Blob(['Doctor certificate'], { type: 'text/plain' }), 'certificate.txt');
  const upRes = await fetch(`${API}/requests/${medId}/attachments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens.karthick}` },
    body: fd,
  });
  assert.equal(upRes.status, 201);

  const subWithDoc = await call('POST', `/requests/${medId}/submit`, tokens.karthick);
  assert.equal(subWithDoc.status, 200);
  assert.equal(subWithDoc.data.status, 'PENDING');
  report.push({ name: 'Details Zod + Medical leave attachment check', detail: `req #${medId} blocked without doc (422), submitted with doc (200)`, result: 'PASS' });
});

test('Reject stops the workflow and blocks further steps / resubmission', async () => {
  const createRes = await call('POST', '/requests', tokens.karthick, {
    request_type_id: typesByCode.OD.id,
    title: `Flow test REJECT ${Date.now()}`,
    start_date: '2026-12-24',
    end_date: '2026-12-25',
    details: { event_name: 'Workshop', event_date: '2026-12-24', location: 'PSG Tech', purpose: 'Attend workshop', duration: '2 days' },
  });
  assert.equal(createRes.status, 201);
  const reqId = createRes.data.id;

  await call('POST', `/requests/${reqId}/submit`, tokens.karthick);
  const advTask = await pendingTask(tokens.advisor, reqId);
  assert.ok(advTask);
  assert.equal((await call('POST', `/approvals/${advTask.instance_id}/action`, tokens.advisor, { action: 'APPROVED' })).data.status, 'PENDING');

  const hodTask = await pendingTask(tokens.hod, reqId);
  assert.ok(hodTask);
  const rejRes = await call('POST', `/approvals/${hodTask.instance_id}/action`, tokens.hod, {
    action: 'REJECTED',
    comments: 'Schedule conflicts with exam',
  });
  assert.equal(rejRes.status, 200);
  assert.equal(rejRes.data.status, 'REJECTED');

  assert.equal(await pendingTask(tokens.admin, reqId), undefined, 'Admin must not receive task after HOD rejects');

  const detail = await call('GET', `/requests/${reqId}`, tokens.karthick);
  assert.equal(detail.data.status, 'REJECTED');
  const step3 = detail.data.instances.find((i) => i.step_order === 3);
  assert.equal(step3.status, 'CANCELLED');

  const resub = await call('POST', `/requests/${reqId}/submit`, tokens.karthick);
  assert.equal(resub.status, 409, 'Rejected request cannot be resubmitted');

  report.push({ name: 'Reject stops the flow', detail: `req #${reqId} REJECTED at HOD, Admin step CANCELLED, resubmit=${resub.status}`, result: 'PASS' });
});

test('Return then edit & resubmit starts a new cycle and reaches APPROVED', async () => {
  const createRes = await call('POST', '/requests', tokens.karthick, {
    request_type_id: typesByCode.GENERAL.id,
    title: `Flow test RETURN ${Date.now()}`,
    details: { sub_type: 'Bonafide', description: 'Initial draft' },
  });
  assert.equal(createRes.status, 201);
  const reqId = createRes.data.id;

  const s1 = await call('POST', `/requests/${reqId}/submit`, tokens.karthick);
  assert.equal(s1.data.cycle, 1);

  const adv1 = await pendingTask(tokens.advisor, reqId);
  await call('POST', `/approvals/${adv1.instance_id}/action`, tokens.advisor, { action: 'APPROVED' });

  const hod1 = await pendingTask(tokens.hod, reqId);
  const retRes = await call('POST', `/approvals/${hod1.instance_id}/action`, tokens.hod, {
    action: 'RETURNED',
    comments: 'Please clarify purpose',
  });
  assert.equal(retRes.status, 200);
  assert.equal(retRes.data.status, 'RETURNED');

  const editRes = await call('PUT', `/requests/${reqId}`, tokens.karthick, {
    request_type_id: typesByCode.GENERAL.id,
    title: `Flow test RETURNED & FIXED ${Date.now()}`,
    details: { sub_type: 'Bonafide', description: 'Clarified purpose for passport' },
  });
  assert.equal(editRes.status, 200);

  const s2 = await call('POST', `/requests/${reqId}/submit`, tokens.karthick);
  assert.equal(s2.status, 200);
  assert.equal(s2.data.cycle, 2);
  assert.equal(s2.data.status, 'PENDING');

  assert.equal(await pendingTask(tokens.hod, reqId), undefined, 'HOD must not see cycle 2 task before advisor approves');
  const adv2 = await pendingTask(tokens.advisor, reqId);
  assert.ok(adv2);
  assert.equal((await call('POST', `/approvals/${adv2.instance_id}/action`, tokens.advisor, { action: 'APPROVED' })).data.status, 'PENDING');

  const hod2 = await pendingTask(tokens.hod, reqId);
  assert.ok(hod2);
  assert.equal((await call('POST', `/approvals/${hod2.instance_id}/action`, tokens.hod, { action: 'APPROVED' })).data.status, 'APPROVED');

  const detail = await call('GET', `/requests/${reqId}`, tokens.karthick);
  assert.equal(detail.data.status, 'APPROVED');
  assert.equal(detail.data.current_cycle, 2);

  report.push({ name: 'Return -> edit -> resubmit starts new cycle', detail: `req #${reqId} cycle 1 RETURNED -> cycle 2 APPROVED`, result: 'PASS' });
});

test.after(() => {
  console.log('\n--- APPROVAL FLOW TEST SUMMARY ---');
  for (const r of report) {
    console.log(`[${r.result}] ${r.name} | ${r.detail}`);
  }
});
