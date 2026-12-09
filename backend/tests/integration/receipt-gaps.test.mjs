// A payment that fails AFTER its receipt number was taken must not leave a gap.
// A temporary trigger makes PostgreSQL reject one special amount at insert time, which is
// the last step of the payment transaction. Needs direct database access, so it is skipped
// unless POSTGRES_* variables (same ones as the API) point at the database the API uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ok, setup, pay } from './helpers.mjs';

const FAIL_AMOUNT = 424242;

let Client;
try { ({ default: { Client } } = await import('pg')); } catch { /* optional dependency */ }

const config = {
  host: process.env.POSTGRES_HOST ?? 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? 'fee_ledger',
  user: process.env.POSTGRES_USER ?? 'ledger',
  password: process.env.POSTGRES_PASSWORD ?? 'ledger',
};

test('failed payments do not create receipt gaps', { skip: !Client && 'run npm install in this folder to enable' }, async (t) => {
  const db = new Client(config);
  try { await db.connect(); } catch (e) { return t.skip(`database not reachable: ${e.message}`); }

  await db.query(`
    CREATE OR REPLACE FUNCTION test_fail_payment() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.amount = ${FAIL_AMOUNT} THEN RAISE EXCEPTION 'forced test failure'; END IF; RETURN NEW; END $$`);
  await db.query('DROP TRIGGER IF EXISTS test_fail_payment ON payments');
  await db.query('CREATE TRIGGER test_fail_payment BEFORE INSERT ON payments FOR EACH ROW EXECUTE FUNCTION test_fail_payment()');
  try {
    const { branch, student } = await setup({ fee: 1_000_000 });
    const good = [];
    good.push(ok(await pay(student.id, branch.id, 1000), 201));
    for (let i = 0; i < 3; i++) assert.equal((await pay(student.id, branch.id, FAIL_AMOUNT)).status, 500);
    const burst = await Promise.all([
      ...Array.from({ length: 10 }, () => pay(student.id, branch.id, 1000)),
      ...Array.from({ length: 10 }, () => pay(student.id, branch.id, FAIL_AMOUNT)),
    ]);
    good.push(...burst.filter((r) => r.status === 201).map((r) => r.body));

    const seqs = good.map((r) => Number(r.receiptNumber.slice(3))).sort((a, b) => a - b);
    assert.deepEqual(seqs, Array.from({ length: seqs.length }, (_, i) => i + 1));
    assert.equal(seqs.length, 11);
  } finally {
    await db.query('DROP TRIGGER IF EXISTS test_fail_payment ON payments');
    await db.query('DROP FUNCTION IF EXISTS test_fail_payment()');
    await db.end();
  }
});
