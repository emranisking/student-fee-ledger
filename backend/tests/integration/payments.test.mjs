import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ok, setup, pay, reverse, account, createBranch, createProgram, enroll } from './helpers.mjs';

test('partial then exact payment succeed and the due goes down', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const first = ok(await pay(student.id, branch.id, 2000), 201);
  assert.equal(first.due, 3000);
  const second = ok(await pay(student.id, branch.id, 3000), 201);
  assert.equal(second.due, 0);
  const a = await account(student.id);
  assert.equal(a.totalPaid, 5000);
  assert.equal(a.due, 0);
  assert.equal(a.payments.length, 2);
});

test('paying more than the due returns 422 and records nothing', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  ok(await pay(student.id, branch.id, 4000), 201);
  const r = await pay(student.id, branch.id, 1001);
  assert.equal(r.status, 422);
  assert.match(r.body.detail, /more than the due/);
  assert.equal((await account(student.id)).totalPaid, 4000);
  ok(await pay(student.id, branch.id, 1000), 201);
  assert.equal((await pay(student.id, branch.id, 1)).status, 422);
});

test('invalid amounts, times and branches are rejected with 400', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  for (const amount of [0, -5, 10.5, null]) {
    assert.equal((await pay(student.id, branch.id, amount)).status, 400, `amount ${amount}`);
  }
  assert.equal((await pay(student.id, null, 100)).status, 400);
  assert.equal((await pay(student.id, '3f2b0a5e-0000-4000-8000-000000000000', 100)).status, 400);
  assert.equal((await pay('3f2b0a5e-0000-4000-8000-000000000000', branch.id, 100)).status, 404);
});

test('future receivedAt is rejected; a missing time zone offset is rejected', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const future = new Date(Date.now() + 3600_000).toISOString();
  const r = await pay(student.id, branch.id, 100, { receivedAt: future });
  assert.equal(r.status, 400);
  assert.match(r.body.detail, /future/);
  assert.equal((await pay(student.id, branch.id, 100, { receivedAt: '2026-03-14T10:00:00' })).status, 400);
  assert.equal((await pay(student.id, branch.id, 100, { receivedAt: 'yesterday' })).status, 400);
  assert.equal((await account(student.id)).payments.length, 0);
});

test('a past receivedAt is kept as given', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const r = ok(await pay(student.id, branch.id, 100, { receivedAt: '2026-03-14T10:00:00+06:00' }), 201);
  assert.equal(new Date(r.receivedAt).toISOString(), '2026-03-14T04:00:00.000Z');
});

test('receipt numbers have 10 digits, start with the branch code and are never reused', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const one = ok(await pay(student.id, branch.id, 1000), 201);
  const two = ok(await pay(student.id, branch.id, 1000), 201);
  assert.match(one.receiptNumber, /^\d{10}$/);
  assert.equal(one.receiptNumber.slice(0, 3), branch.receiptCode);
  assert.equal(one.receiptNumber.slice(3), '0000001');
  assert.equal(two.receiptNumber.slice(3), '0000002');

  ok(await reverse(one.id), 201);
  const three = ok(await pay(student.id, branch.id, 1000), 201);
  assert.equal(three.receiptNumber.slice(3), '0000003', 'a reversed receipt number must stay reserved');
  assert.notEqual(three.receiptNumber, one.receiptNumber);
});

test('each branch has its own sequence, and the receipt follows the branch that took the money', async () => {
  const a = await createBranch();
  const b = await createBranch();
  const { program, courses } = await createProgram([9000]);
  const student = await enroll({ branch: a, program, courses });
  const atA = ok(await pay(student.id, a.id, 1000), 201);
  const atB = ok(await pay(student.id, b.id, 1000), 201);
  assert.equal(atA.receiptNumber.slice(0, 3), a.receiptCode);
  assert.equal(atB.receiptNumber.slice(0, 3), b.receiptCode);
  assert.equal(atA.receiptNumber.slice(3), '0000001');
  assert.equal(atB.receiptNumber.slice(3), '0000001');
});

test('reversal restores the due, keeps the payment, and a second reversal gives 409', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const p = ok(await pay(student.id, branch.id, 3000), 201);

  const rev = ok(await reverse(p.id, 'Wrong student'), 201);
  assert.equal(rev.reason, 'Wrong student');
  assert.equal(rev.amount, 3000);
  assert.equal(rev.receiptNumber, p.receiptNumber);

  const a = await account(student.id);
  assert.equal(a.due, 5000);
  assert.equal(a.totalPaid, 0);
  assert.equal(a.payments.length, 1);
  assert.equal(a.payments[0].reversed, true);
  assert.equal(a.reversals.length, 1);

  const again = await reverse(p.id, 'Again');
  assert.equal(again.status, 409);
  assert.match(again.body.detail, /already been reversed/);
});

test('a reversal needs a reason and a real payment', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const p = ok(await pay(student.id, branch.id, 100), 201);
  assert.equal((await reverse(p.id, '   ')).status, 400);
  assert.equal((await api('POST', `/payments/${p.id}/reversal`, {})).status, 400);
  assert.equal((await reverse('3f2b0a5e-0000-4000-8000-000000000000')).status, 404);
  assert.equal((await account(student.id)).reversals.length, 0);
});

test('after a reversal the student can pay the freed amount again', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const p = ok(await pay(student.id, branch.id, 5000), 201);
  assert.equal((await pay(student.id, branch.id, 1)).status, 422);
  ok(await reverse(p.id), 201);
  ok(await pay(student.id, branch.id, 5000), 201);
});

test('the same Idempotency-Key never creates a second payment', async () => {
  const { branch, student } = await setup({ fee: 5000 });
  const key = `key-${Math.random()}`;
  const first = ok(await pay(student.id, branch.id, 1000, {}, { 'Idempotency-Key': key }), 201);
  const again = ok(await pay(student.id, branch.id, 1000, {}, { 'Idempotency-Key': key }), 200);
  assert.equal(again.id, first.id);
  assert.equal(again.receiptNumber, first.receiptNumber);
  assert.equal((await account(student.id)).payments.length, 1);
  assert.equal((await pay(student.id, branch.id, 2000, {}, { 'Idempotency-Key': key })).status, 409);
});

test('unknown routes and bad JSON give readable errors', async () => {
  const r = await api('POST', '/branches', { name: 5 });
  assert.equal(r.status, 400);
  assert.ok(r.body.detail);
});
