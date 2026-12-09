import test from 'node:test';
import assert from 'node:assert/strict';
import { BASES, api, ok, setup, pay, reverse, account, createBranch, createProgram, enroll } from './helpers.mjs';

console.log(`Concurrency tests use ${BASES.length} application instance(s): ${BASES.join(', ')}`);
const count = (rs, status) => rs.filter((r) => r.status === status).length;

test('100 simultaneous payments of 1,000 against a due of 5,000: exactly 5 succeed', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const results = await Promise.all(Array.from({ length: 100 }, () => pay(student.id, branch.id, 1000)));
  assert.equal(count(results, 201), 5, JSON.stringify(results.map((r) => r.status)));
  assert.equal(count(results, 422), 95);
  const a = await account(student.id);
  assert.equal(a.totalPaid, 5000);
  assert.equal(a.due, 0);
  assert.equal(a.payments.length, 5);
});

test('simultaneous payments never overshoot when amounts differ', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const amounts = Array.from({ length: 60 }, (_, i) => 300 + (i % 7) * 100);
  const results = await Promise.all(amounts.map((a) => pay(student.id, branch.id, a)));
  assert.equal(count(results, 201) + count(results, 422), 60);
  const a = await account(student.id);
  assert.ok(a.totalPaid <= 5000, `paid ${a.totalPaid}`);
  assert.equal(a.due, 5000 - a.totalPaid);
});

test('many students paying at one branch get unique, gap-free receipt numbers', async () => {
  const branch = await createBranch();
  const { program, courses } = await createProgram([100000]);
  const students = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    enroll({ branch, program, courses, name: `Student ${i}` })));

  const jobs = [];
  for (const s of students) for (let i = 0; i < 12; i++) jobs.push(pay(s.id, branch.id, 100 + i));
  // Rejected payments (overshoot) are also mixed in and must not burn a receipt number.
  for (const s of students) for (let i = 0; i < 3; i++) jobs.push(pay(s.id, branch.id, 999_999));
  const results = await Promise.all(jobs);

  const issued = results.filter((r) => r.status === 201).map((r) => r.body.receiptNumber);
  assert.equal(issued.length, 120);
  assert.equal(new Set(issued).size, 120, 'duplicate receipt number');
  const seqs = issued.map((n) => Number(n.slice(3))).sort((a, b) => a - b);
  assert.deepEqual(seqs, Array.from({ length: 120 }, (_, i) => i + 1), 'receipt numbers must be 1..N with no gaps');
  assert.ok(issued.every((n) => n.startsWith(branch.receiptCode)));
  assert.equal(count(results, 422), 30);
});

test('simultaneous reversals of one payment: exactly one wins, the rest get 409', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const p = ok(await pay(student.id, branch.id, 2000), 201);
  const results = await Promise.all(Array.from({ length: 30 }, () => reverse(p.id)));
  assert.equal(count(results, 201), 1);
  assert.equal(count(results, 409), 29);
  assert.equal((await account(student.id)).reversals.length, 1);
});

test('payments racing with reversals keep the balance valid', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const seeded = [];
  for (let i = 0; i < 5; i++) seeded.push(ok(await pay(student.id, branch.id, 1000), 201));
  const jobs = [
    ...seeded.map((p) => reverse(p.id)),
    ...Array.from({ length: 20 }, () => pay(student.id, branch.id, 1000)),
  ];
  await Promise.all(jobs);
  const a = await account(student.id);
  assert.ok(a.totalPaid >= 0 && a.totalPaid <= 5000, `paid ${a.totalPaid}`);
  assert.equal(a.due, 5000 - a.totalPaid);
  const live = a.payments.filter((p) => !p.reversed).reduce((s, p) => s + p.amount, 0);
  assert.equal(live, a.totalPaid);
});

test('retries with one Idempotency-Key sent at the same moment create a single payment', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const key = `race-${Math.random()}`;
  const results = await Promise.all(Array.from({ length: 20 }, () =>
    pay(student.id, branch.id, 1000, {}, { 'Idempotency-Key': key })));
  assert.equal(count(results, 201), 1);
  assert.equal(count(results, 200), 19);
  assert.equal(new Set(results.map((r) => r.body.receiptNumber)).size, 1);
  assert.equal((await account(student.id)).payments.length, 1);
});
