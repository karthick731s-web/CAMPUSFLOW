require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, withTx } = require('../src/config/db');
const { createWorkflow } = require('../src/services/workflowConfig');
const engine = require('../src/services/workflowEngine');

const PASSWORD = process.env.DEMO_PASSWORD;
if (!PASSWORD || PASSWORD.length < 12 || process.env.NODE_ENV === 'production') throw new Error('Set a development-only DEMO_PASSWORD (12+ characters)');

(async () => {
  const [[{ c }]] = await pool.query('SELECT COUNT(*) AS c FROM roles');
  if (c > 0) { console.log('Database already seeded - skipping.'); return pool.end(); }

  await withTx(async (conn) => {
    for (const r of ['STUDENT', 'FACULTY', 'HOD', 'ADMIN']) await conn.query('INSERT INTO roles (name) VALUES (?)', [r]);
    const [roles] = await conn.query('SELECT id, name FROM roles');
    const role = Object.fromEntries(roles.map((r) => [r.name, r.id]));

    const addDept = async (name, code) =>
      (await conn.query('INSERT INTO departments (name, code) VALUES (?,?)', [name, code]))[0].insertId;
    const cse = await addDept('Computer Science & Engineering', 'CSE');
    await addDept('Electronics & Communication Engineering', 'ECE');

    const hash = await bcrypt.hash(PASSWORD, 10);
    const addUser = async (name, email, roleName, departmentId, designation, opts = {}) =>
      (await conn.query(
        'INSERT INTO users (name, email, password_hash, role_id, department_id, class_advisor_id, register_no, year, section, phone, designation) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [
          name, email, hash, role[roleName], departmentId || null,
          opts.advisorId || null, opts.registerNo || null, opts.year || null, opts.section || null, opts.phone || null, designation || null,
        ]
      ))[0].insertId;

    const admin = await addUser('Dr. Rajesh Kumar', 'admin@campusflow.edu', 'ADMIN', null, 'Principal / System Admin', { phone: '9840010001' });
    const hodCse = await addUser('Dr. Meenakshi S', 'hod.cse@campusflow.edu', 'HOD', cse, 'HOD - CSE', { phone: '9840010002' });
    const advisorCse = await addUser('Prof. Arjun Nair', 'advisor.cse@campusflow.edu', 'FACULTY', cse, 'Assistant Professor & Class Advisor', { phone: '9840010003' });
    const accounts = await addUser('Farhan Ali', 'accounts@campusflow.edu', 'FACULTY', null, 'Accounts Officer', { phone: '9840010004' });
    const karthick = await addUser('Karthick S', 'karthick@campusflow.edu', 'STUDENT', cse, 'B.Tech CSE', {
      advisorId: advisorCse, registerNo: '21CS101', year: 3, section: 'A', phone: '9840020001',
    });
    const student2 = await addUser('Ananya R', 'student2@campusflow.edu', 'STUDENT', cse, 'B.Tech CSE', {
      advisorId: advisorCse, registerNo: '21CS102', year: 3, section: 'A', phone: '9840020002',
    });

    const addType = async (name, code, prefix, desc, dates, attachment = 0) =>
      (await conn.query(
        'INSERT INTO request_types (name, code, number_prefix, description, requires_dates, requires_attachment) VALUES (?,?,?,?,?,?)',
        [name, code, prefix, desc, dates, attachment]
      ))[0].insertId;

    const od = await addType('On Duty Request', 'OD', 'OD', 'Academic, hackathon or symposium on-duty permission', 1, 1);
    const leave = await addType('Leave Request', 'LEAVE', 'LR', 'Casual, medical or personal leave', 1, 0);
    const event = await addType('Event Participation', 'EVENT', 'EP', 'Technical fest, workshop or seminar participation', 0, 0);
    const fee = await addType('Fee Concession / Bonafide', 'FEE', 'FC', 'Fee concession, scholarship or bonafide certificate', 0, 1);
    const general = await addType('General Request', 'GENERAL', 'GR', 'Hostel, lab, library or general permission', 0, 0);

    const CA = { name: 'Class Advisor', approver_type: 'CLASS_ADVISOR', escalation_hours: 48 };
    const HOD = { name: 'HOD', approver_type: 'HOD', escalation_hours: 48 };
    const ADM = { name: 'Admin', approver_type: 'ROLE', approver_role_id: role['ADMIN'] };
    const ACC = { name: 'Accounts', approver_type: 'USER', approver_user_id: accounts, escalation_hours: 48 };
    const wf = (request_type_id, name, priority, conditions, steps) =>
      createWorkflow(conn, { request_type_id, name, priority, conditions, steps }, admin);

    await wf(leave, 'Leave Approval', 10, [], [CA, HOD]);
    await wf(od, 'On-Duty Approval', 10, [], [CA, HOD, ADM]);
    await wf(event, 'Event Participation Approval', 10, [], [CA, HOD, ADM]);
    await wf(fee, 'Fee Concession Approval', 10, [], [CA, ACC]);
    await wf(general, 'General Request Approval', 10, [], [CA, HOD]);

    // ---- demo requests so the dashboards are not empty ----
    const asUser = (id, name, roleName, department_id = null) => ({ id, name, role: roleName, role_id: role[roleName], department_id });
    const hod = asUser(hodCse, 'Dr. Meenakshi S', 'HOD', cse);
    const adv = asUser(advisorCse, 'Prof. Arjun Nair', 'FACULTY', cse);
    const acc = asUser(accounts, 'Farhan Ali', 'FACULTY', null);
    const s1 = asUser(karthick, 'Karthick S', 'STUDENT', cse);
    const s2 = asUser(student2, 'Ananya R', 'STUDENT', cse);

    const mk = async (u, typeId, prefix, title, f = {}) => {
      const [r] = await conn.query(
        'INSERT INTO requests (request_type_id, requester_id, department_id, title, description, details, start_date, end_date, days, created_at) VALUES (?,?,?,?,?,?,?,?,?, DATE_SUB(NOW(), INTERVAL ? DAY))',
        [typeId, u.id, u.department_id, title, f.description || null, f.details ? JSON.stringify(f.details) : null, f.start || null, f.end || null, f.days || null, f.ago || 0]
      );
      await conn.query('UPDATE requests SET request_no = ? WHERE id = ?', [`${prefix}${1000 + r.insertId}`, r.insertId]);
      return r.insertId;
    };
    const pending = async (id) => (await conn.query("SELECT id FROM approval_instances WHERE request_id=? AND status='PENDING'", [id]))[0][0].id;

    // 1. PENDING at HOD: Medical Leave by Karthick S
    const r1 = await mk(s1, leave, 'LR', 'Medical Leave', {
      start: '2026-12-18', end: '2026-12-20', days: 3,
      description: 'Down with viral fever; doctor advised three days of rest.',
      details: { leave_type: 'Medical Leave', medical_certificate: 'Attached' },
      ago: 3,
    });
    await engine.submitRequest(conn, r1, s1);
    await engine.act(conn, await pending(r1), adv, 'APPROVED', 'Verified with parent, forwarding to HOD');

    // 2. APPROVED: Fee Concession by Karthick S (Class Advisor -> Accounts)
    const r2 = await mk(s1, fee, 'FC', 'Merit Scholarship Fee Concession', {
      description: 'Requesting semester fee concession under merit scholarship.',
      details: { academic_year: '2026-27', category: 'Merit Scholarship', semester: 'VI' },
      ago: 10,
    });
    await engine.submitRequest(conn, r2, s1);
    await engine.act(conn, await pending(r2), adv, 'APPROVED', 'CGPA 9.1 verified');
    await engine.act(conn, await pending(r2), acc, 'APPROVED', 'Scholarship concession applied');

    // 3. RETURNED: OD request by Karthick S
    const r3 = await mk(s1, od, 'OD', 'IEEE AI Workshop On-Duty', {
      start: '2026-12-22', end: '2026-12-23', days: 2,
      description: 'Attending two-day IEEE AI workshop at NIT Trichy.',
      details: { event_name: 'IEEE AI Workshop', venue: 'NIT Trichy' },
      ago: 4,
    });
    await engine.submitRequest(conn, r3, s1);
    await engine.act(conn, await pending(r3), adv, 'RETURNED', 'Please attach the official invitation letter');

    // 4. PENDING at Class Advisor: OD request by Ananya R
    const r4 = await mk(s2, od, 'OD', 'Smart India Hackathon Finals', {
      start: '2026-12-26', end: '2026-12-28', days: 3,
      description: 'Team shortlisted for SIH grand finale.',
      details: { event_name: 'Smart India Hackathon', venue: 'IIT Madras', team_name: 'CodeCrafters' },
      ago: 1,
    });
    await engine.submitRequest(conn, r4, s2);

    // 5. REJECTED: Event participation by Ananya R
    const r5 = await mk(s2, event, 'EP', 'Outstation Cultural Fest', {
      description: 'Participating in inter-college cultural fest.',
      details: { event_name: 'TechCult 2026', venue: 'PSG Tech' },
      ago: 6,
    });
    await engine.submitRequest(conn, r5, s2);
    await engine.act(conn, await pending(r5), adv, 'APPROVED', 'Forwarded to HOD for consideration');
    await engine.act(conn, await pending(r5), hod, 'REJECTED', 'Internal assessment week - outstation events not permitted');

    // 6. APPROVED: General request by Ananya R
    const r6 = await mk(s2, general, 'GR', 'Bonafide Certificate for Passport', {
      description: 'Need bonafide certificate for passport renewal.',
      details: { purpose: 'Passport Renewal', copies: 1 },
      ago: 8,
    });
    await engine.submitRequest(conn, r6, s2);
    await engine.act(conn, await pending(r6), adv, 'APPROVED', 'Student details verified');
    await engine.act(conn, await pending(r6), hod, 'APPROVED', 'Approved for issue');

    // 7. CANCELLED: General request by Karthick S
    const r7 = await mk(s1, general, 'GR', 'Evening AI Lab Access', {
      description: 'Requesting extended access to AI & ML Lab for project work.',
      details: { lab_name: 'AI & ML Lab', timing: '5:30 PM - 8:00 PM' },
      ago: 5,
    });
    await engine.submitRequest(conn, r7, s1);
    await engine.cancelRequest(conn, r7, s1);

    // 8. DRAFT: Event participation by Karthick S
    await mk(s1, event, 'EP', 'National Coding Olympiad (Draft)', {
      description: 'Preliminary round registration request.',
      details: { event_name: 'National Coding Olympiad', mode: 'Online' },
      ago: 1,
    });
  });



  await pool.end();
})().catch(async (e) => { console.error('Seed failed:', e); await pool.end(); process.exit(1); });
