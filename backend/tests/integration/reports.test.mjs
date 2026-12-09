import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ok, setup, pay, reverse, createBranch, createProgram, enroll, dhakaToday } from './helpers.mjs';

const report = async (branchId, date) => ok(await api('GET', `/branches/${branchId}/collections?date=${date}`), 200);

test('payments around Bangladesh midnight land on the right Dhaka day', async () => {
  const { branch, student } = await setup({ fee: 10000 });
  // 17:59:59Z = 23:59:59 in Dhaka on the 14th; 18:00:00Z = 00:00:00 on the 15th.
  ok(await pay(student.id, branch.id, 100, { receivedAt: '2026-03-14T17:59:59Z' }), 201);
  ok(await pay(student.id, branch.id, 200, { receivedAt: '2026-03-14T18:00:00Z' }), 201);
  ok(await pay(student.id, branch.id, 400, { receivedAt: '2026-03-15T00:00:00+06:00' }), 201);

  const d14 = await report(branch.id, '2026-03-14');
  const d15 = await report(branch.id, '2026-03-15');
  assert.equal(d14.totalReceived, 100);
  assert.equal(d15.totalReceived, 600);
  assert.equal(d14.payments.length, 1);
  assert.equal(d15.payments.length, 2);
});

test('a later reversal is reported on its own day and does not rewrite the payment day', async () => {
  const { branch, student } = await setup({ fee: 10000 });
  const p = ok(await pay(student.id, branch.id, 5000, { receivedAt: '2026-03-14T10:00:00+06:00' }), 201);
  const before = await report(branch.id, '2026-03-14');

  ok(await reverse(p.id, 'Wrong amount'), 201);

  const after = await report(branch.id, '2026-03-14');
  assert.deepEqual(
    [after.totalReceived, after.totalReversed, after.netCollection],
    [before.totalReceived, 0, 5000]);
  assert.equal(after.reversals.length, 0);

  const today = await report(branch.id, dhakaToday());
  assert.deepEqual([today.totalReceived, today.totalReversed, today.netCollection], [0, 5000, -5000]);
  assert.equal(today.reversals.length, 1);
  assert.equal(today.reversals[0].reason, 'Wrong amount');
});

test('a reversal belongs to the branch of the original payment', async () => {
  const home = await createBranch();
  const counter = await createBranch();
  const { program, courses } = await createProgram([8000]);
  const student = await enroll({ branch: home, program, courses });

  const p = ok(await pay(student.id, counter.id, 3000), 201);
  ok(await reverse(p.id), 201);

  const today = dhakaToday();
  const atCounter = await report(counter.id, today);
  const atHome = await report(home.id, today);
  assert.equal(atCounter.totalReceived, 3000);
  assert.equal(atCounter.totalReversed, 3000);
  assert.equal(atHome.totalReceived, 0);
  assert.equal(atHome.totalReversed, 0);
});

test('report input is validated', async () => {
  const branch = await createBranch();
  assert.equal((await api('GET', `/branches/${branch.id}/collections`)).status, 400);
  assert.equal((await api('GET', `/branches/${branch.id}/collections?date=15-03-2026`)).status, 400);
  assert.equal((await api('GET', `/branches/${branch.id}/collections?date=2026-02-30`)).status, 400);
  assert.equal((await api('GET', `/branches/3f2b0a5e-0000-4000-8000-000000000000/collections?date=2026-03-14`)).status, 404);
  const empty = await report(branch.id, '2026-03-14');
  assert.deepEqual([empty.totalReceived, empty.totalReversed, empty.netCollection], [0, 0, 0]);
});

test('branch due report groups dues by program', async () => {
  const branch = await createBranch();
  const one = await createProgram([10000]);
  const two = await createProgram([4000]);
  const s1 = await enroll({ branch, program: one.program, courses: one.courses, discountPercent: 10 }); // 9000
  await enroll({ branch, program: one.program, courses: one.courses });                               // 10000
  await enroll({ branch, program: two.program, courses: two.courses });                               // 4000
  ok(await pay(s1.id, branch.id, 3000), 201);

  const r = ok(await api('GET', `/branches/${branch.id}/dues`), 200);
  assert.equal(r.totalDue, 9000 - 3000 + 10000 + 4000);
  const p1 = r.programs.find((p) => p.programId === one.program.id);
  assert.deepEqual([p1.studentCount, p1.totalPayable, p1.totalPaid, p1.due], [2, 19000, 3000, 16000]);
  assert.equal(r.programs.find((p) => p.programId === two.program.id).due, 4000);
});
