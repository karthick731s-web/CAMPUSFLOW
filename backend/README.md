# CampusFlow Backend API

REST API for **CampusOPS** (Smart College Student Request & Approval Management System). Handles JWT authentication, student self-registration, department-scoped RBAC, dynamic versioned approval workflows, category-specific request validation, file attachments, SLA escalation, notifications, and audit logging.

---

## 1. Tech Stack

- **Runtime & Framework:** Node.js (`>=18`), Express `4.19.2`, `express-async-errors`
- **Database:** MySQL 8 via `mysql2` (`3.11.0`, promise pool + `READ COMMITTED` transactions)
- **Auth & Security:** `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit`
- **Validation & Uploads:** `zod`, `multer` (disk storage)
- **Docs & Logging:** `swagger-ui-express`, `morgan`, `dotenv`
- **Testing:** Node.js built-in test runner (`node --test`) + native `fetch`

---

## 2. Folder Structure

```text
backend/
├── .env                                  # Local environment variables (DB, JWT, CORS, uploads, SLA timer)
├── .gitignore                            # Ignores node_modules, .env, and uploads/*
├── README.md                             # Backend API documentation (this file)
├── package.json                          # Dependencies and npm scripts
├── package-lock.json                     # Locked dependency tree
├── database/
│   └── migrations/
│       └── 001_init.sql                  # Full MySQL 8 DDL creating all 14 tables and foreign keys
├── scripts/
│   ├── generatePostman.js                # Generates ../postman/Workflow_Approval.postman_collection.json from apiSpec.js
│   ├── migrate.js                        # Creates DB if permitted and runs unapplied SQL files in database/migrations/
│   └── seed.js                           # Seeds 4 roles, 2 departments, 6 users, 5 request types, 5 workflows, and 8 sample requests
├── src/
│   ├── app.js                            # Configures Express middleware, rate limiters, API routes, Swagger UI, and error handlers
│   ├── server.js                         # Starts the HTTP server and schedules the SLA escalation background interval
│   ├── config/
│   │   ├── db.js                         # Creates UTC MySQL pool (decimalNumbers enabled) and READ COMMITTED withTx() helper
│   │   └── swagger.js                    # Builds OpenAPI 3.0.3 JSON spec from src/docs/apiSpec.js
│   ├── docs/
│   │   └── apiSpec.js                    # Single source of truth for Swagger UI and the Postman collection generator
│   ├── middleware/
│   │   ├── auth.js                       # Exports ROLES, authenticate() (JWT + live DB active check), and authorize(...roles)
│   │   ├── error.js                      # Maps HttpError, ER_DUP_ENTRY (409), deadlocks (409), Multer errors (422), and 404/500
│   │   ├── upload.js                     # Multer config (5 MB max, 5 files max, extension whitelist, UUID filenames in UPLOAD_DIR)
│   │   └── validate.js                   # Express middleware running Zod safeParse on req.body and throwing 422 on errors
│   ├── routes/
│   │   ├── approvals.js                  # Pending queue, personal history, approve/reject/return action, and manual escalation
│   │   ├── auth.js                       # Login, student registration, public active departments list, and /me profile
│   │   ├── dashboard.js                  # Role- and department-scoped counts, monthly/type charts, pending tasks, and recent activity
│   │   ├── departments.js                # Authenticated department listing and Admin create/update endpoints
│   │   ├── notifications.js              # User notification feed with unread count and mark-read endpoints
│   │   ├── reports.js                    # Admin-only approval history and audit log reports
│   │   ├── requests.js                   # Request CRUD, submit, cancel, attachment upload/delete/download, and category validation
│   │   ├── requestTypes.js               # Request type listing and Admin create/update endpoints
│   │   ├── users.js                      # Admin-only role listing and user CRUD
│   │   └── workflows.js                  # Admin-only workflow CRUD, version history, and activate/deactivate endpoints
│   ├── services/
│   │   ├── conditions.js                 # Pure functions matchesConditions() and selectWorkflow() for days-based routing
│   │   ├── workflowConfig.js             # Creates immutable workflow versions and loads conditions/steps with approver names
│   │   └── workflowEngine.js             # Executes submit, step resolution, approve/reject/return, cancel, and SLA escalation
│   └── utils/
│       ├── errors.js                     # HttpError(status, message, details) custom error class
│       └── helpers.js                    # DB helpers audit(), notify(), and notifyRole()
└── tests/
    ├── access.test.js                    # 12 test blocks verifying auth, RBAC, ownership, password_hash hiding, and HOD dept scoping
    ├── flow.test.js                      # 9 test blocks verifying all 5 chains, details/attachment checks, reject, and return->cycle 2
    ├── e2e/
    │   └── workflow.e2e.test.js          # 7 E2E tests covering auth, chains, concurrency (5 parallel approvals), and versioning
    └── unit/
        └── conditions.test.js            # 4 pure unit tests for days condition operators and workflow selection priority
```

