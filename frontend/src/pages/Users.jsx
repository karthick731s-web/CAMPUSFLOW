import { useState } from 'react';
import toast from 'react-hot-toast';
import { Pencil, Plus } from 'lucide-react';
import { useCreateUserMutation, useGetDepartmentsQuery, useGetRolesQuery, useGetUsersQuery, useUpdateUserMutation } from '../api/apiSlice';
import { Field, Modal, PageHead, Spinner } from '../components/ui';
import { roleLabel } from '../utils';

const blank = {
  name: '', email: '', password: '', role_id: '', department_id: '', class_advisor_id: '',
  register_no: '', year: '', section: '', phone: '', designation: '', is_active: true,
};

export default function Users() {
  const { data: users, isLoading } = useGetUsersQuery();
  const { data: roles } = useGetRolesQuery();
  const { data: departments } = useGetDepartmentsQuery();
  const [create] = useCreateUserMutation();
  const [update] = useUpdateUserMutation();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});

  const save = async () => {
    const e = {};
    if (form.name.trim().length < 2) e.name = 'Enter the full name';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email';
    if (!form.role_id) e.role_id = 'Choose a role';
    if (form.department_id && Number(form.department_id) < 1) e.department_id = 'Enter a valid department ID';
    if (form.year && (Number(form.year) < 1 || Number(form.year) > 4)) e.year = 'Year must be 1 to 4';
    if (!form.id && form.password.length < 8) e.password = 'At least 8 characters';
    if (form.id && form.password && form.password.length < 8) e.password = 'At least 8 characters';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body = {
      ...form,
      role_id: Number(form.role_id),
      department_id: form.department_id ? Number(form.department_id) : null,
      class_advisor_id: form.class_advisor_id ? Number(form.class_advisor_id) : null,
      register_no: form.register_no?.trim() || null,
      year: form.year ? Number(form.year) : null,
      section: form.section?.trim() || null,
      phone: form.phone?.trim() || null,
      designation: form.designation?.trim() || null,
    };
    if (!body.password) delete body.password;
    try {
      form.id ? await update(body).unwrap() : await create(body).unwrap();
      toast.success('User saved');
      setForm(null);
    } catch (err) { toast.error(err.message); }
  };

  if (isLoading) return <Spinner />;
  return (
    <>
      <PageHead title="Users and roles" subtitle="Manage who can sign in, their role, department and class advisor.">
        <button className="btn" onClick={() => { setErrors({}); setForm(blank); }}><Plus size={16} />New user</button>
      </PageHead>
      <div className="card flush table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Class advisor</th><th>Status</th><th /></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id}>
              <td className="title-cell"><b>{u.name}</b><span className="small muted">{u.email}{u.register_no ? ` · ${u.register_no}` : ''}{u.designation ? ` · ${u.designation}` : ''}</span></td>
              <td>{roleLabel(u.role)}</td>
              <td>{u.department_code || u.department_name || (u.department_id ? `#${u.department_id}` : '-')}</td>
              <td>{u.class_advisor_name || '-'}</td>
              <td><span className={`badge ${u.is_active ? 'on' : 'off'}`}>{u.is_active ? 'Active' : 'Deactivated'}</span></td>
              <td className="right"><button className="btn ghost sm" onClick={() => {
                setErrors({});
                setForm({
                  ...u, password: '', department_id: u.department_id ?? '', class_advisor_id: u.class_advisor_id || '',
                  register_no: u.register_no || '', year: u.year ?? '', section: u.section || '', phone: u.phone || '',
                  designation: u.designation || '', is_active: !!u.is_active,
                });
              }}><Pencil size={14} />Edit</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {form && (
        <Modal title={form.id ? 'Edit user' : 'New user'} onClose={() => setForm(null)} footer={<><button className="btn ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn" onClick={save}>Save user</button></>}>
          <div className="form-grid">
            <Field label="Full name" error={errors.name}><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Email" error={errors.email}><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Role" error={errors.role_id}><select className="input" value={form.role_id} onChange={(e) => setForm({ ...form, role_id: e.target.value })}><option value="">Select</option>{roles?.map((r) => <option key={r.id} value={r.id}>{roleLabel(r.name)}</option>)}</select></Field>
            <Field label="Department" error={errors.department_id}>
              <select className="input" value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })}>
                <option value="">No department</option>
                {departments?.filter((d) => d.is_active || String(d.id) === String(form.department_id)).map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                ))}
              </select>
            </Field>
            <Field label="Class advisor"><select className="input" value={form.class_advisor_id} onChange={(e) => setForm({ ...form, class_advisor_id: e.target.value })}><option value="">No class advisor</option>{users.filter((u) => u.id !== form.id && u.is_active && u.role !== 'STUDENT').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
            <Field label="Designation"><input className="input" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></Field>
            <Field label="Register no"><input className="input" maxLength={30} placeholder="e.g. 21CS001" value={form.register_no} onChange={(e) => setForm({ ...form, register_no: e.target.value })} /></Field>
            <Field label="Year" error={errors.year}><select className="input" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })}><option value="">None</option>{[1, 2, 3, 4].map((y) => <option key={y} value={y}>{y}</option>)}</select></Field>
            <Field label="Section"><input className="input" maxLength={5} placeholder="e.g. A" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} /></Field>
            <Field label="Phone"><input className="input" maxLength={20} placeholder="e.g. 9876543210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label={form.id ? 'New password (optional)' : 'Password'} error={errors.password}><input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
            {form.id && <label className="check full"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />Active (can sign in)</label>}
          </div>
        </Modal>
      )}
    </>
  );
}
