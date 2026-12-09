import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { errorMessage } from '../api/client';
import type { StudentAccount } from '../api/types';
import { useBranch } from '../branch';
import { Alert, Card, Field, QueryState } from '../components/ui';
import { calculate, validatePercent } from '../utils/discount';
import { formatMoney } from '../utils/format';

const MOBILE = /^(\+?88)?01\d{9}$/;

export function BreakdownTable({ rows, totalFee, totalDiscount, totalPayable }: {
  rows: { id: string; name: string; fee: number; discount: number; payable: number }[];
  totalFee: number; totalDiscount: number; totalPayable: number;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Course</th><th className="num">Fee</th><th className="num">Discount</th><th className="num">Payable</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}><td data-label="Course">{r.name}</td><td data-label="Fee" className="num">{formatMoney(r.fee)}</td><td data-label="Discount" className="num">{formatMoney(r.discount)}</td><td data-label="Payable" className="num">{formatMoney(r.payable)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr><th>Total</th><th className="num">{formatMoney(totalFee)}</th><th className="num">{formatMoney(totalDiscount)}</th><th className="num">{formatMoney(totalPayable)}</th></tr></tfoot>
      </table>
    </div>
  );
}

export default function EnrollPage() {
  const qc = useQueryClient();
  const { branch } = useBranch();
  const { data: programs, isLoading, error, refetch } = useQuery({ queryKey: ['programs'], queryFn: api.programs });

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [programId, setProgramId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [percent, setPercent] = useState('0');
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [done, setDone] = useState<StudentAccount | null>(null);

  const program = programs?.find((p) => p.id === programId);
  const chosen = useMemo(() => program?.courses.filter((c) => selected.includes(c.id)) ?? [], [program, selected]);
  const percentError = validatePercent(percent);
  const preview = chosen.length > 0 && !percentError ? calculate(chosen.map((c) => c.fee), percent) : null;

  const enroll = useMutation({
    mutationFn: () => api.enroll({
      name: name.trim(), mobile: mobile.trim(), programId, branchId: branch!.id,
      courseIds: selected, discountPercent: Number(percent),
    }),
    onSuccess: (student) => {
      setDone(student);
      void qc.invalidateQueries({ queryKey: ['students'] });
    },
  });

  const reset = () => {
    setDone(null); setName(''); setMobile(''); setProgramId(''); setSelected([]); setPercent('0'); setProblems({}); enroll.reset();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (enroll.isPending) return;
    const p: Record<string, string> = {};
    if (!branch) p.branch = 'Select your branch at the top of the page first.';
    if (!name.trim()) p.name = 'Enter the student name.';
    if (!MOBILE.test(mobile.replace(/[\s-]/g, ''))) p.mobile = 'Mobile number must be 11 digits starting with 01, for example 01712345678.';
    if (!programId) p.program = 'Select a program.';
    else if (selected.length === 0) p.courses = 'Select at least one course.';
    if (percentError) p.percent = percentError;
    setProblems(p);
    if (Object.keys(p).length === 0) enroll.mutate();
  };

  if (done) {
    return (
      <>
        <h1>Enrollment</h1>
        <Card title="Enrollment saved">
          <Alert kind="success"><strong>{done.name}</strong> is enrolled in {done.programName} ({done.discountPercent}% discount).</Alert>
          <BreakdownTable
            rows={done.courses.map((c) => ({ id: c.courseId, name: c.courseName, fee: c.fee, discount: c.discount, payable: c.payable }))}
            totalFee={done.totalFee} totalDiscount={done.totalDiscount} totalPayable={done.totalPayable} />
          <div className="actions">
            <Link className="btn primary" to={`/students/${done.id}`}>Receive a payment</Link>
            <button className="btn" onClick={reset}>Enroll another student</button>
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
      <h1>Student enrollment</h1>
      <Card>
        <QueryState isLoading={isLoading} error={error} onRetry={() => void refetch()}>
          <form onSubmit={submit} noValidate>
            <div className="grid2">
              <Field label="Student name" error={problems.name}><input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
              <Field label="Mobile number" error={problems.mobile} hint="Example: 01712345678"><input inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} autoComplete="off" /></Field>
              <Field label="Program" error={problems.program}>
                <select value={programId} onChange={(e) => { setProgramId(e.target.value); setSelected([]); }}>
                  <option value="">Select a program</option>
                  {programs?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="Discount (%)" error={problems.percent} hint="0 to 100, up to 2 decimal places">
                <input inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} />
              </Field>
            </div>

            {program && (
              <fieldset className="courses">
                <legend>Courses (choose one or more)</legend>
                {program.courses.map((c) => (
                  <label key={c.id} className="check">
                    <input type="checkbox" checked={selected.includes(c.id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))} />
                    <span>{c.name}</span><strong>{formatMoney(c.fee)}</strong>
                  </label>
                ))}
                {problems.courses && <span className="field-error">{problems.courses}</span>}
              </fieldset>
            )}

            {preview && chosen.length > 0 && (
              <>
                <h3>Preview</h3>
                <BreakdownTable
                  rows={chosen.map((c, i) => ({ id: c.id, name: c.name, ...preview.courses[i] }))}
                  totalFee={preview.totalFee} totalDiscount={preview.totalDiscount} totalPayable={preview.totalPayable} />
                <p className="hint">The final amounts are calculated by the server when you save.</p>
              </>
            )}

            {problems.branch && <Alert>{problems.branch}</Alert>}
            {enroll.isError && <Alert>{errorMessage(enroll.error)}</Alert>}
            <div className="actions"><button className="btn primary" disabled={enroll.isPending}>{enroll.isPending ? 'Saving…' : 'Save enrollment'}</button></div>
          </form>
        </QueryState>
      </Card>
    </>
  );
}
