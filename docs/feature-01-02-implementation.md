# Feature implementation notes — Evidence Explorer + What-if Sandbox

## Feature 01: Evidence Explorer
- Match list distinguishes exact one-to-one and aggregate one-to-many groups.
- Detail panel shows member source IDs, references, source side, original amount, allocated amount and timestamp.
- Total equation and variance are displayed alongside the deterministic rule and check list.
- The API response is `GET /api/v1/demo/reconciliation/evidence`.

## Feature 02: What-if Sandbox
- Adjustable date window (0–5 days in UI; API accepts 0–30).
- Adjustable amount tolerance (₹0–₹1,000 in UI).
- Aggregate matching can be toggled.
- Preview response includes exact/aggregate/near matches, exception categories, estimated match rate and risk indicator.
- API request: `POST /api/v1/demo/reconciliation/simulate`.
- This endpoint is pure calculation: it does not persist or mutate transaction or reconciliation data.

## Next production-hardening steps
1. Move sample transactions to database fixtures / EF Core repositories.
2. Persist run, match group and match-member evidence inside one transaction.
3. Add authentication and authorization before exposing non-demo endpoints.
4. Store immutable reconciliation rule versions and hash/config snapshots.
5. Add validation that candidates cannot be consumed twice and aggregate member totals balance.
6. Add xUnit API/service tests and Playwright end-to-end tests.
