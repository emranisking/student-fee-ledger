import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ok, createBranch, createProgram, enroll, setup, uid } from './helpers.mjs';

test('15% discount on 30,000 gives 4,500 discount and 25,500 payable', async () => {
  const branch = await createBranch();
  const { program, courses } = await createProgram([10000, 15000, 5000]);
  const s = await enroll({ branch, program, courses, discountPercent: 15 });
  assert.equal(s.totalFee, 30000);
  assert.equal(s.totalDiscount, 4500);
  assert.equal(s.totalPayable, 25500);
  assert.equal(s.due, 25500);
  assert.equal(s.totalPaid, 0);
  assert.equal(s.courses.length, 3);
});

test('a .5 discount rounds up (87.5 becomes 88)', async () => {
  const { student } = await setup({ fee: 175, discountPercent: 50 });
  assert.equal(student.totalDiscount, 88);
  assert.equal(student.totalPayable, 87);
});

test('discount with two decimals is accepted and rounded once on the total', async () => {
  const { student } = await setup({ fee: 10000, discountPercent: 12.34 });
  assert.equal(student.totalDiscount, 1234);
});

test('100% discount makes payable zero', async () => {
  const { student } = await setup({ fee: 5000, discountPercent: 100 });
  assert.equal(student.totalPayable, 0);
  assert.equal(student.due, 0);
});

test('course discounts always add up to the total discount', async () => {
  const branch = await createBranch();
  const { program, courses } = await createProgram([1, 1, 1]);
  const s = await enroll({ branch, program, courses, discountPercent: 50 });
  assert.equal(s.totalDiscount, 2); // 1.5 rounds up
  assert.equal(s.courses.reduce((a, c) => a + c.discount, 0), 2);
  assert.equal(s.courses.reduce((a, c) => a + c.payable, 0), s.totalPayable);
  for (const c of s.courses) assert.equal(c.fee - c.discount, c.payable);
});

test('invalid discount percentages are rejected with 400', async () => {
  const branch = await createBranch();
  const { program, courses } = await createProgram([1000]);
  for (const discountPercent of [101, -1, 10.001, 50.555]) {
    const r = await api('POST', '/students', {
      name: 'X', mobile: '01712345678', programId: program.id, branchId: branch.id,
      courseIds: [courses[0].id], discountPercent,
    });
    assert.equal(r.status, 400, `discount ${discountPercent}`);
    assert.match(r.body.detail, /Discount/);
  }
});

test('fractional money is rejected', async () => {
  const r = await api('POST', '/programs', { name: `P ${uid()}`, courses: [{ name: 'A', fee: 100.5 }] });
  assert.equal(r.status, 400);
  assert.match(r.body.detail, /whole number/);
});

test('changing a course fee does not change an existing enrollment', async () => {
  const branch = await createBranch();
  const { program, courses } = await createProgram([10000, 15000]);
  const before = await enroll({ branch, program, courses, discountPercent: 10 });

  ok(await api('PATCH', `/courses/${courses[1].id}`, { fee: 20000 }), 200);

  const after = ok(await api('GET', `/students/${before.id}`), 200);
  assert.equal(after.totalFee, 25000);
  assert.equal(after.totalDiscount, before.totalDiscount);
  assert.equal(after.totalPayable, before.totalPayable);
  assert.equal(after.due, before.due);
  assert.equal(after.courses.find((c) => c.courseName === 'Course 2').fee, 15000);

  const programs = ok(await api('GET', '/programs'), 200);
  const current = programs.find((p) => p.id === program.id).courses.find((c) => c.id === courses[1].id);
  assert.equal(current.fee, 20000);

  const later = await enroll({ branch, program, courses, discountPercent: 10 });
  assert.equal(later.totalFee, 30000);
});

test('enrollment validation and unknown ids', async () => {
  const branch = await createBranch();
  const { program, courses } = await createProgram([1000]);
  const base = { name: 'Karim', mobile: '01712345678', programId: program.id, branchId: branch.id, courseIds: [courses[0].id], discountPercent: 0 };
  const cases = [
    [{ ...base, name: '' }, /name/i],
    [{ ...base, mobile: '12345' }, /Mobile/],
    [{ ...base, courseIds: [] }, /course/i],
    [{ ...base, discountPercent: undefined }, /Discount/],
    [{ ...base, branchId: '3f2b0a5e-0000-4000-8000-000000000000' }, /branch/i],
  ];
  for (const [body, pattern] of cases) {
    const r = await api('POST', '/students', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(r.body.detail, pattern);
  }
  // A course from another program is refused.
  const other = await createProgram([500]);
  const r = await api('POST', '/students', { ...base, courseIds: [other.courses[0].id] });
  assert.equal(r.status, 400);
  assert.equal((await api('GET', '/students/3f2b0a5e-0000-4000-8000-000000000000')).status, 404);
  assert.equal((await api('PATCH', '/courses/3f2b0a5e-0000-4000-8000-000000000000', { fee: 1 })).status, 404);
});

test('duplicate branch and program names are refused with 409', async () => {
  const name = `Dup ${uid()}`;
  ok(await api('POST', '/branches', { name }), 201);
  assert.equal((await api('POST', '/branches', { name: name.toUpperCase() })).status, 409);
  const p = { name: `Prog ${uid()}`, courses: [{ name: 'A', fee: 1 }] };
  ok(await api('POST', '/programs', p), 201);
  assert.equal((await api('POST', '/programs', p)).status, 409);
});

test('student list shows totals and supports search by name and mobile', async () => {
  const branch = await createBranch();
  const { program, courses } = await createProgram([2000]);
  const tag = uid();
  const mobile = `019${Math.floor(10000000 + Math.random() * 89999999)}`;
  const s = await enroll({ branch, program, courses, name: `Search ${tag}`, mobile });

  const byName = ok(await api('GET', `/students?search=${tag.toUpperCase()}`), 200);
  assert.equal(byName.length, 1);
  assert.equal(byName[0].id, s.id);
  assert.deepEqual(
    [byName[0].programName, byName[0].totalPayable, byName[0].totalPaid, byName[0].due],
    [program.name, 2000, 0, 2000]);

  assert.equal(ok(await api('GET', `/students?search=${mobile.slice(3, 9)}`), 200).some((x) => x.id === s.id), true);
  assert.equal(ok(await api('GET', `/students?search=%2B88${mobile}`), 200).some((x) => x.id === s.id), true);
  assert.equal(ok(await api('GET', `/students?search=${encodeURIComponent('100%_')}`), 200).length, 0);
});
