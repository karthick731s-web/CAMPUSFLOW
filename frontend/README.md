# CampusFlow Frontend

React 18 single-page application for **CampusFlow** (Smart College Student Request & Approval Management System). Provides student request creation and tracking, category-specific forms, faculty/HOD/Admin approval queues, and Admin configuration panels for workflows, request types, and users.

---

## 1. Tech Stack

- **UI & Bundler:** React `18.3.1`, React DOM `18.3.1`, Vite `5.4.8` (`@vitejs/plugin-react` `4.3.1`)
- **State & Data Fetching:** Redux Toolkit `2.2.7` + RTK Query, `react-redux` `9.1.2`, Axios `1.7.7`
- **Routing:** React Router `6.26.2` (`react-router-dom`)
- **Charts, Icons & Alerts:** Recharts `2.12.7`, Lucide React `0.446.0`, `react-hot-toast` `2.4.1`
- **Typography:** Google Fonts `Manrope` (`400`, `500`, `600`, `700`, `800`) loaded in `index.html`

---

## 2. Folder Structure

```text
frontend/
├── .gitignore                            # Ignores node_modules, dist, and .env
├── README.md                             # Frontend application documentation (this file)
├── index.html                            # HTML shell loading Manrope font and mounting /src/main.jsx
├── package.json                          # Frontend dependencies and Vite npm scripts
├── package-lock.json                     # Locked dependency tree
├── vercel.json                           # SPA rewrite rule redirecting all routes to /index.html
├── vite.config.js                        # Vite dev server on port 5173 with /api proxy to http://localhost:5000
└── src/
    ├── App.jsx                           # Top-level route definitions and role-based ProtectedRoute wrappers
    ├── main.jsx                          # Renders App inside React.StrictMode, Redux Provider, BrowserRouter, and Toaster
    ├── styles.css                        # CSS design tokens (:root), layout shell, cards, rail, timeline, and responsive rules
    ├── utils.js                          # Date formatters, ROLE_LABELS, condition operators, and workflow step describers
    ├── api/
    │   ├── apiSlice.js                   # RTK Query API slice defining endpoints, cache tags, and exported hooks
    │   └── http.js                       # Axios instance using VITE_API_URL, Bearer token header, and 401 auto-logout interceptor
    ├── components/
    │   ├── Layout.jsx                    # Authenticated shell with role-filtered sidebar, 30s notification polling popover, and sign-out
    │   ├── ProtectedRoute.jsx            # Redirects unauthenticated users to /login and unauthorized roles to /dashboard
    │   └── ui.jsx                        # Shared UI primitives: StatusBadge, Spinner, Empty, PageHead, Modal, Field, ApprovalRail, MiniRail, Pager
    ├── pages/
    │   ├── Approvals.jsx                 # Pending approvals queue (30s polling) and personal approval decision history
    │   ├── Dashboard.jsx                 # Role-scoped stat cards, Recharts pie/bar charts, pending tasks, and recent activity
    │   ├── Login.jsx                     # Email/password sign-in, quick demo chips, and Register link
    │   ├── Register.jsx                  # Public student self-registration form with live active department dropdown
    │   ├── Reports.jsx                   # Admin-only tabbed view of system approval history and audit logs
    │   ├── RequestDetail.jsx             # Request summary, attachments download, ApprovalRail per cycle, decision panel, and timeline
    │   ├── RequestForm.jsx               # New/Edit request form with dynamic category fields, day counter, and file uploads
    │   ├── Requests.jsx                  # Searchable, filterable, and paginated requests table
    │   ├── RequestTypes.jsx              # Admin CRUD table and modal for request types
    │   ├── Users.jsx                     # Admin CRUD table and modal for users, roles, departments, and class advisors
    │   └── Workflows.jsx                 # Admin workflow builder, days conditions, step SLA config, version history, and escalation trigger
    └── store/
        ├── authSlice.js                  # Redux auth slice storing JWT token and user in state and localStorage
        └── index.js                      # Configures Redux store with auth + RTK Query middleware and resetApiOnLogout()
```

