# LENDGUARD AI — Reconciliation Features 01 & 02

This increment turns the starter scaffold into a runnable, demonstrable vertical slice for:

1. **Visual Reconciliation Evidence Explorer** — select an exact or aggregate match and inspect member records, amounts applied, matching rule and evidence checks.
2. **What-if Reconciliation Sandbox** — adjust date tolerance, amount tolerance and aggregate matching, then preview match/exception counts without committing any changes.

## Frozen architecture
- Frontend: React + TypeScript + Vite
- Business API: C# / ASP.NET Core .NET 8
- AI service: Python / FastAPI (separate, existing scaffold)
- Database: PostgreSQL (container is provisioned; this demo slice does not persist its evidence yet)
- Runtime: Docker Compose

## Run the complete demo
Prerequisite: Docker Desktop / Docker Engine with Compose.

```bash
docker compose up --build
```

Open:
- Frontend: http://localhost:5173
- API health: http://localhost:5080/health
- Evidence API: http://localhost:5080/api/v1/demo/reconciliation/evidence
- Simulation API: POST http://localhost:5080/api/v1/demo/reconciliation/simulate
- AI service health: http://localhost:8000/internal/v1/health

The frontend also works in **local sample mode** if the API is not running; the page displays that state in the sidebar. To run the frontend directly:

```bash
cd frontend
npm install
npm run dev
```

To run the C# API directly, install the .NET 8 SDK, then:

```bash
cd backend/LendGuard.Api
dotnet restore
dotnet run
```

## Simulation request example
```json
{
  "dateToleranceDays": 1,
  "amountTolerance": 0,
  "aggregateMatching": true
}
```

## Important implementation status
- API evidence and simulation endpoints are implemented for the included synthetic sample dataset.
- The simulation is read-only and does not write a reconciliation run, change ledger entries, or settle transactions.
- This is a **demo vertical slice**: evidence is currently in-memory. PostgreSQL is started by Compose but EF Core persistence, authentication, CSV import and production reconciliation are the next backend milestones.
- Do not use real customer, bank or company financial data. Use synthetic or explicitly approved test data only.
- The AI service remains advisory and is not involved in deterministic matching.

## Current repository folders
- `backend/LendGuard.Api/` — ASP.NET Core API, feature endpoints and Dockerfile
- `frontend/` — React/TypeScript UI for the two features
- `ai-service/` — FastAPI scoring/explanation scaffold
- `database/` — schema and synthetic CSV fixtures
- `docs/` — blueprint/API notes and implementation checklist
