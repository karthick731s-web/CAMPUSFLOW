// Single source of truth for API docs: feeds both Swagger (OpenAPI 3) and the generated Postman collection.
// [method, path, tag, summary, roles, sample body]
const A = 'ADMIN', S = 'STUDENT', F = 'FACULTY', H = 'HOD';
const APPROVERS = `${F}, ${H}, ${A}`;
const ALL = 'Any authenticated user';

const endpoints = [
  ['post', '/auth/login', 'Auth', 'Login and receive a JWT', 'Public', { email: 'admin@campusflow.edu', password: '{{demoPassword}}' }],
  ['post', '/auth/register', 'Auth', 'Register a new student account', 'Public', { name: 'New Student', email: 'newstudent@campusflow.edu', password: '{{demoPassword}}', register_no: '21CS105', department_id: 1, year: 3, section: 'A' }],
  ['get', '/auth/departments', 'Auth', 'List active departments for registration', 'Public'],
  ['get', '/auth/me', 'Auth', 'Current user profile', ALL],

  ['get', '/dashboard', 'Dashboard', 'Statistics, charts data, my pending tasks and recent activity (scoped by role)', ALL],

  ['get', '/requests', 'Requests', 'List requests (query: status, type, q, mine, page, limit). Students see only their own', ALL],
  ['post', '/requests', 'Requests', 'Create a draft request', ALL, { request_type_id: 2, title: 'Hackathon OD Request', description: 'Participating in national hackathon', details: { event_name: 'Smart India Hackathon', venue: 'IIT Madras' }, start_date: '2026-11-10', end_date: '2026-11-12' }],
  ['get', '/requests/{id}', 'Requests', 'Request detail with approval instances, history, attachments and permissions', ALL],
  ['put', '/requests/{id}', 'Requests', 'Edit a DRAFT / RETURNED request (owner only)', S, { request_type_id: 2, title: 'Hackathon OD Request', details: { event_name: 'SIH 2026', venue: 'IIT Madras' }, start_date: '2026-11-10', end_date: '2026-11-13' }],
  ['post', '/requests/{id}/submit', 'Requests', 'Submit (or re-submit) - selects the matching workflow and starts a new approval cycle', ALL],
  ['post', '/requests/{id}/cancel', 'Requests', 'Cancel an eligible request (owner only)', ALL],
  ['post', '/requests/{id}/attachments', 'Requests', 'Upload up to 5 supporting documents (multipart field "files")', ALL],
  ['delete', '/requests/{id}/attachments/{attId}', 'Requests', 'Remove an attachment from an editable request', ALL],
  ['get', '/requests/{id}/attachments/{attId}/download', 'Requests', 'Download an attachment', ALL],

  ['get', '/approvals/pending', 'Approvals', 'Pending approval tasks assigned to me', APPROVERS],
  ['get', '/approvals/history', 'Approvals', 'Actions I have taken', APPROVERS],
  ['post', '/approvals/{id}/action', 'Approvals', 'Approve / reject / return an approval instance (comments mandatory for reject & return)', APPROVERS, { action: 'APPROVED', comments: 'Looks good' }],
  ['post', '/approvals/escalate-now', 'Approvals', 'Run the SLA escalation job immediately', A],

  ['get', '/workflows', 'Workflows', 'List workflows with their current version, conditions and steps', A],
  ['post', '/workflows', 'Workflows', 'Create a workflow (version 1)', A, {
    request_type_id: 1, name: 'Leave longer than 3 days', priority: 10, is_active: true,
    conditions: [{ field: 'days', operator: 'gt', value: 3 }],
    steps: [{ name: 'Class Advisor', approver_type: 'CLASS_ADVISOR', escalation_hours: 24 }, { name: 'HOD', approver_type: 'HOD', escalation_hours: 24 }, { name: 'Admin', approver_type: 'ROLE', approver_role_id: 4 }],
  }],
  ['put', '/workflows/{id}', 'Workflows', 'Edit a workflow - creates a NEW version; submitted requests keep their version', A, {
    request_type_id: 1, name: 'Leave longer than 3 days', priority: 10, is_active: true,
    conditions: [{ field: 'days', operator: 'gt', value: 3 }],
    steps: [{ name: 'Class Advisor', approver_type: 'CLASS_ADVISOR' }, { name: 'HOD', approver_type: 'HOD' }],
  }],
  ['patch', '/workflows/{id}/status', 'Workflows', 'Activate / deactivate a workflow', A, { is_active: false }],
  ['get', '/workflows/{id}/versions', 'Workflows', 'Version history with number of requests pinned to each version', A],

  ['get', '/request-types', 'Request Types', 'List request types (inactive ones only for Admin)', ALL],
  ['post', '/request-types', 'Request Types', 'Create a request type', A, { name: 'On Duty Request', code: 'OD', number_prefix: 'OD', requires_dates: true, requires_attachment: true, is_active: true }],
  ['put', '/request-types/{id}', 'Request Types', 'Update a request type', A, { name: 'On Duty Request', code: 'OD', number_prefix: 'OD', requires_dates: true, requires_attachment: true, is_active: true }],

  ['get', '/departments', 'Departments', 'List departments (inactive ones only for Admin)', ALL],
  ['post', '/departments', 'Departments', 'Create a department', A, { name: 'Mechanical Engineering', code: 'MECH', is_active: true }],
  ['put', '/departments/{id}', 'Departments', 'Update a department', A, { name: 'Mechanical Engineering', code: 'MECH', is_active: true }],

  ['get', '/users', 'Users', 'List users', A],
  ['get', '/users/roles', 'Users', 'List roles', A],
  ['post', '/users', 'Users', 'Create a user', A, { name: 'New Student', email: 'student@campusflow.edu', password: '{{demoPassword}}', role_id: 1, department_id: 1, class_advisor_id: 2, register_no: '21CS001', year: 3, section: 'A', phone: '9876543210', designation: 'B.Tech CSE' }],
  ['put', '/users/{id}', 'Users', 'Update a user (role, department, class advisor, active flag, optional new password)', A, { name: 'New Student', email: 'student@campusflow.edu', role_id: 1, department_id: 1, class_advisor_id: 2, register_no: '21CS001', year: 3, section: 'A', phone: '9876543210', designation: 'B.Tech CSE', is_active: true }],

  ['get', '/notifications', 'Notifications', 'My latest notifications + unread count', ALL],
  ['post', '/notifications/read-all', 'Notifications', 'Mark all as read', ALL],
  ['patch', '/notifications/{id}/read', 'Notifications', 'Mark one as read', ALL],

  ['get', '/reports/approval-history', 'Reports', 'Approval history of every request', A],
  ['get', '/reports/audit-logs', 'Reports', 'Audit trail', A],
];

module.exports = { endpoints };
