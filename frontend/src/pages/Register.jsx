import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Workflow, Send, Check, Clock, ShieldCheck } from 'lucide-react';
import { useGetPublicDepartmentsQuery, useRegisterMutation } from '../api/apiSlice';
import { Field } from '../components/ui';

export default function Register() {
  const token = useSelector((s) => s.auth.token);
  const navigate = useNavigate();
  const { data: departments, isLoading: loadingDepts } = useGetPublicDepartmentsQuery();
  const [register, { isLoading }] = useRegisterMutation();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    register_no: '',
    department_id: '',
    year: '',
    section: '',
  });
  const [errors, setErrors] = useState({});

  if (token) return <Navigate to="/dashboard" replace />;

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (form.name.trim().length < 2) er.name = 'Enter your full name (min 2 characters)';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) er.email = 'Enter a valid email address';
    if (form.password.length < 8) er.password = 'Password must be at least 8 characters';
    if (form.register_no.trim().length < 2) er.register_no = 'Enter your register number';
    if (!form.department_id) er.department_id = 'Select your department';
    if (form.year && (Number(form.year) < 1 || Number(form.year) > 4)) er.year = 'Year must be between 1 and 4';
    if (form.section.trim().length > 5) er.section = 'Section must be 5 characters or less';
    setErrors(er);
    if (Object.keys(er).length) return;

    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        register_no: form.register_no.trim(),
        department_id: Number(form.department_id),
        year: form.year ? Number(form.year) : null,
        section: form.section.trim() || null,
      }).unwrap();
      toast.success('Student account created');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="login">
      <section className="login-art">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark"><Workflow size={20} /></span>CampusFlow</div>
        <div>
          <h1>One Platform. Every Request. Seamless Approvals.</h1>
          <div className="art-rail" aria-hidden="true">
            <div className="art-node on"><Send size={20} /></div><div className="art-line on" />
            <div className="art-node on"><Check size={22} /></div><div className="art-line on" />
            <div className="art-node now"><Clock size={22} /></div><div className="art-line" />
            <div className="art-node"><ShieldCheck size={22} /></div>
          </div>
          <p>Smart College Student Request &amp; Approval Management System</p>
        </div>
        <span className="small" style={{ color: '#6f809d' }}>CampusFlow &middot; College Request &amp; Approval Portal</span>
      </section>
      <section className="login-form">
        <form className="login-card stack" style={{ maxWidth: 460 }} onSubmit={submit} noValidate>
          <div>
            <h1>Student registration</h1>
            <p className="muted" style={{ margin: '6px 0 0' }}>Create your student account to submit and track requests.</p>
          </div>
          <div className="form-grid">
            <Field label="Full name" error={errors.name}>
              <input className={`input ${errors.name ? 'err' : ''}`} value={form.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="Register number" error={errors.register_no}>
              <input className={`input ${errors.register_no ? 'err' : ''}`} maxLength={30} placeholder="e.g. 21CS105" value={form.register_no} onChange={(e) => set('register_no', e.target.value)} />
            </Field>
            <Field label="College email" error={errors.email}>
              <input className={`input ${errors.email ? 'err' : ''}`} type="email" autoComplete="username" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <Field label="Password" error={errors.password}>
              <input className={`input ${errors.password ? 'err' : ''}`} type="password" autoComplete="new-password" placeholder="Min 8 characters" value={form.password} onChange={(e) => set('password', e.target.value)} />
            </Field>
            <Field label="Department" error={errors.department_id}>
              <select className={`input ${errors.department_id ? 'err' : ''}`} disabled={loadingDepts} value={form.department_id} onChange={(e) => set('department_id', e.target.value)}>
                <option value="">{loadingDepts ? 'Loading...' : 'Select department'}</option>
                {departments?.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
              </select>
            </Field>
            <Field label="Year" error={errors.year}>
              <select className={`input ${errors.year ? 'err' : ''}`} value={form.year} onChange={(e) => set('year', e.target.value)}>
                <option value="">Select year</option>
                {[1, 2, 3, 4].map((y) => <option key={y} value={y}>Year {y}</option>)}
              </select>
            </Field>
            <Field label="Section" error={errors.section}>
              <input className={`input ${errors.section ? 'err' : ''}`} maxLength={5} placeholder="e.g. A" value={form.section} onChange={(e) => set('section', e.target.value)} />
            </Field>
          </div>
          <button className="btn" disabled={isLoading}>{isLoading ? 'Creating account...' : 'Register'}</button>
          <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </form>
      </section>
    </div>
  );
}
