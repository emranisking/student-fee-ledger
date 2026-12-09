# AI usage

**Tool:** Claude (Anthropic), used as a coding agent in a sandbox with a shell.

**Used for:** reading the brief and designing the schema/locking order; writing the backend, SQL, React UI, tests, load-test script and docs;
running the SQL and API tests and a browser test; iterating on failures. I reviewed the design decisions and the code.

**Mistakes the AI made, and how they were found**
1. *Selector bug in its own browser test* — the Program dropdown's accessible name included all option text, so the test could not find it. Found when the browser test failed; fixed the test.
2. *Wrong expectations in its own SQL checks* — it forgot `TRUNCATE` on a table referenced by a foreign key errors for a different reason than the immutability trigger, and miscounted rows/columns in two assertions. Found by running the checks on a real PostgreSQL; the checks were corrected (the application code was not wrong).
3. *Time-zone assumption* — first version required the server to have Asia/Dhaka tzdata; found while reviewing deployment images, added a fixed UTC+6 fallback.
4. *Could not fetch NuGet packages in its sandbox*, so the real Npgsql/Redis packages and xUnit were never restored there. The money SQL was therefore verified by replaying the exact statements from `Sql.cs` on PostgreSQL with Node, and the C# services/controllers by running them against an in-memory store. **Run `dotnet test` and the integration tests once on a normal machine** (see README) — that is the part AI could not execute.
