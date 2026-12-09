// Black-box helpers. API_URLS may list several running instances (comma separated);
// requests are spread across them so the multi-instance guarantees are exercised too.
export const BASES = (process.env.API_URLS ?? process.env.API_URL ?? 'http://localhost:8080')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

let turn = 0;
const nextBase = () => BASES[turn++ % BASES.length];
export const uid = () => Math.random().toString(36).slice(2, 8);

export async function api(method, path, body, headers = {}) {
  const res = await fetch(nextBase() + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: res.status, body: json };
}

export const ok = (r, status) => {
  if (r.status !== status) throw new Error(`Expected ${status} but got ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
};

export const createBranch = async (name = `Branch ${uid()}`) => ok(await api('POST', '/branches', { name }), 201);

/** A program with the given course fees. Returns { program, courses }. */
export async function createProgram(fees = [10000, 15000, 5000]) {
  const program = ok(await api('POST', '/programs', {
    name: `Program ${uid()}`,
    courses: fees.map((fee, i) => ({ name: `Course ${i + 1}`, fee })),
  }), 201);
  return { program, courses: program.courses };
}

export async function enroll({ branch, program, courses, discountPercent = 0, name = 'Rahim', mobile = '01712345678' }) {
  return ok(await api('POST', '/students', {
    name, mobile, programId: program.id, branchId: branch.id,
    courseIds: courses.map((c) => c.id), discountPercent,
  }), 201);
}

/** Convenience: new branch + program + student with one course of the given fee. */
export async function setup({ fee = 5000, discountPercent = 0 } = {}) {
  const branch = await createBranch();
  const { program, courses } = await createProgram([fee]);
  const student = await enroll({ branch, program, courses, discountPercent });
  return { branch, program, courses, student };
}

export const pay = (studentId, branchId, amount, extra = {}, headers = {}) =>
  api('POST', `/students/${studentId}/payments`, { branchId, amount, ...extra }, headers);

export const reverse = (paymentId, reason = 'Entered by mistake') =>
  api('POST', `/payments/${paymentId}/reversal`, { reason });

export const account = async (studentId) => ok(await api('GET', `/students/${studentId}`), 200);

export const dhakaToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
