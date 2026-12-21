# CampusFlow — Smart College Student Request & Approval Management System

> **One Platform. Every Request. Seamless Approvals.**  
> **Built by:** Karthick S

---

## 1. Overview

**CampusOPS** is a full-stack college workflow and approval management system built to replace paper-based student request processes with configurable, auditable digital approval pipelines.

### The Problem
In traditional college administration, student permissions and requests—such as On-Duty letters, Medical/Personal Leave, Event Permissions, Fee Concessions, and Bonafide Certificates—rely on printed forms, physical signatures, and manual hand-offs across Class Advisors, Heads of Department (HODs), Accounts, and the Principal/Admin office. This causes lost paperwork, long turnaround delays, unclear ownership, and zero real-time visibility for students or administrators.

### The Solution
CampusFlow routes every request through **Admin-configured, versioned approval workflows** stored in MySQL:
- Students submit structured, category-specific requests online with supporting attachments.
- Each approval step resolves dynamically to the student's **Class Advisor**, department **HOD**, a specific **User** (e.g., Accounts Officer), or any user with a given **Role**.
- Students track live step-by-step progress, remarks, and timestamps, while approvers act from a prioritized pending queue with SLA escalation and a complete audit trail.

Package documentation: [Backend README](backend/README.md) · [Frontend README](frontend/README.md)

---

## 2. Key Features

- **Role-Based Dashboards & Analytics:** Live status counters, request-by-type breakdowns, 6-month trend charts (`Recharts`), pending approval tasks, and recent activity scoped to the signed-in user's role and department.
- **Category-Specific Request Forms:** Five college request categories (`OD`, `LEAVE`, `EVENT`, `FEE`, `GENERAL`) with schema-validated `details` fields, automatic `days` calculation from date ranges, and attachment upload/download.
- **Dynamic Workflow Engine & Versioning:** Admins configure request types, `days`-based routing conditions (`=`, `>`, `>=`, `<`, `<=`, `between`), ordered approval steps, and per-step SLA deadlines without touching code. Every workflow edit creates an immutable version so in-flight requests stay pinned to the version they were submitted with.
- **Class Advisor & HOD Resolution with Department Scoping:** Automatically resolves the requester's assigned Class Advisor or department HOD (with safe fallbacks), and isolates HOD visibility and approval actions strictly to their own department.
- **Return & Resubmit Cycles:** Approvers can `APPROVE`, `REJECT` (halts workflow), or `RETURN` (sends back to the student for edits and resubmission into a new approval cycle).
- **Concurrency & Duplicate-Action Protection:** Row-level MySQL transaction locks (`SELECT ... FOR UPDATE`), conditional status updates, and unique cycle/step constraints prevent duplicate approvals.
- **SLA Escalation & Notifications:** Background escalation job (plus manual Admin trigger) reassigns overdue `PENDING` steps to the configured escalation user or `ADMIN` role and notifies stakeholders.
- **Full Audit Trail, Swagger & Student Self-Registration:** Records every login, registration, request edit, workflow version change, and approval action; exposes OpenAPI 3 docs at `/api-docs`; and supports rate-limited student self-registration (`/register`).

---

## 3. Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React `18.3.1`, Vite `5.4.8`, Redux Toolkit + RTK Query (`@reduxjs/toolkit`), Axios `1.7.7`, React Router `6.26.2`, Recharts `2.12.7`, Lucide (`lucide-react`), `react-hot-toast` |
| **Backend** | Node.js (`>=18`), Express `4.19.2`, `express-async-errors`, MySQL 8 (`mysql2`), JWT (`jsonwebtoken`), `bcryptjs`, Zod (`zod`), Multer (`multer`), Swagger (`swagger-ui-express`) |
| **Security & Tooling** | `helmet`, `cors`, `express-rate-limit`, `morgan`, `dotenv`, Node built-in test runner (`node --test`) |

---

## 4. Architecture & Folder Structure

### Architecture

