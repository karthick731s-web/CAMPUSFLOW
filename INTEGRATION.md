# CampusFlow deployment and integration review

**Partially working.** Local integration checks passed. The live browser path still requires hosting configuration and an authorized deployment.

## Request path and evidence

React Router renders the UI. RTK Query and direct downloads share the Axios instance, which adds a sessionStorage bearer token. Express starts from backend/src/server.js and mounts /api/auth in src/app.js. The login handler in routes/auth.js queries MySQL through mysql2, compares bcrypt hashes and signs expiring JWTs. Middleware verifies HS256, reloads the active user and enforces role guards. This configuration targets MySQL-compatible TiDB, not PostgreSQL/Neon.

The reported Vercel POST URL matches the previous relative /api fallback. Git excludes frontend/.env.production and dist. The supplied local bundle index-BlC1Qyb7.js contains the absolute Render URL. No API rewrite was tracked. The Vercel URL redirected to vercel.com (302), so the deployed bundle, build variables, deployment revision and any dashboard routing overrides remain unverified. An unset or relative build variable or an older deployment could explain the discrepancy.

Render returned 200 for /api/health, /api/ready and /api/auth/departments. A login POST with an empty JSON object returned 422, confirming the route. The preflight returned 204 without Access-Control-Allow-Origin for the reported frontend, and the validation response also lacked that header. This independently blocks direct browser requests. No real credentials were sent. No production registration, data import, migration or settings changes were performed.

## Settings to apply after approval

1. Confirm ownership of both domains and the exact browser origin. On Render retain the existing trusted frontend origins in CLIENT_URL and append https://campusflow-git-main-repo3.vercel.app only if this deployment is trusted. Use a comma-separated list of exact HTTPS origins. Do not allow arbitrary preview domains. Set root backend, build npm ci, start npm start, NODE_ENV=production and BIND_HOST=0.0.0.0. Use the assigned PORT. Verify proxy hop count before setting TRUST_PROXY. Keep UPLOAD_DIR on private persistent storage. Use /api/ready for database readiness.
2. Keep database credentials only on Render. Verify DB_HOST, DB_PORT=4000, DB_NAME=campusflow, DB_USER, DB_PASSWORD, DB_SSL=true and any required DB_CA_FILE. Use a separate runtime identity with limited grants. Keep JWT_SECRET random and private, JWT_EXPIRES_IN at 1h or less. Production registration stays closed by default. Enable ALLOW_REGISTRATION=true only for an approved enrollment policy. Do not run setup, seed or reseed on the live database.
3. Vercel root frontend, Vite, npm ci, npm run build, output dist. Set VITE_API_URL=https://campusflow-mfc6.onrender.com/api in the applicable Production and trusted Preview environments. Use a separate staging backend for untrusted or development builds. A build without the variable now targets the specified Render service. Development without the variable still uses the Vite proxy. Rebuild after environment changes.
4. Verify OPTIONS /api/auth/login returns the exact allowed origin. In browser Network confirm login targets Render, then test with approved accounts, reload /dashboard, review role dashboards, submit a synthetic request and check logout on staging. Verify the actual Render database identity privately. Keep the previous deployment available for rollback.

## Verification and limits

- A read-only TLS connection using the current backend environment found 14 application tables, all expected column names, 28 foreign keys and five active departments. This does not establish that Render uses identical credentials or prove every relationship or grant. The original migration is restored for fresh local installs only.
- A disposable MySQL 8 instance ran the restored migration and isolated fixtures. Four condition unit tests and eleven HTTP tests passed, covering CORS, department loading, registration, duplicate and incomplete forms, login, dashboard, JWT expiry, invalid credentials, role checks, approval concurrency, workflows, attachments, throttling and 404 handling.
- Local production-mode checks rejected a missing JWT secret. With an unavailable test database health returned 200, ready returned 503 and departments returned a generic 500. A configured origin with whitespace and trailing slash passed preflight.
- Clean frontend npm ci and build without ignored environment files produced the expected Render base URL. The negative test with /api failed the build as intended. Build warned about an 815 kB chunk and deprecated Recharts 2. Both npm audits reported zero known findings. No dependency changes.
- Browser redirects and sessions, real account login, hosting dashboards, persistence and real cloud writes remain unverified. This is a targeted defensive review. Git checks covered ignored configuration, tracked filenames and selected secret patterns. They cannot certify absence of past exposures. Session tokens remain JavaScript-readable and logout clears the browser copy. Upload signatures do not provide malware scanning.

## Change inventory

- frontend/vite.config.js and frontend/src/api/http.js centralize the API destination and reject relative production URLs.
- frontend/.env.example and backend/.env.example document public versus private settings.
- frontend/vercel.json provides SPA deep-link routing outside API and asset paths.
- backend/src/app.js normalizes exact CORS origins without adding wildcard access.
- backend/database/migrations/001_init.sql restores the original schema from Git.
- backend/scripts/test-isolated.js and backend/tests/e2e/workflow.e2e.test.js set a deterministic test origin and exercise the student authentication path.
- INTEGRATION.md records the evidence, limitations and deployment steps.
