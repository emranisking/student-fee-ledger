# Student Fee and Due Ledger

A fee ledger for a multi-branch training institution: enrollment with discounts, installment payments at any branch,
receipts with gap-free numbers, reversals (never deletes), and daily collection reports.

- **Backend:** C# / ASP.NET Core (.NET 8), PostgreSQL (ADO.NET via Npgsql), Redis (StackExchange.Redis) — `backend/`
- **Frontend:** React 18 + TypeScript + Vite + TanStack Query — `frontend/`
- Design decisions, assumptions and trade-offs: **[DECISIONS.md](DECISIONS.md)** · AI use: **[AI_USAGE.md](AI_USAGE.md)**

## Requirements

.NET 8 SDK · Node.js 20+ · Docker (for PostgreSQL and Redis) — or your own PostgreSQL 14+ and Redis.

## Run the application

```bash
# 1. PostgreSQL and Redis
docker compose up -d

# 2. Backend  ->  http://localhost:8080   (creates the database tables on first start)
cd backend
dotnet run --project src/StudentFeeLedger.Api

# 3. Frontend  ->  http://localhost:5173   (new terminal)
cd frontend
cp .env.example .env        # sets VITE_API_URL=http://localhost:8080
npm install
npm run dev
```

Open http://localhost:5173, go to **Setup**, create a branch and a program, pick the branch in the top dropdown, then enroll a student.

### Configuration (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | `localhost` / `5432` / `fee_ledger` / `ledger` / `ledger` | PostgreSQL |
| `POSTGRES_CONNECTION_STRING` | – | Full Npgsql connection string; overrides the five above |
| `POSTGRES_POOL_SIZE` | `40` | Connections per instance (keep instances × pool below PostgreSQL `max_connections`) |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | `localhost` / `6379` / – | Redis |
| `REDIS_CONNECTION_STRING` | – | Full StackExchange.Redis string; overrides the three above |
| `ASPNETCORE_URLS` | `http://localhost:8080` | Listen address |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Origins allowed to call the API from a browser |
| `VITE_API_URL` (frontend) | `http://localhost:8080` | Backend URL used by the UI |

### Two backend instances (multi-instance check)

```bash
docker compose --profile full up --build      # postgres, redis, api1 :8080, api2 :8081
```
or run `dotnet run --project src/StudentFeeLedger.Api --urls http://localhost:8081` in a second terminal.

## API

| Method | Path | Notes |
|---|---|---|
| POST / GET | `/branches` | `{ "name" }` → branch with its 3-digit `receiptCode` |
| POST / GET | `/programs` | `{ "name", "description?", "courses": [{ "name", "fee" }] }` |
| PATCH | `/courses/{courseId}` | `{ "fee" }` — affects future enrollments only |
| POST | `/students` | `{ name, mobile, programId, branchId, courseIds[], discountPercent }` → full account |
| GET | `/students?search=` | name or mobile, with payable / paid / due |
| GET | `/students/{id}` | course-wise fee/discount/payable, payments, reversals |
| POST | `/students/{id}/payments` | `{ branchId, amount, receivedAt? }`, optional `Idempotency-Key` header. 422 if above due |
| POST | `/payments/{id}/reversal` | `{ reason }`. 409 if already reversed |
| GET | `/branches/{id}/collections?date=YYYY-MM-DD` | payments, reversals, net — for that Dhaka day |
| GET | `/branches/{id}/dues` | bonus: total due by program for students enrolled at the branch |

Errors are RFC 7807 `ProblemDetails`; `detail` is a message written for cashiers. Statuses: 400 invalid input, 404 not found,
409 conflict (already reversed / duplicate name), 422 payment above due, 503 database busy, 500 unexpected.

## Run the tests

```bash
# Unit tests (xUnit): discount rounding, receipt format, Dhaka time, payment workflow
cd backend && dotnet test

# Frontend unit tests and type check
cd frontend && npm test && npm run typecheck

# API integration + concurrency tests (black box; needs the backend running and PostgreSQL reachable)
cd backend/tests/integration
npm install                       # installs 'pg', used by the receipt-gap test
npm test                          # against http://localhost:8080

# the same tests against TWO instances sharing one database
API_URLS=http://localhost:8080,http://localhost:8081 npm test
```

The integration tests include: 100 simultaneous payments against a due of 5,000 (exactly 5 succeed), 120 concurrent
receipts with no gaps or duplicates, 30 simultaneous reversals of one payment (one succeeds, 29 get 409), Bangladesh
midnight boundaries, reversal dating/branch attribution, and a forced mid-transaction failure proving no receipt gap.

## Load test (bonus)

```bash
cd backend/tests/load
STUDENTS=50 PAYMENTS=40 CONCURRENCY=100 node load-test.mjs
# two instances:
API_URLS=http://localhost:8080,http://localhost:8081 node load-test.mjs
```

It creates its own data, fires `STUDENTS × PAYMENTS` payment attempts (each student can only legitimately accept 20 of
them), then verifies: accepted count is exact, receipts are unique and gap-free, nobody is overpaid, totals add up.

**Results:** _run the command above on your machine and paste the printed JSON here (hardware, instance count, requests/s, p50/p95/p99)._

## Repository layout

```
backend/src/StudentFeeLedger.Domain          money, discount, receipt number, Dhaka time rules (no dependencies)
backend/src/StudentFeeLedger.Application     use cases (enroll, pay, reverse, reports) and the store/cache interfaces
backend/src/StudentFeeLedger.Infrastructure  PostgreSQL schema + SQL, Redis cache
backend/src/StudentFeeLedger.Api             controllers, error handling, startup
backend/tests/StudentFeeLedger.UnitTests     xUnit
backend/tests/integration                    black-box API / concurrency tests (Node)
backend/tests/load                           load-test script
frontend/                                    React app
```
