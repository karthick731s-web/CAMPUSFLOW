import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Paperclip, X } from 'lucide-react';
import {
  useCreateRequestMutation, useDeleteAttachmentMutation, useGetRequestQuery, useGetTypesQuery,
  useSubmitRequestMutation, useUpdateRequestMutation, useUploadFilesMutation,
} from '../api/apiSlice';
import { Field, PageHead, Spinner } from '../components/ui';
import { toInputDate } from '../utils';

const EMPTY = { request_type_id: '', title: '', description: '', start_date: '', end_date: '' };

/* Category fields. Keys and select values must match the backend zod schemas exactly. */
const opt = (...v) => v.map((x) => ({ v: x, l: x }));
const DETAIL_FIELDS = {
  OD: [
    { key: 'event_name', label: 'Event name' },
    { key: 'event_date', label: 'Event date', type: 'date' },
    { key: 'location', label: 'Location' },
    { key: 'purpose', label: 'Purpose', type: 'textarea' },
    { key: 'duration', label: 'Duration (e.g. 2 days, 6 hours)' },
  ],
  LEAVE: [
    { key: 'leave_type', label: 'Leave type', type: 'select', options: opt('Medical', 'Personal', 'Emergency', 'Other') },
    { key: 'reason', label: 'Reason for leave', type: 'textarea', full: true },
  ],
  EVENT: [
    { key: 'event_name', label: 'Event name' },
    { key: 'event_date', label: 'Event date', type: 'date' },
    { key: 'venue', label: 'Venue' },
    { key: 'organizing_department', label: 'Organizing department' },
    { key: 'expected_participants', label: 'Expected participants', type: 'number' },
    { key: 'description', label: 'Event description', type: 'textarea', full: true },
    { key: 'facilities_required', label: 'Facilities required (optional)', type: 'textarea', optional: true, full: true },
  ],
  FEE: [
    {
      key: 'fee_category', label: 'Fee category', type: 'select',
      options: opt('Fee payment clarification', 'Fee extension', 'Payment issue', 'Scholarship query', 'Receipt/transaction issue'),
    },
    { key: 'consultation_reason', label: 'Consultation reason', type: 'textarea', full: true },
    { key: 'description', label: 'Description', type: 'textarea', full: true },
  ],
  GENERAL: [
    {
      key: 'sub_type', label: 'Request category', type: 'select',
      options: [
        { v: 'Bonafide', l: 'Bonafide certificate' }, { v: 'Course assistance', l: 'Course assistance' },
        { v: 'Academic permission', l: 'Academic permission' }, { v: 'Other', l: 'Other' },
      ],
    },
    { key: 'description', label: 'Description', type: 'textarea', full: true },
  ],
};

const parseDetails = (d) => {
  if (!d) return {};
  if (typeof d === 'string') { try { return JSON.parse(d) || {}; } catch { return {}; } }
  return typeof d === 'object' ? d : {};
};

const dayCount = (s, e) => {
  if (!s || !e || e < s) return null;
  return Math.round((new Date(e) - new Date(s)) / 86400000) + 1;
};