---

## 3. Environment Variables (`backend/.env`)

| Variable | Default in Code | Purpose |
|---|---|---|
| `PORT` | `5000` | HTTP port Express listens on (`src/server.js`). |
| `NODE_ENV` | — | Runtime mode; disables `morgan('dev')` request logging when set to `test`. |
| `DB_HOST` | `127.0.0.1` | MySQL host (`src/config/db.js`, `scripts/migrate.js`). |
| `DB_PORT` | `3306` | MySQL TCP port. |
| `DB_USER` | — | MySQL username. |
| `DB_PASSWORD` | — | MySQL password. |
| `DB_NAME` | `campusflow` | Target database name. |
| `DB_SSL` | `undefined` | Set to `true` to connect with `{ rejectUnauthorized: false }` TLS (for hosted MySQL). |
| `JWT_SECRET` | — | Secret key used to sign and verify Bearer JWT tokens. |
| `JWT_EXPIRES_IN` | `8h` | JWT expiration duration passed to `jwt.sign()`. |
| `CLIENT_URL` | `http://localhost:5173` | Comma-separated origin allow-list for CORS (`src/app.js`). |
| `UPLOAD_DIR` | `uploads` | Directory (resolved relative to `process.cwd()`) for request attachments (`src/middleware/upload.js`). |
| `ESCALATION_INTERVAL_SEC` | `60` | Interval in seconds between automatic `escalateOverdue()` runs (`src/server.js`). |

---

## 4. npm Scripts (`backend/package.json`)

| Script | Command | Purpose |
|---|---|---|
| `npm start` | `node src/server.js` | Starts the API server and escalation timer. |
| `npm run dev` | `nodemon src/server.js` | Starts the API server with auto-reload on file changes. |
| `npm run migrate` | `node scripts/migrate.js` | Applies pending SQL migrations from `database/migrations/`. |
| `npm run seed` | `node scripts/seed.js` | Inserts demo roles, departments, users, request types, workflows, and requests. |
| `npm run setup` | `node scripts/migrate.js && node scripts/seed.js` | Runs migration followed by seeding in one step. |
| `npm run postman` | `node scripts/generatePostman.js` | Regenerates `../postman/Workflow_Approval.postman_collection.json` from `src/docs/apiSpec.js`. |
| `npm test` | `node --test tests/unit/conditions.test.js` | Runs pure unit tests (no database or running server needed). |
| `npm run test:e2e` | `node --test tests/e2e/workflow.e2e.test.js` | Runs E2E workflow tests against a running API. |

---

## 5. How `migrate` and `seed` Work

### `scripts/migrate.js`
1. Opens a temporary MySQL connection without a database selected and runs `CREATE DATABASE IF NOT EXISTS <DB_NAME> CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci` (if hosted MySQL disallows `CREATE DATABASE`, it logs and continues).
2. Connects to `<DB_NAME>` with `multipleStatements: true` and ensures `schema_migrations (name, applied_at)` exists.
3. Reads `.sql` files in `database/migrations/` sorted alphabetically, skips any filename already recorded in `schema_migrations`, executes the file, and inserts its filename into `schema_migrations`.

