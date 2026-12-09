# Decisions

## Architecture
- **Modular monolith, layered** (Domain → Application → Infrastructure → Api). A payment must lock a student, check the due, take a
  receipt number and insert the payment atomically; one PostgreSQL transaction does that. Microservices would only add distributed-transaction problems.
- **Plain ADO.NET + SQL (Npgsql), not EF Core.** The money paths rely on specific statements (`SELECT … FOR UPDATE`, `UPDATE … RETURNING`,
  `NOT EXISTS` for reversals). Writing them explicitly keeps the locking order visible and reviewable; all SQL lives in `Sql.cs`.
- Schema is created by an embedded `Schema.sql` at startup, guarded by a PostgreSQL advisory lock so several instances starting together are safe.
  (Production: use a real migration tool.)

## Money
- All amounts are whole taka (`BIGINT`). Fractions are rejected with a clear message, not rounded silently.
- `discountPercent`: 0–100, ≤ 2 decimals (`NUMERIC(5,2)`). Total discount = round-half-up(total fee × percent / 100), done once on the total as the brief says.
- **Course-wise discount (assumption):** the brief wants per-course discounts but a single rounded total. I split the total across courses
  proportionally with the **largest-remainder method** (ties by course order), so course discounts always sum exactly to the total.
- **Fee snapshot:** enrollment copies each course's name, fee, discount and payable into `student_courses`; the student's totals are stored on `students`.
  Fee changes touch only `courses`. Enrollment always reads fees from PostgreSQL, never from the cache.
- Due = total payable − sum of payments that have no reversal.

## Payments, receipts and concurrency
- **Lock order: student row → branch counter row.** Payment: lock the student (`FOR UPDATE`), read paid amount *after* the lock (new statement, so
  READ COMMITTED sees everything committed before), validate, then take the receipt number last and insert. Reversal locks the same student row.
  Same order everywhere prevents deadlocks, and payments and reversals for one student are fully serialized — on any number of instances, because the lock lives in PostgreSQL.
- **Receipt number = 3-digit branch code + 7-digit sequence** (10 digits). Brief says "branch must be identifiable" and sequential per branch.
  Branch codes are assigned 1,2,3… at creation, are unique and never change; max 999 branches and 9,999,999 receipts per branch (the app refuses rather than wrapping).
  (The suggested 2+8 split allowed only 99 branches; 3+7 trades receipts per branch for branches.)
- **Counter is a table row, not a SEQUENCE.** `UPDATE branch_receipt_counters … RETURNING` inside the payment transaction: if anything fails afterwards,
  the increment rolls back, so no gap. Sequences do not roll back. A DB trigger only allows the counter to move forward by exactly 1.
  Unique constraints on `receipt_number` and `(branch_id, receipt_sequence)` are a second line of defence.
- **The receipt belongs to the branch that took the money** (the cashier's selected branch), not the student's enrollment branch.
- A payment that fails validation (422 etc.) never touches the counter, because the counter is taken last.
- **Append-only by the database:** triggers reject UPDATE/DELETE/TRUNCATE on `payments`, `payment_reversals`, `students`, `student_courses`. This
  holds even against a bug in the app or someone with a SQL console (a superuser could still drop triggers; production would add restricted roles).
- **Reversal** is a row in `payment_reversals` (unique on `payment_id`). A reversed receipt number stays reserved because the counter only ever increases. A second reversal → 409.
- **Reversal is for the whole payment** (no partial reversals), as the brief describes.
- **Idempotency:** the UI sends an `Idempotency-Key` per payment attempt; a unique column makes a retry (double click, lost response) return the original receipt (HTTP 200) instead of charging twice.
  The key is checked after the student lock, so concurrent duplicates are serialized. Reusing a key with a different amount → 409.
  Reversals need no key: they are naturally idempotent (second attempt = 409).
- Payment/reversal handlers do not use the HTTP request's cancellation token: once begun, the transaction commits or rolls back on its own,
  so a closed browser cannot leave the client unsure while the server proceeds.
- `receivedAt` must carry a UTC offset (ISO 8601); "now" for the future check comes from **PostgreSQL's clock**, so all instances agree. Missing → current time.
  Future → 400. Past dates allowed (back-entry); there is no maximum age.

## Time
- Stored as `timestamptz` (instants). A report day is the half-open range [00:00, next 00:00) in **Asia/Dhaka**, converted to UTC bounds in the backend (fallback fixed UTC+6; Bangladesh has no DST).
- Payment counts on its `receivedAt` day; reversal on the day it was made, under the **original payment's branch**; neither changes the other's day.
  Daily report shows received, reversed and net (reversals can make net negative).
- The UI formats everything with `timeZone: 'Asia/Dhaka'` and labels it BST; the "received time" input is interpreted as Dhaka wall-clock time. Verified in a browser set to Los Angeles time.

## Redis
- **Cached:** the branch list and the program/course catalog (read by every screen, rarely changed). 60 s lifetime plus **versioned keys**:
  a write bumps a version counter, so a slow reader can never re-populate stale data under the current version.
- **Not cached, on purpose:** balances, payments, reversals, receipt counters, enrollment pricing. PostgreSQL is the only source of truth for money.
- If Redis is down the app logs a warning and reads PostgreSQL directly (short connect/command timeouts so it never slows requests).

## Other assumptions
- A student enrolls in exactly one program (as described) and is recorded with the branch where they enrolled. Payments can be made at any branch.
- Mobile: Bangladeshi format `01XXXXXXXXX` (also accepts +88/88 prefix); stored normalized. Duplicate students (same mobile) are allowed — siblings or re-enrollments are plausible; the brief doesn't forbid it.
- Zero-fee courses and 100% discounts are allowed (payable 0). Payments of 0 or less are rejected.
- Branch and program names are unique (case-insensitive) → 409. Courses can't be deleted or renamed; only fees change.
- No login (per brief): the branch dropdown only says which counter took the money — **it is not authentication**.
- Search: name = case-insensitive contains; mobile = digits contains.

## What I would change for production
- **Authentication and roles** (admin vs cashier), with the branch bound to the cashier's identity; audit trail of who did each action; admin-only Setup.
- Restricted database roles (no DDL, no trigger changes), a migration tool (e.g. DbUp/Flyway), PostgreSQL HA and backups with point-in-time recovery.
- Counter hot-spot: one row per branch serializes that branch's payments (fine for hundreds per minute; thousands per second per branch would need batching).
- Pagination on the student list and reports; rate limiting; structured logging/metrics/tracing; health checks for PostgreSQL and Redis.
- Idempotency keys expire/are scoped per client; receipts as printable PDF; reconciliation export; partial reversals/refund workflow if the business needs it.
- Reverse-proxy/TLS, tighter CORS, secrets from a vault.
