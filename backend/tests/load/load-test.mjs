// Load test: many cashiers paying at once. Node 18+, no dependencies.
//   node load-test.mjs                      (defaults: http://localhost:8080)
//   API_URLS=http://localhost:8080,http://localhost:8081 STUDENTS=50 PAYMENTS=40 CONCURRENCY=100 node load-test.mjs
// It creates its own branch/program/students, fires payments, then checks the money rules.
const BASES = (process.env.API_URLS ?? 'http://localhost:8080').split(',');
const STUDENTS = Number(process.env.STUDENTS ?? 50);
const PAYMENTS = Number(process.env.PAYMENTS ?? 40);      // attempts per student
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 100);
const FEE = 10_000, AMOUNT = 500;                         // 20 payments fit exactly; the rest must be refused with 422

let turn = 0;
const call = async (method, path, body) => {
  const started = performance.now();
  const res = await fetch(BASES[turn++ % BASES.length] + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, ms: performance.now() - started, body: await res.json().catch(() => null) };
};
const must = (r, s) => { if (r.status !== s) throw new Error(`${r.status}: ${JSON.stringify(r.body)}`); return r.body; };

const tag = Math.random().toString(36).slice(2, 7);
const branch = must(await call('POST', '/branches', { name: `Load ${tag}` }), 201);
const program = must(await call('POST', '/programs', { name: `Load ${tag}`, courses: [{ name: 'C', fee: FEE }] }), 201);
const students = [];
for (let i = 0; i < STUDENTS; i++)
  students.push(must(await call('POST', '/students', { name: `S${i}`, mobile: '01712345678', programId: program.id, branchId: branch.id, courseIds: [program.courses[0].id], discountPercent: 0 }), 201));

const jobs = students.flatMap((s) => Array.from({ length: PAYMENTS }, () => s));
// Interleave students so concurrent requests hit different and identical students.
jobs.sort(() => Math.random() - 0.5);
const results = []; let next = 0;
const t0 = performance.now();
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < jobs.length) { const s = jobs[next++]; results.push(await call('POST', `/students/${s.id}/payments`, { branchId: branch.id, amount: AMOUNT })); }
}));
const seconds = (performance.now() - t0) / 1000;

const by = (code) => results.filter((r) => r.status === code);
const ok = by(201), refused = by(422), other = results.filter((r) => ![201, 422].includes(r.status));
const lat = results.map((r) => r.ms).sort((a, b) => a - b), pct = (p) => lat[Math.min(lat.length - 1, Math.floor(lat.length * p))].toFixed(0);

// Verify the invariants
const seqs = ok.map((r) => Number(r.body.receiptNumber.slice(3))).sort((a, b) => a - b);
const gapFree = seqs.every((n, i) => n === i + 1) && new Set(seqs).size === seqs.length;
let overpaid = 0, wrongTotals = 0;
for (const s of students) { const a = must(await call('GET', `/students/${s.id}`), 200); if (a.totalPaid > a.totalPayable) overpaid++; if (a.due !== a.totalPayable - a.payments.reduce((t, p) => t + p.amount, 0)) wrongTotals++; }

console.log(JSON.stringify({
  instances: BASES.length, students: STUDENTS, attempts: results.length, concurrency: CONCURRENCY,
  seconds: +seconds.toFixed(1), requestsPerSecond: +(results.length / seconds).toFixed(0),
  accepted201: ok.length, refused422: refused.length, otherStatuses: other.length,
  latencyMs: { p50: +pct(0.5), p95: +pct(0.95), p99: +pct(0.99), max: +lat.at(-1).toFixed(0) },
  receiptsUniqueAndGapFree: gapFree, studentsOverpaid: overpaid, wrongTotals,
}, null, 2));
const expectedOk = STUDENTS * Math.min(PAYMENTS, FEE / AMOUNT);
if (!gapFree || overpaid || wrongTotals || other.length || ok.length !== expectedOk) { console.error('LOAD TEST FOUND A PROBLEM'); process.exit(1); }
console.log('LOAD TEST PASSED');
