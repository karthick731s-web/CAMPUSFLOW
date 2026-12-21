export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');
export const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export const OPERATORS = { eq: '=', gt: '>', gte: '>=', lt: '<', lte: '<=', between: 'between' };
export const FIELDS = { days: 'Days' };
export const ROLE_LABELS = { STUDENT: 'Student', FACULTY: 'Faculty', HOD: 'HOD', ADMIN: 'Admin' };
export const roleLabel = (r) => ROLE_LABELS[r] || r;

export const describeCondition = (c) => {
  const fmt = (v) => `${v} day${Number(v) === 1 ? '' : 's'}`;
  const label = FIELDS[c.field] || c.field;
  return c.operator === 'between' ? `${label} ${fmt(c.value)} to ${fmt(c.value2)}` : `${label} ${OPERATORS[c.operator]} ${fmt(c.value)}`;
};

export const describeApprover = (s) =>
  s.approver_type === 'CLASS_ADVISOR'
    ? "Student's class advisor"
    : s.approver_type === 'HOD'
      ? "Student's HOD"
      : s.approver_type === 'USER'
        ? s.approver_user_name || 'User'
        : `Any ${roleLabel(s.approver_role_name) || 'role'}`;