---

## 3. Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_URL` | `'/api'` | Base URL for the Axios instance in `src/api/http.js`. Leave unset in local dev so Vite proxies `/api` to `http://localhost:5000`; set to the full API base URL (e.g., `https://<backend>/api`) in production builds. |

---

## 4. npm Scripts (`frontend/package.json`)

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `vite` | Starts the Vite dev server on `http://localhost:5173` with `/api` proxied to `http://localhost:5000`. |
| `npm run build` | `vite build` | Builds the optimized production bundle into `dist/`. |
| `npm run preview` | `vite preview` | Serves the production `dist/` bundle locally for preview. |

---

## 5. Routing Table

Configured in `src/App.jsx` using `ProtectedRoute`:

| Path | Component | Roles Allowed | Notes |
|---|---|---|---|
| `/login` | `Login` | Public | Redirects to `/dashboard` if already authenticated. |
| `/register` | `Register` | Public | Redirects to `/dashboard` if already authenticated. |
| `/` | `Navigate` | `STUDENT`, `FACULTY`, `HOD`, `ADMIN` | Redirects to `/dashboard`. |
| `/dashboard` | `Dashboard` | `STUDENT`, `FACULTY`, `HOD`, `ADMIN` | Role-scoped overview. |
| `/requests` | `Requests` | `STUDENT`, `FACULTY`, `HOD`, `ADMIN` | Paginated request list. |
| `/requests/new` | `RequestForm` | `STUDENT`, `FACULTY`, `HOD`, `ADMIN` | Create a new request. |
| `/requests/:id` | `RequestDetail` | `STUDENT`, `FACULTY`, `HOD`, `ADMIN` | Detail, rail, actions, and history. |
| `/requests/:id/edit` | `RequestForm` | `STUDENT`, `FACULTY`, `HOD`, `ADMIN` | Edit `DRAFT` or `RETURNED` request (owner only). |
| `/approvals` | `Approvals` | `FACULTY`, `HOD`, `ADMIN` | Unauthorized roles redirect to `/dashboard`. |
| `/workflows` | `Workflows` | `ADMIN` | Unauthorized roles redirect to `/dashboard`. |
| `/request-types` | `RequestTypes` | `ADMIN` | Unauthorized roles redirect to `/dashboard`. |
| `/users` | `Users` | `ADMIN` | Unauthorized roles redirect to `/dashboard`. |
| `/reports` | `Reports` | `ADMIN` | Unauthorized roles redirect to `/dashboard`. |
| `*` | `Navigate` | Any | Redirects to `/dashboard` (or `/login` if unauthenticated). |

---

## 6. Page Descriptions