```text
+-------------------------------------------------------------------------+
|                        React 18 SPA (Vite :5173)                        |
|  Login / Register -> ProtectedRoute -> Layout -> Pages (Dashboard,      |
|  Requests, Approvals, Workflows, RequestTypes, Users, Reports)          |
|  State: Redux Toolkit (authSlice) + RTK Query (apiSlice) over Axios     |
+------------------------------------+------------------------------------+
                                     | HTTP / JSON + Bearer JWT (/api/*)
                                     v
+-------------------------------------------------------------------------+
|                    Express REST API (Node.js :5000)                     |
|  helmet -> cors -> json -> rateLimit(/auth/login, /auth/register)       |
|  Routes: auth, departments, users, request-types, workflows,            |
|          requests, approvals, dashboard, notifications, reports         |
|  Middleware: authenticate (JWT + active DB check), authorize, validate  |
|  Services: workflowEngine, workflowConfig, conditions                   |
|  Background Timer: escalateOverdue() every ESCALATION_INTERVAL_SEC      |
+------------------------------------+------------------------------------+
                                     | mysql2/promise (READ COMMITTED Tx)
                                     v
+-------------------------------------------------------------------------+
|                       MySQL 8 Database (campusflow)                     |
|  14 tables + backend/uploads/ local attachment storage                  |
+-------------------------------------------------------------------------+
```

### Folder Structure

```text
workflow-approval-system/
├── backend/
│   ├── database/migrations/
│   │   └── 001_init.sql                  # Schema DDL (14 tables)
│   ├── scripts/
│   │   ├── generatePostman.js            # Generates Postman collection from apiSpec.js
│   │   ├── migrate.js                    # Creates DB & applies SQL migrations
│   │   └── seed.js                       # Seeds roles, departments, users, types, workflows & demo data
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js                     # MySQL pool & READ COMMITTED transaction helper (withTx)
│   │   │   └── swagger.js                # Builds OpenAPI 3.0.3 spec from apiSpec.js
│   │   ├── docs/
│   │   │   └── apiSpec.js                # Single source of truth for Swagger & Postman
│   │   ├── middleware/
│   │   │   ├── auth.js                   # JWT verify, active-user check, ROLES, authorize()
│   │   │   ├── error.js                  # HTTP, ER_DUP_ENTRY, deadlock & Multer error handler
│   │   │   ├── upload.js                 # Multer disk storage, 5 MB / 5 files / extension whitelist
│   │   │   └── validate.js               # Zod req.body validator
│   │   ├── routes/
│   │   │   ├── approvals.js              # Pending queue, history, act, escalate-now
│   │   │   ├── auth.js                   # Login, register (STUDENT), public departments, /me
│   │   │   ├── dashboard.js              # Scoped stats, charts, tasks & recent activity
│   │   │   ├── departments.js            # GET/POST/PUT /departments
│   │   │   ├── notifications.js          # List & mark-read notifications
│   │   │   ├── reports.js                # Approval history & audit logs (ADMIN)
│   │   │   ├── requests.js               # CRUD, submit, cancel, attachments & details validation
│   │   │   ├── requestTypes.js           # Request type configuration (ADMIN write, auth read)
│   │   │   ├── users.js                  # User & role management (ADMIN)
│   │   │   └── workflows.js              # Workflow CRUD, versioning & activation (ADMIN)
│   │   ├── services/
│   │   │   ├── conditions.js             # Condition evaluator & workflow selector
│   │   │   ├── workflowConfig.js         # Immutable workflow version builder & loader
│   │   │   └── workflowEngine.js         # Submit, approve/reject/return, cancel & escalation engine
│   │   ├── utils/
│   │   │   ├── errors.js                 # HttpError class
│   │   │   └── helpers.js                # audit(), notify(), notifyRole()
│   │   ├── app.js                        # Express app setup, middleware & route mounting
│   │   └── server.js                     # HTTP listener + SLA escalation interval job
│   ├── tests/
│   │   ├── e2e/workflow.e2e.test.js      # End-to-end workflow tests
│   │   ├── unit/conditions.test.js       # Pure unit tests for condition matching & selection
│   │   ├── access.test.js                # RBAC, ownership, password_hash & department scoping tests
│   │   └── flow.test.js                  # Approval chain, validation, reject & return-cycle tests
│   ├── .env                              # Local environment configuration
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   │   ├── apiSlice.js               # RTK Query endpoints & cache tags
│   │   │   └── http.js                   # Axios instance, Bearer token header & 401 redirect
│   │   ├── components/
│   │   │   ├── Layout.jsx                # Role-filtered sidebar, notifications popover & sign-out
│   │   │   ├── ProtectedRoute.jsx        # Auth & role-based route guard
│   │   │   └── ui.jsx                    # ApprovalRail, MiniRail, StatusBadge, Modal, Field, Pager
│   │   ├── pages/
│   │   │   ├── Approvals.jsx             # Pending approvals & personal decision history
│   │   │   ├── Dashboard.jsx             # Stats cards, charts, tasks & recent actions
│   │   │   ├── Login.jsx                 # Sign-in page, demo chips & Register link
│   │   │   ├── Register.jsx              # Student self-registration page
│   │   │   ├── Reports.jsx               # System-wide approval history & audit logs (ADMIN)
│   │   │   ├── RequestDetail.jsx         # Approval rail, timeline, attachments & decision panel
│   │   │   ├── RequestForm.jsx           # Category-specific request creation & editing
│   │   │   ├── Requests.jsx              # Filterable & paginated requests table
│   │   │   ├── RequestTypes.jsx          # Request types admin table & modal
│   │   │   ├── Users.jsx                 # Users admin table & modal (with department dropdown)
│   │   │   └── Workflows.jsx             # Workflow builder, versions modal & manual escalation
│   │   ├── store/
│   │   │   ├── authSlice.js              # Persists token & user on login/register
│   │   │   └── index.js                  # Redux store + logout cache reset
│   │   ├── App.jsx                       # Route definitions & role guards
│   │   ├── main.jsx                      # App entry point
│   │   ├── styles.css                    # Application styles
│   │   └── utils.js                      # Date formatting, role labels & workflow descriptions
│   ├── index.html
│   ├── vercel.json                       # SPA rewrite config
│   ├── vite.config.js                    # Vite dev server & /api proxy
│   └── package.json
├── postman/
│   └── Workflow_Approval.postman_collection.json
└── README.md
```

