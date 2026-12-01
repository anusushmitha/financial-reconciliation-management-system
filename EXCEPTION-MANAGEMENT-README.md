# LENDGUARD AI — Exception Management integration

This bundle is based on the uploaded `lendguard-ai-starter-current.zip`.

## What changed
- `frontend/src/App.tsx`: adds per-exception status management (OPEN, IN_REVIEW, RESOLVED), resolution category and required explanation, calls the existing PATCH API, and reloads the selected run/history after a successful update.

## Existing backend support verified in the uploaded project
- `backend/LendGuard.Api/Features/Reconciliation/ReconciliationEndpoints.cs` already maps `PATCH /api/v1/reconciliation/exceptions/{exceptionId}`.
- `UpdateExceptionRequest` already accepts `status`, `updatedBy`, `resolutionCategory`, and `resolutionExplanation`.
- `database/schema.sql` already contains `status`, `resolution_category`, `resolution_explanation`, `resolved_by`, `resolved_at`, and `updated_at` columns.
- `Program.cs` already maps the database reconciliation endpoint group.

No additional backend or database files are required for this UI integration.

## Apply
Replace your existing project with this bundle, or copy only `frontend/src/App.tsx` into your current project at the same path.

## Build
From the project root:
```powershell
docker compose build api
docker compose build frontend
```
If both builds succeed:
```powershell
docker compose up -d api frontend
```

Then open http://localhost:5173 and press Ctrl+F5.

## Test
1. Select a saved reconciliation run.
2. In Exception Explorer, change an exception to `IN_REVIEW` and click Update status.
3. Change it to `RESOLVED`, select a category, enter an explanation, and click Save resolution.
4. Refresh history/select the run again and verify the persisted status and resolution details.

The local development user ID used by this prototype is `495e9c43-5919-4207-9075-7208f022f466`.