### `scripts/seed.js`
1. Checks `SELECT COUNT(*) AS c FROM roles`. If `c > 0`, it logs `Database already seeded - skipping.` and exits without modifying data.
2. Otherwise runs a single transaction (`withTx`) that inserts:
   - **Roles:** `STUDENT`, `FACULTY`, `HOD`, `ADMIN`
   - **Departments:** `Computer Science & Engineering` (`CSE`), `Electronics & Communication Engineering` (`ECE`)
   - **Users** (all password `{{demoPassword}}`, `bcryptjs` cost `10`):
     - `admin@campusflow.edu` (`ADMIN`)
     - `hod.cse@campusflow.edu` (`HOD`, CSE)
     - `advisor.cse@campusflow.edu` (`FACULTY`, CSE)
     - `accounts@campusflow.edu` (`FACULTY`, no department)
     - `karthick@campusflow.edu` (`STUDENT`, CSE, advisor `advisor.cse`, reg `21CS101`)
     - `student2@campusflow.edu` (`STUDENT`, CSE, advisor `advisor.cse`, reg `21CS102`)
   - **Request Types:** `OD`, `LEAVE`, `EVENT`, `FEE`, `GENERAL`
   - **Workflows:** 5 default active workflows (`Leave Approval`, `On-Duty Approval`, `Event Participation Approval`, `Fee Concession Approval`, `General Request Approval`)
   - **Sample Requests:** 8 seeded requests exercising `PENDING`, `APPROVED`, `RETURNED`, `REJECTED`, `CANCELLED`, and `DRAFT`.

---

## 6. API Endpoints

Base prefix for API routes is `/api` (except Swagger docs at `/api-docs` and `/api-docs.json`).