- **Login (`src/pages/Login.jsx`):** Email and password form with client-side validation, quick-fill demo account chips (`Admin`, `HOD`, `Faculty`, `Student` with password `{{demoPassword}}`), and a **Register here** link to `/register`.
- **Register (`src/pages/Register.jsx`):** Student self-registration form (`name`, `register_no`, `email`, `password` min 8 chars, `department_id` dropdown loaded from `/api/auth/departments`, `year` `1–4`, `section`) that submits to `POST /api/auth/register`, stores the returned JWT/user, and navigates to `/dashboard`.
- **Dashboard (`src/pages/Dashboard.jsx`):** Displays 4 stat cards (`Total`/`My requests`, `Pending`, `Approved`, `Rejected`), a Recharts `PieChart` for status breakdown, a `BarChart` for monthly trends, a `Requests by type` progress bar list, a `My pending tasks` card (for `FACULTY`, `HOD`, `ADMIN`), and `Recent activity`.
- **New Request (`src/pages/RequestForm.jsx`):** Shared create/edit page (`/requests/new` and `/requests/:id/edit`). Allows selecting a request type (locked after first submission), entering title, dates, category-specific fields, optional notes, and up to 5 attachments (max 5 MB each), with **Save draft** or **Submit / Resubmit for approval** actions.
- **My Requests (`src/pages/Requests.jsx`):** Titled **My requests** for non-admin users and **All requests** for `ADMIN`. Includes search (`q` by title/request number), status filter, request-type filter, an Admin-only `Everyone's requests` / `Only mine` toggle, and `Pager` pagination (10 per page).
- **Request Detail (`src/pages/RequestDetail.jsx`):** Shows status badge, owner action buttons (**Edit**, **Submit/Resubmit**, **Cancel request** with confirmation modal), a `RETURNED` notice banner, an inline **Your decision** panel (`Approve`, `Return for correction`, `Reject` with mandatory comment for reject/return) when `permissions.pendingInstanceId` is present, request metadata + parsed `details`, downloadable attachments, `ApprovalRail` with cycle selector when `current_cycle > 1`, and reverse-chronological action timeline.
- **Approvals (`src/pages/Approvals.jsx`):** Tabbed view for `FACULTY`, `HOD`, and `ADMIN`: **Pending** (polls every 30s, shows step badge, `Escalated` chip, days, deadline, and **Review** link) and **My approval history** (past decisions and comments).
- **Workflows (`src/pages/Workflows.jsx`):** Admin workflow manager grouped by request type. Shows active/inactive badge, version number, priority, `days` condition chips, `MiniRail` step chain, and per-step SLA hours. Includes **Run escalation check** (`POST /api/approvals/escalate-now`), **Versions** modal (`GET /api/workflows/:id/versions`), activate/deactivate toggle, and **New/Edit workflow** modal (`CLASS_ADVISOR`, `HOD`, `USER`, `ROLE` steps + `days` conditions).
- **Request Types (`src/pages/RequestTypes.jsx`):** Admin table and modal to create or edit request types (`name`, `code`, `number_prefix`, `description`, `requires_dates`, `requires_attachment`, `is_active`).
- **Users (`src/pages/Users.jsx`):** Admin table and modal to create or edit users (`name`, `email`, `role_id`, `department_id` dropdown from `/api/departments`, `class_advisor_id` dropdown of active non-students, `designation`, `register_no`, `year`, `section`, `phone`, optional `password`, `is_active`).
- **Reports (`src/pages/Reports.jsx`):** Admin tabbed view displaying **Approval history** (`GET /api/reports/approval-history`) and **Audit log** (`GET /api/reports/audit-logs`).

---

## 7. How Category-Specific Request Forms Work

In `src/pages/RequestForm.jsx`, selecting a `request_type_id` looks up `type.code` in `DETAIL_FIELDS` and dynamically renders and validates the matching fields into `payload.details`:

- **Base behavior:** If `type.requires_dates` is true (`OD`, `LEAVE`), `start_date` and `end_date` inputs appear and compute `Number of days` automatically (`Math.round((end - start) / 86400000) + 1`). Up to `5` files (`.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.txt`, max `5 MB` each) can be attached before or during edit.
- **`OD` (On Duty):** `event_name` (text), `event_date` (date), `location` (text), `purpose` (textarea), `duration` (text).
- **`LEAVE` (Leave):** `leave_type` (select: `Medical`, `Personal`, `Emergency`, `Other`), `reason` (textarea). When `leave_type === 'Medical'` and submitting (`andSubmit === true`), client validation requires at least one existing or newly selected file (`Medical leave needs a supporting document`).
- **`EVENT` (Event Participation):** `event_name` (text), `event_date` (date), `venue` (text), `organizing_department` (text), `expected_participants` (positive number), `description` (textarea), `facilities_required` (optional textarea).
- **`FEE` (Fee Concession / Bonafide):** `fee_category` (select: `Fee payment clarification`, `Fee extension`, `Payment issue`, `Scholarship query`, `Receipt/transaction issue`), `consultation_reason` (textarea), `description` (textarea).
- **`GENERAL` (General Request):** `sub_type` (select: `Bonafide`, `Course assistance`, `Academic permission`, `Other`), `description` (textarea).

