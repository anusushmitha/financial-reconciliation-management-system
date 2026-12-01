# API contract quick reference

Base path: `/api/v1`. Protected endpoints use `Authorization: Bearer <accessToken>`.
Use UUID IDs, UTC ISO-8601 timestamps, decimal-safe money and paginated list responses.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password` |
| Users (ADMIN) | `GET /users`, `GET /users/{id}`, `POST /users`, `PUT /users/{id}`, `PATCH /users/{id}/status` |
| Imports | `POST /imports`, `GET /imports`, `GET /imports/{id}`, `GET /imports/{id}/validation`, `POST /imports/{id}/confirm` |
| Transactions | `GET /transactions`, `GET /transactions/{id}` |
| Reconciliation | `POST /reconciliation-runs`, `GET /reconciliation-runs`, `GET /reconciliation-runs/{id}`, `GET /reconciliation-runs/{id}/matches`, `GET /reconciliation-runs/{id}/exceptions` |
| Exceptions | `GET /exceptions`, `GET /exceptions/{id}`, `PATCH /exceptions/{id}/assignment`, `POST /exceptions/{id}/notes`, `POST /exceptions/{id}/analysis`, `GET /exceptions/{id}/analysis`, `POST /exceptions/{id}/resolve` |
| Dashboard/reports | `GET /dashboard/summary`, `GET /dashboard/trends`, `GET /reports/reconciliation`, `GET /reports/exceptions`, matching `/export` routes |
| Audit/health | `GET /audit-logs` (ADMIN), `GET /health` |

Queued jobs return HTTP 202 and a resource ID. Clients poll the resource endpoint.
Errors use `{ success:false, error:{ code, message, fieldErrors, correlationId } }`.
The full request/response contract is in the supplied 39-page blueprint, pages 25–32.