| Method | Path | Role Allowed | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ status: 'ok', time }` health status. |
| `GET` | `/api-docs` | Public | Serves Swagger UI. |
| `GET` | `/api-docs.json` | Public | Serves raw OpenAPI 3.0.3 JSON specification. |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticates credentials, logs `LOGIN`, returns `{ token, user }`. |
| `POST` | `/api/auth/register` | Public (rate-limited) | Registers a `STUDENT` user (`department_id` & `register_no` required), logs `REGISTER`, returns `201` `{ token, user }`. |
| `GET` | `/api/auth/departments` | Public | Lists active departments (`id`, `name`, `code`) for registration. |
| `GET` | `/api/auth/me` | Any logged-in user | Returns `{ id, name, email, role, department_id }` for the current token. |
| `GET` | `/api/departments` | Any logged-in user | Lists active departments (all departments including inactive for `ADMIN`). |
| `POST` | `/api/departments` | `ADMIN` | Creates a department (`name`, `code`, `is_active`). |
| `PUT` | `/api/departments/:id` | `ADMIN` | Updates a department. |
| `GET` | `/api/users/roles` | `ADMIN` | Lists all roles (`id`, `name`). |
| `GET` | `/api/users` | `ADMIN` | Lists all users with role, department, and class advisor names (no `password_hash`). |
| `POST` | `/api/users` | `ADMIN` | Creates a user (hashes password, logs `USER_CREATED`). |
| `PUT` | `/api/users/:id` | `ADMIN` | Updates user fields, active status, and optional new password. |
| `GET` | `/api/request-types` | Any logged-in user | Lists active request types (all types including inactive for `ADMIN`). |
| `POST` | `/api/request-types` | `ADMIN` | Creates a request type. |
| `PUT` | `/api/request-types/:id` | `ADMIN` | Updates a request type. |
| `GET` | `/api/workflows` | `ADMIN` | Lists workflows with their current version's `conditions` and `steps`. |
| `GET` | `/api/workflows/:id/versions` | `ADMIN` | Lists all immutable versions of a workflow with pinned request counts. |
| `POST` | `/api/workflows` | `ADMIN` | Creates a workflow and its version `1`. |
| `PUT` | `/api/workflows/:id` | `ADMIN` | Updates workflow metadata and creates immutable version `N+1`. |
| `PATCH` | `/api/workflows/:id/status` | `ADMIN` | Activates or deactivates a workflow (`{ is_active }`). |
| `GET` | `/api/requests` | Any logged-in user | Paginated request list (`status`, `type`, `q`, `mine`, `page`, `limit`). `ADMIN` sees all; `HOD` sees own department; others see own. |
| `POST` | `/api/requests` | Any logged-in user | Creates a `DRAFT` request with category `details` validation and generated `request_no`. |
| `GET` | `/api/requests/:id` | Owner, `ADMIN`, dept `HOD`, or task/past actor | Returns request detail, instances, action history, attachments, and UI `permissions`. |
| `PUT` | `/api/requests/:id` | Owner (`DRAFT` or `RETURNED`) | Updates an editable request. |
| `POST` | `/api/requests/:id/submit` | Owner (`DRAFT` or `RETURNED`) | Validates Medical leave attachment rule, selects workflow, and starts cycle `N+1`. |
| `POST` | `/api/requests/:id/cancel` | Owner (`DRAFT`, `PENDING`, or `RETURNED`) | Cancels the request and any `WAITING`/`PENDING` instances. |
| `POST` | `/api/requests/:id/attachments` | Owner (`DRAFT` or `RETURNED`) | Uploads up to 5 files (`multipart/form-data`, field name `files`). |
| `DELETE` | `/api/requests/:id/attachments/:attId` | Owner (`DRAFT` or `RETURNED`) | Deletes an attachment record and local file. |
| `GET` | `/api/requests/:id/attachments/:attId/download` | Users allowed by `canView` | Downloads the stored attachment with its original filename. |
| `GET` | `/api/approvals/pending` | `FACULTY`, `HOD`, `ADMIN` | Lists `PENDING` approval tasks assigned to the user/role (`HOD` is department-scoped). |
| `GET` | `/api/approvals/history` | `FACULTY`, `HOD`, `ADMIN` | Lists up to 200 past `APPROVED`/`REJECTED`/`RETURNED` actions by the current user. |
| `POST` | `/api/approvals/:id/action` | `FACULTY`, `HOD`, `ADMIN` | Executes `APPROVED`, `REJECTED`, or `RETURNED` on a `PENDING` approval instance. |
| `POST` | `/api/approvals/escalate-now` | `ADMIN` | Immediately runs `escalateOverdue()` across all overdue `PENDING` steps. |
| `GET` | `/api/dashboard` | Any logged-in user | Returns scoped `stats`, `byType`, `monthly`, `myTasks`, and `recent` actions. |
| `GET` | `/api/notifications` | Any logged-in user | Returns latest 30 notifications and `unread` count. |
| `POST` | `/api/notifications/read-all` | Any logged-in user | Marks all notifications read for the current user. |
| `PATCH` | `/api/notifications/:id/read` | Any logged-in user | Marks a single notification read for the current user. |
| `GET` | `/api/reports/approval-history` | `ADMIN` | Returns latest 300 approval actions system-wide. |
| `GET` | `/api/reports/audit-logs` | `ADMIN` | Returns latest 300 `audit_logs` rows system-wide. |

---

## 7. Request Creation Body Examples (`POST /api/requests`)

Look up `request_type_id` from `GET /api/request-types`. Every request also accepts an optional `description` string (`max 2000`).

### 1. On Duty (`OD`)
```json
{
  "request_type_id": 1,
  "title": "Smart India Hackathon On-Duty",
  "description": "Participating in grand finale",
  "start_date": "2026-12-26",
  "end_date": "2026-12-28",
  "details": {
    "event_name": "Smart India Hackathon",
    "event_date": "2026-12-26",
    "location": "IIT Madras",
    "purpose": "Representing college team in finals",
    "duration": "3 days"
  }
}
```

### 2. Leave (`LEAVE`)
*(If `leave_type` is `"Medical"`, upload at least one file via `POST /api/requests/:id/attachments` before calling `POST /api/requests/:id/submit`.)*
```json
{
  "request_type_id": 2,
  "title": "Medical Leave",
  "start_date": "2026-12-18",
  "end_date": "2026-12-20",
  "details": {
    "leave_type": "Medical",
    "reason": "Down with viral fever; advised rest"
  }
}
```

### 3. Event Participation (`EVENT`)
```json
{
  "request_type_id": 3,
  "title": "Inter-College Technical Symposium",
  "details": {
    "event_name": "TechFest 2026",
    "event_date": "2026-12-22",
    "venue": "Main Auditorium",
    "organizing_department": "CSE",
    "expected_participants": 120,
    "description": "Coding contest and paper presentation",
    "facilities_required": "Projector and PA system"
  }
}
```

### 4. Fee Concession / Bonafide (`FEE`)
```json
{
  "request_type_id": 4,
  "title": "Semester Fee Extension Request",
  "details": {
    "fee_category": "Fee extension",
    "consultation_reason": "Awaiting education loan disbursement",
    "description": "Requesting 15-day extension for tuition payment"
  }
}
```

### 5. General Request (`GENERAL`)
```json
{
  "request_type_id": 5,
  "title": "Bonafide Certificate for Passport",
  "details": {
    "sub_type": "Bonafide",
    "description": "Required for passport renewal application"
  }
}
```

---

## 8. Workflow Engine Step by Step

Implemented across `src/services/workflowEngine.js`, `src/services/workflowConfig.js`, and `src/services/conditions.js`:

1. **Selection (`submitRequest` + `selectWorkflow`):**
   - Loads active workflows (`is_active = 1` and `current_version_id IS NOT NULL`) for `request_type_id` along with their current version's `workflow_conditions`.
   - `matchesConditions()` evaluates all conditions with logical `AND` against `request.days` using `eq`, `gt`, `gte`, `lt`, `lte`, or `between` (missing/null `days` never matches a condition).
   - `selectWorkflow()` sorts matching workflows by `priority DESC`, then `conditions.length DESC`, then `id ASC`, picking the first match (or throwing `422` if none match).
2. **Execution (`submitRequest` + `activateFrom` + `act`):**
   - Increments `current_cycle` (`req.current_cycle + 1`), inserts one `approval_instances` row per step (`status = 'WAITING'`), updates `requests` (`status = 'PENDING'`, pins `workflow_id` and `workflow_version_id`), logs `SUBMITTED`, and calls `activateFrom(conn, req, 1)`.
   - `activateFrom()` finds the next `WAITING` instance and resolves its assignee:
     - `USER` → `approver_user_id`
     - `ROLE` → `approver_role_id`
     - `CLASS_ADVISOR` → requester's `class_advisor_id`, falling back to `hodOf()` if unset
     - `HOD` → first active `HOD` in requester's `department_id`, falling back to `ADMIN` role if none exists
   - If the resolved `userId` equals `req.requester_id`, the step is marked `SKIPPED`, logged in `approval_actions`, and `activateFrom()` continues to `step_order + 1`.
   - Otherwise, the step becomes `PENDING` with `due_at = NOW() + escalation_hours` (if configured), `requests.current_step_order` updates, and notifications are inserted.
   - When `act()` receives `APPROVED` and no `WAITING` steps remain, `activateFrom()` sets `requests.status = 'APPROVED'` and `completed_at = NOW()`.
   - When `act()` receives `REJECTED` or `RETURNED`, remaining `WAITING` steps are marked `CANCELLED`, `current_step_order` becomes `NULL`, and the request becomes `REJECTED` (terminal, sets `completed_at`) or `RETURNED` (`completed_at = NULL`, editable and re-submittable).
3. **Versioning (`workflowConfig.js`):**
   - `createWorkflow()` and `PUT /api/workflows/:id` call `saveVersion()`, inserting a new `workflow_versions` row (`version_no = MAX + 1`) and updating `workflows.current_version_id`.
   - Existing in-flight requests retain their pinned `workflow_version_id`; only new submissions (and `RETURNED` resubmissions) pick up the latest active workflow version.
4. **Escalation (`escalateOverdue` + `escalateOne`):**
   - Queries `approval_instances WHERE status='PENDING' AND escalated=0 AND due_at IS NOT NULL AND due_at < NOW()`.
   - Locks the parent request row and instance row, confirms it is still `PENDING`, un-escalated, and overdue, then reassigns to `step.escalate_to_user_id` (or the `ADMIN` role if unset), marks `escalated = 1`, clears `due_at`, logs `ESCALATED`, and notifies both the new assignee and requester.
5. **Concurrency (`withTx` + `lockRequest`):**
   - `withTx()` sets `SET TRANSACTION ISOLATION LEVEL READ COMMITTED`.
   - `submitRequest()`, `act()`, `cancelRequest()`, and `escalateOne()` lock the parent request row with `SELECT * FROM requests WHERE id = ? FOR UPDATE`, serializing concurrent actions on the same request.
   - `act()` also uses `SELECT ... FOR UPDATE` on the instance and a conditional `UPDATE approval_instances ... WHERE id=? AND status='PENDING'`, returning `409` if `affectedRows !== 1`.
   - `UNIQUE KEY uq_instance (request_id, cycle_no, step_order)` prevents duplicate step rows.

---

## 9. HTTP Error Codes

Handled in `src/middleware/error.js` and thrown via `HttpError` (`src/utils/errors.js`):

| Status | Meaning & Where Used |
|---|---|
| `401` | Unauthenticated: missing Bearer header, invalid/expired JWT, deactivated/missing user (`middleware/auth.js`), or wrong login email/password (`routes/auth.js`). |
| `403` | Forbidden: role lacks permission (`authorize`), account deactivated on login, non-owner editing/submitting/cancelling, unauthorized `canView`, acting on own request, acting on an unassigned task, or `HOD` accessing/acting on another department's request. |
| `409` | Conflict: `ER_DUP_ENTRY` (e.g. duplicate email, `register_no`, or department/type code), `ER_LOCK_DEADLOCK` / `ER_LOCK_WAIT_TIMEOUT`, concurrent or duplicate approval (`This approval has already been processed`), submitting/editing/cancelling a request in an invalid status, or duplicate email/`register_no` on `/auth/register`. |
| `422` | Validation / Business Rule Error: Zod `validate()` failure, invalid `DETAILS_SCHEMAS` payload, missing dates or `end_date < start_date`, missing Medical leave attachment on submit, no matching active workflow or empty steps, invalid/inactive department on register, self-referencing `class_advisor_id`, self-deactivation in `PUT /users/:id`, or `MulterError` / disallowed file extension. |

*(Missing resources throw `404`; unmatched routes return `404`; unexpected errors return `500`.)*

---

## 10. Security Measures

- **Password Hashing:** `bcryptjs` with 10 salt rounds (`auth.js`, `users.js`, `seed.js`). `password_hash` is never queried in `GET /users` or returned by any API route.
- **JWT & Immediate Deactivation:** `authenticate` re-queries `users` on every request and rejects inactive accounts (`is_active = 0`).
- **Role-Locked Registration:** `POST /api/auth/register` never accepts a `role_id` from request input; it always resolves and assigns the `STUDENT` role.
- **HTTP Hardening:** `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })`, `cors` allow-list (`CLIENT_URL`), `express.json({ limit: '1mb' })`, `trust proxy` enabled, and `express-rate-limit` on `/api/auth/login` (`100` req / `15` min) and `/api/auth/register` (`30` req / `15` min).
- **SQL & Input Safety:** Parameterized `mysql2` queries (`?` placeholders) and strict Zod validation on all JSON payloads.
- **Upload Safety:** Multer caps uploads at `5` files and `5 MB` per file, validates extensions (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.txt`), and stores files under random UUID names.
- **Strict Workflow Guards:** Enforces `req.requester_id !== user.id` (no self-approval), `canAct()` assignee checks, and `HOD` department isolation.

---

## 11. Running Tests

```powershell
cd backend

# 1. Pure unit tests (no DB or running server needed)
npm test

# 2. Live API test suites (ensure backend is running on http://localhost:5000)
node --test tests/access.test.js
node --test tests/flow.test.js
npm run test:e2e
```

To target a non-default API URL, set `API_URL` before running the live suites (e.g., `$env:API_URL="http://localhost:5000/api"`).

---

## 12. Swagger & Postman Usage

- **Swagger UI:** Start the backend and open `http://localhost:5000/api-docs` (raw OpenAPI JSON at `http://localhost:5000/api-docs.json`). Click **Authorize** and paste the JWT returned by `POST /api/auth/login`.
- **Postman Collection:** Generated from the same `src/docs/apiSpec.js` specification used by Swagger:
  ```powershell
  cd backend
  npm run postman
  ```
  Import `postman/Workflow_Approval.postman_collection.json` into Postman and run **Auth → POST /auth/login** first; its test script automatically saves `token` to the collection variables.
