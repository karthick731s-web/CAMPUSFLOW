require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, withTx } = require('../src/config/db');
const { createWorkflow } = require('../src/services/workflowConfig');

// DEVELOPMENT ONLY: wipes ALL data, then inserts demo data.
if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run in production');
if (process.env.CONFIRM_WIPE !== 'yes') throw new Error('Set CONFIRM_WIPE=yes to wipe all data');

const PASSWORD = '12345678'; // weak on purpose, development only

const DEPTS = [
  { code: 'CSE',  name: 'Computer Science & Engineering',        pre: 'CS', hod: ['Dr. Meenakshi S', 'hod.cse'],  fac: ['Prof. Arjun Nair', 'advisor.cse'],  stu: [['Karthick S', 'karthick'], ['Ananya R', 'student2']] },
  { code: 'ECE',  name: 'Electronics & Communication Engineering', pre: 'EC', hod: ['Dr. Ramesh Babu', 'hod.ece'],  fac: ['Prof. Divya K', 'advisor.ece'],    stu: [['Harini V', 'harini'], ['Mohamed Ismail', 'ismail']] },
  { code: 'MECH', name: 'Mechanical Engineering',                pre: 'ME', hod: ['Dr. Lakshmi Narayanan', 'hod.mech'], fac: ['Prof. Vignesh R', 'advisor.mech'], stu: [['Gokul Raj', 'gokul'], ['Nandhini T', 'nandhini']] },
  { code: 'IT',   name: 'Information Technology',                pre: 'IT', hod: ['Dr. Priya Dharshini', 'hod.it'], fac: ['Prof. Kavitha M', 'advisor.it'],  stu: [['Sanjay K', 'sanjay'], ['Preethi S', 'preethi']] },
  { code: 'EEE',  name: 'Electrical & Electronics Engineering',  pre: 'EE', hod: ['Dr. Suresh Kumar', 'hod.eee'],  fac: ['Prof. Naveen P', 'advisor.eee'],   stu: [['Vishal M', 'vishal'], ['Deepika R', 'deepika']] },
];
const TABLES = ['notifications', 'audit_logs', 'approval_actions', 'approval_instances', 'request_attachments',
  'requests', 'workflow_conditions', 'workflow_steps', 'workflow_versions', 'workflows',
  'request_types', 'users', 'departments', 'roles'];

(async () => {
  // 1. Wipe (TRUNCATE commits implicitly, so it runs outside the transaction)
  const c = await pool.getConnection();
  try {
    await c.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of TABLES) await c.query(`TRUNCATE TABLE ${t}`);
    await c.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally { c.release(); }
  console.log('All data deleted.');

  // 2. Insert
  await withTx(async (conn) => {
    for (const r of ['STUDENT', 'FACULTY', 'HOD', 'ADMIN']) await conn.query('INSERT INTO roles (name) VALUES (?)', [r]);
    const [roles] = await conn.query('SELECT id, name FROM roles');
    const role = Object.fromEntries(roles.map((r) => [r.name, r.id]));
    const hash = await bcrypt.hash(PASSWORD, 10);
    let phone = 9840010000;

    const addUser = async (name, email, roleName, deptId, designation, o = {}) =>
      (await conn.query(
        'INSERT INTO users (name,email,password_hash,role_id,department_id,class_advisor_id,register_no,year,section,phone,designation) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [name, email, hash, role[roleName], deptId || null, o.advisorId || null, o.registerNo || null,
         o.year || null, o.section || null, String(++phone), designation || null]
      ))[0].insertId;

    const admin = await addUser('Dr. Rajesh Kumar', 'admin@campusflow.edu', 'ADMIN', null, 'Principal / System Admin');

    for (const d of DEPTS) {
      const deptId = (await conn.query('INSERT INTO departments (name, code) VALUES (?,?)', [d.name, d.code]))[0].insertId;
      await addUser(d.hod[0], `${d.hod[1]}@campusflow.edu`, 'HOD', deptId, `HOD - ${d.code}`);
      const advisor = await addUser(d.fac[0], `${d.fac[1]}@campusflow.edu`, 'FACULTY', deptId, 'Assistant Professor & Class Advisor');
      let n = 0;
      for (const [name, local] of d.stu) {
        n += 1;
        await addUser(name, `${local}@campusflow.edu`, 'STUDENT', deptId, `B.Tech ${d.code}`,
          { advisorId: advisor, registerNo: `21${d.pre}10${n}`, year: 3, section: 'A' });
      }
    }

    const addType = async (name, code, prefix, desc, dates, att) =>
      (await conn.query('INSERT INTO request_types (name,code,number_prefix,description,requires_dates,requires_attachment) VALUES (?,?,?,?,?,?)',
        [name, code, prefix, desc, dates, att]))[0].insertId;
    const od = await addType('On Duty Request', 'OD', 'OD', 'Academic, hackathon or symposium on-duty permission', 1, 1);
    const leave = await addType('Leave Request', 'LEAVE', 'LR', 'Casual, medical or personal leave', 1, 0);
    const event = await addType('Event Participation', 'EVENT', 'EP', 'Technical fest, workshop or seminar participation', 0, 0);
    const fee = await addType('Fee Concession / Bonafide', 'FEE', 'FC', 'Fee concession, scholarship or bonafide certificate', 0, 1);
    const general = await addType('General Request', 'GENERAL', 'GR', 'Hostel, lab, library or general permission', 0, 0);

    const CA = { name: 'Class Advisor', approver_type: 'CLASS_ADVISOR', escalation_hours: 48 };
    const HOD = { name: 'HOD', approver_type: 'HOD', escalation_hours: 48 };
    const ADM = { name: 'Admin', approver_type: 'ROLE', approver_role_id: role.ADMIN };
    const wf = (request_type_id, name, steps) => createWorkflow(conn, { request_type_id, name, priority: 10, conditions: [], steps }, admin);
    await wf(leave, 'Leave Approval', [CA, HOD]);
    await wf(od, 'On-Duty Approval', [CA, HOD, ADM]);
    await wf(event, 'Event Participation Approval', [CA, HOD, ADM]);
    await wf(fee, 'Fee Concession Approval', [CA, ADM]);
    await wf(general, 'General Request Approval', [CA, HOD]);
  });

  console.log('Reseeded: 1 admin, 5 HOD, 5 faculty, 10 students (password set for all).');
  await pool.end();
})().catch(async (e) => { console.error('Reseed failed:', e.message); await pool.end(); process.exit(1); });