---

## 8. State Management (RTK Query & `authSlice`)

- **Store (`src/store/index.js`):** Combines `auth` reducer and `[api.reducerPath]: api.reducer` with `api.middleware`. Exports `resetApiOnLogout()`, which dispatches `logout()` and `api.util.resetApiState()`.
- **Auth Slice (`src/store/authSlice.js`):** Hydrates `token` and `user` from `localStorage` on load; listens via `extraReducers` to `api.endpoints.login.matchFulfilled` and `api.endpoints.register.matchFulfilled` to save `token` and `user` to Redux state and `localStorage`; clears both on `logout`.
- **Axios Transport (`src/api/http.js`):** Attaches `Authorization: Bearer <token>` on every request, and on `401` (except `/auth/login`) clears `localStorage` and redirects to `/login`.
- **RTK Query (`src/api/apiSlice.js`):** Uses `axiosBaseQuery` and cache tags `['Request', 'Approval', 'Dashboard', 'Workflow', 'User', 'Department', 'Type', 'Notif', 'Report']`. Request and approval mutations invalidate `['Request', 'Approval', 'Dashboard', 'Notif']`. `Layout.jsx` (`getNotifications`) and `Approvals.jsx` (`getPending`) poll every `30000` ms (`30s`).

---

## 9. Theme Colours & Design Tokens

Defined in `:root` in `src/styles.css` (font family `'Manrope', system-ui, sans-serif`, base `14px`):

| Token | Value | Usage |
|---|---|---|
| `--ink` | `#172B25` | Primary headings, sidebar background, login artwork panel |
| `--ink-2` | `#244038` | Sidebar hover state, dividers |
| `--text` / `--muted` | `#718078` | Body text and muted labels |
| `--line` | `#dfe6e1` | Borders, table dividers, timeline connectors |
| `--paper` | `#F4F7F2` | Page background, table headers |
| `--card` | `#FFFFFF` | Card, modal, and input backgrounds |
| `--teal` | `#176B52` | Primary buttons, active nav link, links |
| `--teal-d` | `#11523e` | Primary button hover, active tabs, chip text |
| `--teal-l` | `#DDF3E8` | Focus rings, chips, unread notifications, `COMPLETED` badge |
| `--accent` | `#D6A85F` | Mini-rail arrows, timeline quote border |
| `--amber` / `--amber-l` | `#b7791f` / `#fcf1d6` | `PENDING` & `WAITING` badges and active rail step |
| `--green` / `--green-l` | `#1c7c54` / `#e0f4ea` | `APPROVED` & active (`on`) badges |
| `--red` / `--red-l` | `#b83a34` / `#fbe8e6` | `REJECTED` badge, danger buttons, validation errors |
| `--violet` / `--violet-l` | `#5b4bc4` / `#ebe8fa` | `RETURNED` badge and warn/return button |
| `--grey-l` | `#eceff3` | Default badges, file pills, ghost hover |

*(Page-level chart accents in `Dashboard.jsx` also use `#0f1b2d` for the total stat border and `#0e7c7b` for monthly bars; `RequestDetail.jsx` timeline dots use `#0e7c7b`, `#1c7c54`, `#b83a34`, `#5b4bc4`, `#98a2b3`, `#b7791f`.)*

---

## 10. Build & Deployment Notes

1. **Production Build:**
   ```powershell
   cd frontend
   npm install
   npm run build
   ```
   Outputs static assets to `frontend/dist/`.
2. **Backend API URL:** Set `VITE_API_URL` at build time (e.g., `VITE_API_URL=https://<your-backend>/api`).
3. **SPA Routing (`frontend/vercel.json`):** Configured with `{"rewrites": [{"source": "/(.*)", "destination": "/index.html"}]}` so direct visits or refreshes on client routes (e.g., `/requests/1`, `/register`) resolve to `index.html`.