export default function RequestForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { data: types } = useGetTypesQuery();
  const { data: existing } = useGetRequestQuery(id, { skip: !editing });
  const [create] = useCreateRequestMutation();
  const [update] = useUpdateRequestMutation();
  const [submit] = useSubmitRequestMutation();
  const [upload] = useUploadFilesMutation();
  const [removeAtt] = useDeleteAttachmentMutation();

  const [form, setForm] = useState(EMPTY);
  const [details, setDetails] = useState({});
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (existing) {
      if (!existing.permissions.canEdit) { toast.error('This request can no longer be edited'); navigate(`/requests/${id}`); return; }
      setForm({
        request_type_id: existing.request_type_id, title: existing.title, description: existing.description || '',
        start_date: toInputDate(existing.start_date), end_date: toInputDate(existing.end_date),
      });
      setDetails(parseDetails(existing.details));
    }
  }, [existing]); // eslint-disable-line

  const type = types?.find((t) => t.id === Number(form.request_type_id));
  const fields = DETAIL_FIELDS[type?.code] || [];
  const days = type?.requires_dates ? dayCount(form.start_date, form.end_date) : null;

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const setDetail = (k, v) => { setDetails((d) => ({ ...d, [k]: v })); setErrors((e) => ({ ...e, [`d_${k}`]: undefined })); };
  const changeType = (v) => { set('request_type_id', v); setDetails({}); };

  const validate = (andSubmit) => {
    const e = {};
    if (!form.request_type_id) e.request_type_id = 'Choose a request type';
    if (form.title.trim().length < 3) e.title = 'Title must be at least 3 characters';
    if (type?.requires_dates) {
      if (!form.start_date) e.start_date = 'Choose a start date';
      if (!form.end_date) e.end_date = 'Choose an end date';
      if (form.start_date && form.end_date && form.end_date < form.start_date) e.end_date = 'End date cannot be before the start date';
    }
    fields.forEach((f) => {
      const v = details[f.key];
      const empty = v === undefined || v === null || String(v).trim() === '';
      if (empty && !f.optional) e[`d_${f.key}`] = 'This field is required';
      else if (!empty && f.type === 'number' && !(Number(v) > 0)) e[`d_${f.key}`] = 'Enter a number greater than 0';
    });
    const big = files.find((f) => f.size > 5 * 1024 * 1024);
    if (big) e.files = `${big.name} is larger than 5 MB`;
    if (andSubmit && (type?.requires_attachment || (type?.code === 'LEAVE' && details.leave_type === 'Medical'))) {
      const have = (existing?.attachments?.length || 0) + files.length;
      if (!have) e.files = 'This request needs a supporting document';
    }
    setErrors(e);
    return !Object.keys(e).length;
  };

  const buildDetails = () => {
    const out = {};
    fields.forEach((f) => {
      const v = details[f.key];
      if (v === undefined || v === null || String(v).trim() === '') return;
      out[f.key] = f.type === 'number' ? Number(v) : typeof v === 'string' ? v.trim() : v;
    });
    return out;
  };

  const persist = async (andSubmit) => {
    if (!validate(andSubmit)) { toast.error('Please fix the highlighted fields'); return; }
    setBusy(true);
    const payload = {
      request_type_id: Number(form.request_type_id), title: form.title.trim(), description: form.description || null,
      start_date: type?.requires_dates ? form.start_date : null, end_date: type?.requires_dates ? form.end_date : null,
      details: buildDetails(),
    };
    try {
      const rid = editing ? (await update({ id, ...payload }).unwrap(), Number(id)) : (await create(payload).unwrap()).id;
      if (files.length) {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f));
        await upload({ id: rid, formData: fd }).unwrap();
      }
      if (andSubmit) {
        const out = await submit(rid).unwrap();
        toast.success(`Submitted - routed through "${out.workflow}"`);
      } else toast.success('Draft saved');
      navigate(`/requests/${rid}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const renderField = (f) => {
    const err = errors[`d_${f.key}`];
    const cls = `input ${err ? 'err' : ''}`;
    const val = details[f.key] ?? '';
    let control;
    if (f.type === 'select') {
      control = (
        <select className={cls} value={val} onChange={(e) => setDetail(f.key, e.target.value)}>
          <option value="">Select</option>
          {f.options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
        </select>
      );
    } else if (f.type === 'textarea') {
      control = <textarea className={cls} rows={3} maxLength={1000} value={val} onChange={(e) => setDetail(f.key, e.target.value)} />;
    } else {
      control = <input className={cls} type={f.type || 'text'} min={f.type === 'number' ? 1 : undefined} value={val} onChange={(e) => setDetail(f.key, e.target.value)} />;
    }
    return <Field key={f.key} label={f.label} error={err} className={f.full ? 'full' : ''}>{control}</Field>;
  };

  if (!types || (editing && !existing)) return <Spinner />;

  return (
    <>
      <PageHead title={editing ? 'Edit request' : 'New request'} subtitle="Save a draft any time. Approvers only see it once you submit." />
      <div className="card" style={{ maxWidth: 820 }}>
        <div className="form-grid">
          <Field label="Request type" error={errors.request_type_id} className="full">
            <select className={`input ${errors.request_type_id ? 'err' : ''}`} value={form.request_type_id} onChange={(e) => changeType(e.target.value)} disabled={editing && existing?.current_cycle > 0}>
              <option value="">Select a type</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {type?.description && <span className="small muted">{type.description}</span>}
          </Field>
          <Field label="Title" error={errors.title} className="full">
            <input className={`input ${errors.title ? 'err' : ''}`} value={form.title} maxLength={200} onChange={(e) => set('title', e.target.value)} placeholder="Short summary of what you need" />
          </Field>
          {type?.requires_dates ? (
            <>
              <Field label={type.code === 'LEAVE' ? 'Leave from' : 'Start date'} error={errors.start_date}><input className={`input ${errors.start_date ? 'err' : ''}`} type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
              <Field label={type.code === 'LEAVE' ? 'Leave to' : 'End date'} error={errors.end_date}><input className={`input ${errors.end_date ? 'err' : ''}`} type="date" min={form.start_date} value={form.end_date} onChange={(e) => set('end_date', e.target.value)} /></Field>
              {days ? <div className="full small muted">Number of days: <b>{days}</b></div> : null}
            </>
          ) : null}
          {fields.map(renderField)}
          <Field label="Additional notes (optional)" className="full">
            <textarea className="input" rows={3} maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Anything else the approvers should know" />
          </Field>
          <div className="full">
            <div style={{ fontWeight: 600, marginBottom: 8 }}>
              Supporting documents{type?.code === 'LEAVE' && details.leave_type === 'Medical' ? ' (required for medical leave)' : ''}
            </div>
            {existing?.attachments?.map((a) => (
              <span key={a.id} className="file-pill"><Paperclip size={14} />{a.original_name}
                <button aria-label={`Remove ${a.original_name}`} onClick={() => removeAtt({ id, attId: a.id }).unwrap().catch((e) => toast.error(e.message))}><X size={14} /></button></span>
            ))}
            {files.map((f, i) => (
              <span key={i} className="file-pill"><Paperclip size={14} />{f.name}
                <button aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={14} /></button></span>
            ))}
            <div>
              <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.txt" onChange={(e) => { setFiles([...files, ...e.target.files].slice(0, 5)); e.target.value = ''; }} />
              <div className="small muted">PDF, images, Word, Excel or text. Up to 5 files, 5 MB each.</div>
              {errors.files && <span className="err-text">{errors.files}</span>}
            </div>
          </div>
        </div>
        <div className="row" style={{ marginTop: 24, justifyContent: 'flex-end' }}>
          <button className="btn ghost" disabled={busy} onClick={() => navigate(-1)}>Cancel</button>
          <button className="btn ghost" disabled={busy} onClick={() => persist(false)}>Save draft</button>
          <button className="btn" disabled={busy} onClick={() => persist(true)}>{busy ? 'Working...' : existing?.current_cycle > 0 ? 'Resubmit for approval' : 'Submit for approval'}</button>
        </div>
      </div>
    </>
  );
}