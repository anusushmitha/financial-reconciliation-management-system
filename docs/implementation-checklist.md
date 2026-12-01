# Implementation checklist

## Repository / infrastructure
- [ ] Create Git repository; protect `main`; use `develop` for integration.
- [ ] Set local `.env` values; never commit `.env`.
- [ ] Start PostgreSQL and verify health.
- [ ] Add API, worker, frontend and AI containers to Compose as they become runnable.

## Backend
- [ ] Add EF Core + Npgsql packages and DbContext.
- [ ] Create migrations for the tables in `database/schema.sql`.
- [ ] Implement ADMIN / ANALYST roles and API-side permission checks.
- [ ] Implement login, logout, me, forgot/reset password.
- [ ] Implement import upload, validation, history, confirmation.
- [ ] Implement transaction list/detail.
- [ ] Implement queued reconciliation run and worker processing.
- [ ] Implement exact, mismatch, missing, duplicate, partial and ambiguous outcomes.
- [ ] Implement exception assignment, notes, AI request, resolution.
- [ ] Implement dashboard, reports, CSV exports and audit history.

## AI service
- [ ] Add approved feature extraction and model training pipeline.
- [ ] Save fitted model artifact under `ai-service/model/`.
- [ ] Validate model input schema and output.
- [ ] Add provider adapter for one configured hosted LLM.
- [ ] Enforce evidence-only explanation and advisory-only output.
- [ ] Test provider timeout/failure without blocking exception investigation.

## Frontend
- [ ] Login / forgot / reset password.
- [ ] Dashboard.
- [ ] Transactions and transaction detail.
- [ ] Imports, validation results and batch detail.
- [ ] Reconciliation runs and run detail.
- [ ] Exceptions list/detail, notes, assignment and resolution.
- [ ] Reports, exports, audit and users.
- [ ] Loading, empty, validation, API error and access-denied states.

## QA / release
- [ ] xUnit unit and integration tests.
- [ ] pytest AI tests.
- [ ] React component tests.
- [ ] Playwright workflow: login → import → reconcile → investigate → resolve → dashboard.
- [ ] Test idempotency, permissions, CSV formula injection and secret leakage.
- [ ] Document synthetic demo data and known limitations.