---

## 5. Roles & Permissions

Roles defined in `backend/src/middleware/auth.js` (`ROLES`) and seeded in `backend/scripts/seed.js`:

| Role | What They Can See | What They Can Do | Department Scoping |
|---|---|---|---|
| **Student (`STUDENT`)** | Own dashboard stats/charts/activity; only their own requests (`GET /requests` & `GET /requests/:id`); active request types and active departments; own notifications. | Self-register (`POST /auth/register`), create/edit/cancel/submit requests, upload/delete attachments on `DRAFT`/`RETURNED` requests, download own attachments. Blocked (`403`) from `/approvals/*`, `/workflows/*`, `/users/*`, `/reports/*`, and writing `/request-types` or `/departments`. | Assigned a `department_id` and `class_advisor_id`; requests inherit the student's `department_id`. |
| **Faculty (`FACULTY`)** | Own dashboard stats plus assigned pending tasks; own requests and requests assigned to or previously acted on by them; active request types/departments; own notifications. | Everything a Student can do for own requests, plus view `/approvals/pending` & `/approvals/history` and `APPROVED` / `REJECTED` / `RETURNED` on tasks assigned to them (either directly as `assigned_user_id` or by role, never on their own request). Blocked (`403`) from `/users`, `/workflows`, `/reports`, and admin writes. | Acts on tasks explicitly assigned to them (e.g., as a student's `CLASS_ADVISOR` or specific `USER` like Accounts). |
| **HOD (`HOD`)** | Dashboard totals, charts, recent activity, `/requests`, and `/approvals/pending` filtered strictly to `r.department_id === user.department_id`. Can view details/attachments of any request in their department. | Approve, reject, or return pending tasks assigned to them within their own department. Blocked (`403`) from viewing requests or acting on approval tasks from other departments, and blocked from `/users`, `/workflows`, `/reports`, and admin writes. | **Strictly department-scoped** across `dashboard.js`, `requests.js` (`GET /`, `GET /:id`, attachment download), `approvals.js` (`GET /pending`), and `workflowEngine.js` (`act()`). |
| **Admin (`ADMIN`)** | Unscoped system-wide visibility across all departments, users, workflows, request types (including inactive), approval history, and audit logs. | Full management of departments (`POST/PUT /departments`), users & roles (`/users`), request types (`/request-types`), versioned workflows (`/workflows`), manual SLA escalation (`POST /approvals/escalate-now`), and reports (`/reports/*`). Can approve/reject/return **only** when a step is assigned to `ADMIN` or escalated to them (never on their own request). | Global (all departments). |

---

## 6. Request Types

All five request types are seeded in `backend/scripts/seed.js`, validated on the backend by `DETAILS_SCHEMAS` in `backend/src/routes/requests.js`, and rendered dynamically in `frontend/src/pages/RequestForm.jsx`.

### 1. On Duty Request (`OD` · Prefix `OD`)
- **Required Fields:**
  - Base: `title` (min 3 chars), `start_date`, `end_date` (`YYYY-MM-DD`, auto-calculates `days`).
  - `details`: `event_name`, `event_date`, `location`, `purpose`, `duration` (all required strings).
  - Config flags: `requires_dates = 1`, `requires_attachment = 1`.
- **Approval Chain:** `Class Advisor` (`CLASS_ADVISOR`, 48h SLA) → `HOD` (`HOD`, 48h SLA) → `Admin` (`ROLE: ADMIN`).
- **Conditions:** None by default (`[]`, applies to all `OD` submissions; `days` conditions supported if configured).
- **On Approve / Reject / Return:**
  - *Approve:* Advances from Class Advisor → HOD → Admin; final approval marks request `APPROVED` and sets `completed_at`.
  - *Reject:* Requires comment (min 3 chars); sets request `REJECTED`, cancels remaining `WAITING` steps, stops workflow.
  - *Return:* Requires comment (min 3 chars); cancels remaining `WAITING` steps, sets request `RETURNED` so the student can edit and resubmit into a new cycle.

### 2. Leave Request (`LEAVE` · Prefix `LR`)
- **Required Fields:**
  - Base: `title`, `start_date`, `end_date` (`YYYY-MM-DD`, auto-calculates `days`).
  - `details`: `leave_type` (`Medical` | `Personal` | `Emergency` | `Other`), `reason` (required string).
  - Config flags: `requires_dates = 1`, `requires_attachment = 0`.
  - **Medical Leave Rule:** When `details.leave_type === 'Medical'`, `POST /api/requests/:id/submit` enforces at least one uploaded attachment (`422: Medical leave needs a supporting document`).
- **Approval Chain:** `Class Advisor` (`CLASS_ADVISOR`, 48h SLA) → `HOD` (`HOD`, 48h SLA).
- **Conditions:** None by default (`[]`; `days` conditions supported via workflow configuration).
- **On Approve / Reject / Return:**
  - *Approve:* Class Advisor → HOD → `APPROVED`.
  - *Reject:* Comment required; stops flow at `REJECTED`.
  - *Return:* Comment required; sets `RETURNED` for student edits and resubmission.

### 3. Event Participation (`EVENT` · Prefix `EP`)
- **Required Fields:**
  - Base: `title`.
  - `details`: `event_name`, `event_date`, `venue`, `organizing_department`, `expected_participants` (positive number), `description`; optional `facilities_required`.
  - Config flags: `requires_dates = 0`, `requires_attachment = 0`.
- **Approval Chain:** `Class Advisor` (`CLASS_ADVISOR`, 48h SLA) → `HOD` (`HOD`, 48h SLA) → `Admin` (`ROLE: ADMIN`).
- **Conditions:** None by default (`[]`).
- **On Approve / Reject / Return:**
  - *Approve:* Walks Class Advisor → HOD → Admin → `APPROVED`.
  - *Reject:* Comment required; stops flow at `REJECTED`.
  - *Return:* Comment required; sets `RETURNED` for student edits and resubmission.

### 4. Fee Concession / Bonafide (`FEE` · Prefix `FC`)
- **Required Fields:**
  - Base: `title`.
  - `details`: `fee_category` (e.g., `Fee payment clarification`, `Fee extension`, `Payment issue`, `Scholarship query`, `Receipt/transaction issue`), `consultation_reason`, `description`.
  - Config flags: `requires_dates = 0`, `requires_attachment = 1`.
- **Approval Chain:** `Class Advisor` (`CLASS_ADVISOR`, 48h SLA) → `Accounts` (`USER: accounts@campusflow.edu`, 48h SLA).
- **Conditions:** None by default (`[]`).
- **On Approve / Reject / Return:**
  - *Approve:* Class Advisor → Accounts Officer → `APPROVED`.
  - *Reject:* Comment required; stops flow at `REJECTED`.
  - *Return:* Comment required; sets `RETURNED` for student edits and resubmission.

### 5. General Request (`GENERAL` · Prefix `GR`)
- **Required Fields:**
  - Base: `title`.
  - `details`: `sub_type` (`Bonafide` | `Course assistance` | `Academic permission` | `Other`), `description`.
  - Config flags: `requires_dates = 0`, `requires_attachment = 0`.
- **Approval Chain:** `Class Advisor` (`CLASS_ADVISOR`, 48h SLA) → `HOD` (`HOD`, 48h SLA).
- **Conditions:** None by default (`[]`).
- **On Approve / Reject / Return:**
  - *Approve:* Class Advisor → HOD → `APPROVED`.
  - *Reject:* Comment required; stops flow at `REJECTED`.
  - *Return:* Comment required; sets `RETURNED` for student edits and resubmission.

---

## 7. Request Status Lifecycle

The `requests.status` ENUM in `001_init.sql` defines nine statuses: `DRAFT`, `SUBMITTED`, `PENDING`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `RETURNED`, `COMPLETED`, and `CANCELLED`.  
*(In the current `workflowEngine.js` implementation, submitting a request transitions directly to `PENDING`, while `SUBMITTED`, `UNDER_REVIEW`, and `COMPLETED` are reserved in the database schema and UI badge mappings.)*

```text
  [Create] ---> DRAFT -----------------+
                  |                    | (Cancel by owner)
                  | (Submit: cycle 1)  v
                  +----------------> PENDING <--------------------+
                                     |   |                        |
                +--------------------+   +--------------------+   |
                | (Final step        | (Any step              | (Any step
                |  APPROVED)         |  REJECTED)             |  RETURNED)
                v                    v                        v   |
            APPROVED              REJECTED                 RETURNED
        (terminal; sets       (terminal; cancels      (owner edits &
         completed_at)         WAITING steps)          resubmits: cycle N+1)
                                                              |
                +---------------------------------------------+
                | (Cancel by owner from DRAFT / PENDING / RETURNED)
                v
            CANCELLED (terminal)
```

### Return-and-Resubmit Cycle
1. While `PENDING`, any assigned approver can return a request (`action: 'RETURNED'`, mandatory comment `>= 3` chars).
2. `act()` marks that step `RETURNED`, cancels any remaining `WAITING` instances in the current cycle, clears `current_step_order`, and sets the request status to `RETURNED`.
3. The student edits the request (`PUT /api/requests/:id`) and calls `POST /api/requests/:id/submit`.
4. `submitRequest()` re-evaluates active workflows, increments `current_cycle` (e.g., cycle `1` → cycle `2`), creates fresh `approval_instances` for all steps in the new cycle, and activates step 1 (`PENDING`).

---

## 8. How the Dynamic Workflow Engine Works

Implemented in `backend/src/services/workflowEngine.js`, `workflowConfig.js`, and `conditions.js`:

1. **Immutable Workflow Versioning:**
   - Each save (`POST /api/workflows` or `PUT /api/workflows/:id`) writes a new `workflow_versions` row (`version_no = N+1`) with its own `workflow_conditions` and `workflow_steps`, then updates `workflows.current_version_id`.
   - Submitted requests pin `workflow_id` and `workflow_version_id`, so editing a workflow never disrupts in-flight requests.
2. **Condition Matching (`days`):**
   - `conditions.js` evaluates all conditions with logical `AND` on `request.days` using `eq`, `gt`, `gte`, `lt`, `lte`, or `between`.
   - Requests with `days === null` never match a `days` condition; workflows with `0` conditions match every request of that type.
   - `selectWorkflow()` picks the matching active workflow with highest `priority` first, then most conditions (`conditions.length`), then lowest `id`.
3. **Class Advisor & HOD Resolution (with Fallbacks):**
   - `USER`: assigns `approver_user_id`.
   - `ROLE`: assigns `approver_role_id` (any active user with that role can act).
   - `CLASS_ADVISOR`: looks up the requester's `users.class_advisor_id`; if `NULL`, **falls back to `hodOf()`**.
   - `HOD`: finds the first active `HOD` in the requester's `department_id`; if no department or no active HOD exists, **falls back to the `ADMIN` role**.
4. **Sequential Step Activation & Self-Approval Skip:**
   - All steps in a cycle are inserted as `WAITING`, and `activateFrom()` advances from step `1`.
   - If a step resolves to `userId === req.requester_id`, it is automatically marked `SKIPPED`, logged in `approval_actions`, and activation advances to the next step.
   - When no `WAITING` steps remain, the request becomes `APPROVED` with `completed_at = NOW()`.
5. **SLA Escalation:**
   - When a step becomes `PENDING` and has `escalation_hours`, `due_at` is set to `NOW() + escalation_hours`.
   - `server.js` runs `escalateOverdue()` every `ESCALATION_INTERVAL_SEC` seconds (default `60`); Admins can also trigger `POST /api/approvals/escalate-now`.
   - Overdue un-escalated `PENDING` instances are reassigned to `step.escalate_to_user_id` (or the `ADMIN` role if unset), flagged `escalated = 1`, logged as `ESCALATED`, and notified.
6. **Concurrency Control:**
   - Database transactions run at `READ COMMITTED` (`withTx` in `db.js`).
   - `submitRequest()`, `act()`, `cancelRequest()`, and `escalateOne()` acquire a pessimistic row lock (`SELECT * FROM requests WHERE id = ? FOR UPDATE`), re-check `inst.status === 'PENDING'`, and execute `UPDATE approval_instances ... WHERE id=? AND status='PENDING'`.
   - `UNIQUE KEY uq_instance (request_id, cycle_no, step_order)` prevents duplicate step rows.

---

## 9. Database Tables & Relationships

Defined in `backend/database/migrations/001_init.sql` (14 tables):

- `roles` (`1 — *` `users`): role names (`STUDENT`, `FACULTY`, `HOD`, `ADMIN`).
- `departments` (`1 — *` `users`, `1 — *` `requests`): department `name`, `code`, `is_active`.
- `users`: belongs to `roles` (`role_id`), optionally belongs to `departments` (`department_id`), and optionally self-references `users` (`class_advisor_id`).
- `request_types` (`1 — *` `workflows`, `1 — *` `requests`): `name`, `code`, `number_prefix`, `requires_dates`, `requires_attachment`, `is_active`.
- `workflows` (`1 — *` `workflow_versions`): belongs to `request_types` (`request_type_id`), `created_by` → `users`.
- `workflow_versions` (`1 — *` `workflow_conditions`, `1 — *` `workflow_steps`): immutable snapshots per workflow edit (`UNIQUE(workflow_id, version_no)`).
- `workflow_conditions`: `field` (`'days'`), `operator`, `value`, `value2` belonging to `workflow_versions`.
- `workflow_steps`: `step_order`, `name`, `approver_type`, `approver_user_id`, `approver_role_id`, `escalation_hours`, `escalate_to_user_id` belonging to `workflow_versions`.
- `requests`: references `request_types`, `users` (`requester_id`), `departments`, `workflows`, and `workflow_versions` (pinned). Stores `details` (`JSON`), `start_date`, `end_date`, `days`, `status`, `current_cycle`, `current_step_order`.
- `request_attachments`: files linked to `requests` (`ON DELETE CASCADE`) and `users` (`uploaded_by`, `verified_by`).
- `approval_instances`: per-cycle, per-step execution state (`UNIQUE(request_id, cycle_no, step_order)`), referencing `requests` and `workflow_steps`.
- `approval_actions`: immutable timeline of `SUBMITTED`, `APPROVED`, `REJECTED`, `RETURNED`, `CANCELLED`, `ESCALATED`, `SKIPPED`, `COMPLETED` events per request/instance/actor.
- `notifications`: in-app user alerts tied to `users` and `requests` (`ON DELETE CASCADE`).
- `audit_logs`: system-wide JSON audit trail (`user_id`, `action`, `entity_type`, `entity_id`, `details`, `ip_address`).

---

## 10. Authentication & Security

- **JWT & Live Account Re-Check:** `POST /api/auth/login` and `POST /api/auth/register` issue signed JWTs (`JWT_SECRET`, `JWT_EXPIRES_IN`). `authenticate` (`backend/src/middleware/auth.js`) verifies the token and reloads the user from MySQL on every request so deactivated users (`is_active = 0`) lose access immediately (`401`). `password_hash` is never selected or returned in API responses.
- **Password Hashing:** `bcryptjs` with 10 salt rounds in `auth.js`, `users.js`, and `seed.js`.
- **Self-Registration Guard:** `POST /api/auth/register` ignores any client-supplied role and always assigns the `STUDENT` role after verifying an active `department_id` and unique `email` / `register_no`.
- **Rate Limiting & Headers:** `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })`, `cors` allow-listed by `CLIENT_URL`, JSON body limit `1mb`, and `express-rate-limit` on `/api/auth/login` (`100` req / `15` min) and `/api/auth/register` (`30` req / `15` min).
- **Input & SQL Safety:** Zod schema validation (`validate.js` and `DETAILS_SCHEMAS`) on every write endpoint; parameterized `mysql2` queries throughout.
- **File Upload Safety:** `backend/src/middleware/upload.js` restricts uploads to max `5` files, `5 MB` each, whitelisted extensions (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.txt`), stored under UUID filenames.
- **Authorization Guards:** Role guards (`authorize(...)`), requester-only edit/submit/cancel checks, no self-approval (`req.requester_id === user.id` → `403`), assignee verification (`canAct`), and HOD department isolation.

---

## 11. Windows Setup, Demo Logins & Commands

### Prerequisites
- **Node.js** `18+`
- **MySQL 8+** running locally on `127.0.0.1:3306`

### 1. Configure `backend/.env`

Create or update `backend/.env` (PowerShell):

```env
PORT=5000
NODE_ENV=development

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=campusflow

JWT_SECRET=your_long_random_secret
JWT_EXPIRES_IN=8h

CLIENT_URL=http://localhost:5173
UPLOAD_DIR=uploads
ESCALATION_INTERVAL_SEC=60
```

### 2. Backend Setup & Run (Terminal 1)

```powershell
cd backend
npm install
npm run setup    # Runs migrate.js + seed.js (creates campusflow DB, 14 tables & demo data)
npm run dev      # Starts API on http://localhost:5000 (Swagger UI at /api-docs)
```

### 3. Frontend Setup & Run (Terminal 2)

```powershell
cd frontend
npm install
npm run dev      # Starts Vite dev server on http://localhost:5173 (proxies /api -> :5000)
```

### Demo Logins (Password: `{{demoPassword}}`)

| Role | Email | Notes |
|---|---|---|
| Admin (`ADMIN`) | `admin@campusflow.edu` | Dr. Rajesh Kumar — Principal / System Admin |
| HOD (`HOD`) | `hod.cse@campusflow.edu` | Dr. Meenakshi S — HOD (CSE) |
| Faculty (`FACULTY`) | `advisor.cse@campusflow.edu` | Prof. Arjun Nair — CSE Class Advisor |
| Faculty (`FACULTY`) | `accounts@campusflow.edu` | Farhan Ali — Accounts Officer (`FEE` second step) |
| Student (`STUDENT`) | `karthick@campusflow.edu` | Karthick S (`21CS101`, CSE Year 3, Sec A) |
| Student (`STUDENT`) | `student2@campusflow.edu` | Ananya R (`21CS102`, CSE Year 3, Sec A) |

### Test Commands

```powershell
cd backend

# 1. Unit tests (no DB or running API required)
npm test

# 2. Live API test suites (start backend first with `npm start` or `npm run dev`)
node --test tests/access.test.js
node --test tests/flow.test.js
npm run test:e2e
```

---

## 12. Testing Summary

| Suite | File | Scope |
|---|---|---|
| **Unit Tests** | `backend/tests/unit/conditions.test.js` | `4` tests covering `days` condition operators (`eq`, `gt`, `gte`, `lt`, `lte`, `between`), AND-combination, missing fields, and workflow selection by priority & specificity. |
| **Access Control Tests** | `backend/tests/access.test.js` | `12` test blocks verifying `401` on missing/fake tokens & bad passwords, `403` role restrictions for Student/Advisor/HOD, `200` Admin endpoints, cross-student isolation, self-approval rejection, wrong-assignee block, zero `password_hash` leaks, and CSE/ECE department scoping for HOD vs Admin. |
| **Approval Flow Tests** | `backend/tests/flow.test.js` | `9` test blocks verifying end-to-end chains (`LEAVE`, `OD`, `EVENT`, `FEE`, `GENERAL`), `details` Zod validation, Medical leave mandatory attachment check, `REJECTED` stopping workflow (`409` on resubmit), and `RETURNED` → edit → resubmit (`cycle 2` → `APPROVED`). |
| **E2E Workflow Tests** | `backend/tests/e2e/workflow.e2e.test.js` | `7` test blocks covering auth/RBAC, `FEE` and `OD` approval chains, rejection/return cycles, `5` concurrent approvals (`1` × `200`, `4` × `409`), wrong-approver block, and workflow versioning pin isolation. |

---

## Credits

CampusFlow is adapted from the open-source project workflow-approval-system by Sreerag-T, used with the author's permission. Changes: college domain, departments, class advisor and HOD approver resolution, category-specific forms, department scoping, access and flow tests.
